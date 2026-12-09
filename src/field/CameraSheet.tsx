import { useEffect, useRef, useState } from "react";
import { Sheet } from "../components/ui";
import { apiPost, getSyncState } from "../db/sync";
import { VEHICLE_COLORS, VEHICLE_TYPES } from "../lib/labels";
import type { VehicleColor, VehicleSig } from "../types";

/**
 * Visée caméra (US-34 / US-35) — traitement exclusivement en mémoire : flux vidéo → canevas → résultat JSON.
 * Aucune photo n'est enregistrée (ni fichier, ni IndexedDB, ni envoi brut). La couleur dominante est calculée
 * localement en quelques millisecondes ; si le serveur propose la reconnaissance visuelle, une vignette de 320 px
 * dont la bande de plaque est pixellisée lui est envoyée pour obtenir catégorie et modèle approché.
 */

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx ? d / mx : 0, mx / 255];
}

function classify(r: number, g: number, b: number): VehicleColor {
  const [h, s, v] = rgbToHsv(r, g, b);
  if (v < 0.2) return "noir";
  if (s < 0.16) return v > 0.78 ? "blanc" : v < 0.33 ? "noir" : "gris_argent";
  if (h >= 18 && h < 48 && (v < 0.62 || s < 0.45)) return "marron_beige";
  if (h < 14 || h >= 340) return "rouge";
  if (h < 65) return "jaune_orange";
  if (h < 170) return "vert";
  if (h < 265) return "bleu";
  return s < 0.3 ? "gris_argent" : "rouge";
}

/** Couleur dominante de la carrosserie : zone centrale de la mire, hors bande de plaque et bords (fond). */
export function dominantColor(ctx: CanvasRenderingContext2D, w: number, h: number): { couleur: VehicleColor; share: number } {
  const x0 = Math.round(w * 0.15), x1 = Math.round(w * 0.85);
  const y0 = Math.round(h * 0.15), y1 = Math.round(h * 0.7);
  const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  const counts = new Map<VehicleColor, number>();
  let n = 0;
  for (let i = 0; i < data.length; i += 16) {
    const c = classify(data[i], data[i + 1], data[i + 2]);
    counts.set(c, (counts.get(c) ?? 0) + 1);
    n++;
  }
  let best: [VehicleColor, number] = ["gris_argent", 0];
  for (const e of counts) if (e[1] > best[1]) best = e;
  return { couleur: best[0], share: n ? best[1] / n : 0 };
}

/** Pixellise la bande basse (plaque) d'un canevas, sur place. */
function pixelateBand(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const y = Math.round(h * 0.72);
  const bh = h - y;
  const tmp = document.createElement("canvas");
  tmp.width = Math.max(1, Math.round(w / 12));
  tmp.height = Math.max(1, Math.round(bh / 12));
  const t = tmp.getContext("2d")!;
  t.drawImage(ctx.canvas, 0, y, w, bh, 0, 0, tmp.width, tmp.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, 0, y, w, bh);
  ctx.imageSmoothingEnabled = true;
  tmp.width = 0;
}

export function CameraSheet({ onClose, onResult }: { onClose: () => void; onResult: (sig: VehicleSig) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [local, setLocal] = useState<{ couleur: VehicleColor; share: number; ms: number } | null>(null);
  const [ai, setAi] = useState<{ status: "idle" | "pending" | "done" | "error"; sig?: VehicleSig; ms?: number; msg?: string }>({ status: "idle" });

  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          video.current.play().catch(() => undefined);
        }
      })
      .catch((e) => setErr(e?.name === "NotAllowedError" ? "Accès à la caméra refusé." : "Caméra indisponible (HTTPS requis sur téléphone)."));
    if (!navigator.mediaDevices) setErr("Caméra indisponible : ouvrez l'application en HTTPS.");
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
      if (video.current) video.current.srcObject = null;
    };
  }, []);

  const analyse = async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const t0 = performance.now();
    // recadrage sur la mire (12 % / 18 % de marge), réduction à 320 px
    const sx = v.videoWidth * 0.12, sy = v.videoHeight * 0.18;
    const sw = v.videoWidth * 0.76, sh = v.videoHeight * 0.64;
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = Math.round((320 * sh) / sw);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    pixelateBand(ctx, canvas.width, canvas.height);
    const dc = dominantColor(ctx, canvas.width, canvas.height);
    setLocal({ ...dc, ms: Math.round(performance.now() - t0) });
    if (getSyncState().server && getSyncState().vision && navigator.onLine) {
      setAi({ status: "pending" });
      const b64 = canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
      canvas.width = 0; // libère l'image : rien n'est conservé
      try {
        const r = await apiPost("/api/vision", { image: b64 }, 25000);
        const type = VEHICLE_TYPES.find((x) => x.label === r.categorie)?.id ?? null;
        const couleur = VEHICLE_COLORS.find((x) => x.label === r.couleur)?.id ?? null;
        setAi({ status: "done", ms: Math.round(performance.now() - t0), sig: r.vehicule_present ? { type, couleur, modele: r.modele_approx === "inconnu" ? null : r.modele_approx, confiance: r.confiance, source: "vision" } : undefined, msg: r.vehicule_present ? undefined : "Aucun véhicule détecté" });
      } catch (e: any) {
        setAi({ status: "error", msg: e.message });
      }
    } else {
      canvas.width = 0;
    }
  };

  const apply = () => {
    if (ai.sig) onResult({ ...ai.sig, couleur: ai.sig.couleur ?? local?.couleur ?? null });
    else if (local) onResult({ couleur: local.couleur, confiance: Math.round(local.share * 100) / 100, source: "vision" });
    onClose();
  };

  const colorLabel = (c?: VehicleColor | null) => VEHICLE_COLORS.find((x) => x.id === c)?.label ?? "—";

  return (
    <Sheet title="Viser le véhicule" onClose={onClose}>
      {err ? (
        <div className="notice crit">{err}</div>
      ) : (
        <div className="camera">
          <video ref={video} playsInline muted />
          <div className="frame" />
          <div className="plate-band" title="Bande pixellisée avant tout traitement" />
        </div>
      )}
      <p className="tiny">
        🛡 Image traitée en mémoire uniquement, jamais enregistrée. La bande de plaque (pointillés) est pixellisée avant analyse.
      </p>
      <button className="primary big" onClick={analyse} disabled={!!err}>
        Analyser
      </button>
      {local && (
        <div className="card flat">
          <div>
            Couleur dominante : <strong>{colorLabel(local.couleur)}</strong> <span className="tiny">({Math.round(local.share * 100)} % · {local.ms} ms, sur l'appareil)</span>
          </div>
          {ai.status === "pending" && <div className="tiny">Affinage par reconnaissance visuelle…</div>}
          {ai.status === "done" && ai.sig && (
            <div>
              Suggestion : <strong>{VEHICLE_TYPES.find((t) => t.id === ai.sig!.type)?.label ?? "?"}</strong> · {colorLabel(ai.sig.couleur)}
              {ai.sig.modele ? ` · ${ai.sig.modele}` : ""} <span className="tiny">(confiance {Math.round((ai.sig.confiance ?? 0) * 100)} % · {ai.ms} ms)</span>
            </div>
          )}
          {ai.msg && <div className="tiny">{ai.msg}</div>}
          <div className="row" style={{ marginTop: "0.5rem" }}>
            <button className="primary" onClick={apply}>
              Utiliser
            </button>
            <button onClick={analyse}>Recommencer</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
