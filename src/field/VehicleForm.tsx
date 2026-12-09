import { useRef, useState } from "react";
import { VEHICLE_COLORS, VEHICLE_TYPES } from "../lib/labels";
import { FRAGMENT_RULES, toFragment, type FragmentRule } from "../lib/plate";
import type { IdMode, Observation, VehicleColor, VehicleSig, VehicleType } from "../types";
import { CameraSheet } from "./CameraSheet";
import { dictateOnce, speechSupported } from "./voice";

/** Brouillon de véhicule saisi sur le terrain (empreinte visuelle + fragment éventuel). */
export interface VehicleDraft {
  type: VehicleType | null;
  couleur: VehicleColor | null;
  modele: string | null;
  confiance: number | null;
  source: NonNullable<VehicleSig["source"]>;
  fragment: string | null;
  illegible: boolean;
}

export const emptyDraft = (): VehicleDraft => ({ type: null, couleur: null, modele: null, confiance: null, source: "manuel", fragment: null, illegible: false });

export const fragmentsAllowed = (m: IdMode) => m !== "RGPD_VISUAL_ONLY";

export function draftToSig(d: VehicleDraft): VehicleSig | null {
  if (!d.type && !d.couleur && !d.modele) return null;
  return { type: d.type, couleur: d.couleur, modele: d.modele, confiance: d.confiance, source: d.source };
}

export function draftFromObs(o: Observation): VehicleDraft {
  const s = o.vehicle_sig ?? {};
  return {
    type: s.type ?? null,
    couleur: s.couleur ?? null,
    modele: s.modele ?? null,
    confiance: s.confiance ?? null,
    source: s.source ?? "manuel",
    fragment: o.plate_fragment ?? null,
    illegible: !!o.illegible,
  };
}

/** Le brouillon suffit-il à enregistrer la place ? (validation automatique, US-26) */
export function draftComplete(d: VehicleDraft, mode: IdMode): boolean {
  if (mode === "PARTIAL_PLATE_FRAGMENT") return !!d.fragment;
  return !!d.type && !!d.couleur;
}

export function draftHasContent(d: VehicleDraft) {
  return !!(d.type || d.couleur || d.fragment || d.illegible || d.modele);
}

interface Props {
  mode: IdMode;
  rule: FragmentRule;
  value: VehicleDraft;
  onChange: (d: VehicleDraft) => void;
  /** Appelé dès que le couple carrosserie + couleur (ou le fragment) est complet. */
  onComplete?: (d: VehicleDraft) => void;
  compact?: boolean;
}

/**
 * Saisie d'un véhicule en 2 gestes (US-26) : carrosserie × couleur, sans clavier.
 * Fragment de plaque (US-36) selon le mode de la campagne : dictée ou saisie, tronqué immédiatement à la règle.
 * En mode RGPD_VISUAL_ONLY, aucun champ de plaque n'est affiché ni traité (US-33).
 */
export function VehicleForm({ mode, rule, value: d, onChange, onComplete, compact }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [listening, setListening] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const withFragment = fragmentsAllowed(mode);
  const example = FRAGMENT_RULES.find((r) => r.id === rule)?.example ?? "CD-28";

  const change = (p: Partial<VehicleDraft>) => {
    const n = { ...d, ...p };
    onChange(n);
    if (onComplete && (p.type || p.couleur) && mode !== "PARTIAL_PLATE_FRAGMENT" && draftComplete(n, mode)) onComplete(n);
  };

  const setFragment = (text: string, via: "clavier" | "dictee") => {
    const r = toFragment(text, rule);
    onChange({ ...d, fragment: r.fragment, illegible: false });
    if (r.fromFullPlate) setNotice(`Plaque complète détectée : seul « ${r.fragment ?? "—"} » est conservé, le reste est effacé.`);
    else if (r.truncated && via === "dictee") setNotice(`Fragment limité à la règle de la campagne (${example}).`);
    else setNotice(null);
  };

  const dictate = async () => {
    setListening(true);
    try {
      const t = await dictateOnce();
      if (t) setFragment(t, "dictee");
    } catch (e: any) {
      setNotice(e.message);
    } finally {
      setListening(false);
    }
  };

  return (
    <div className="col" style={{ gap: "0.5rem" }}>
      {withFragment && (
        <div className="col" style={{ gap: "0.3rem" }}>
          <div className="row" style={{ gap: "0.4rem", flexWrap: "nowrap" }}>
            <input
              ref={input}
              value={d.illegible ? "" : (d.fragment ?? "")}
              onChange={(e) => setFragment(e.target.value, "clavier")}
              placeholder={d.illegible ? "ILLISIBLE" : `Fragment (${example})`}
              aria-label="Fragment de plaque"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              disabled={d.illegible}
              style={{ fontSize: "1.25rem", letterSpacing: "0.08em", width: "8.5rem", textTransform: "uppercase", fontWeight: 650 }}
            />
            {speechSupported() && (
              <button onClick={dictate} disabled={listening || d.illegible} title="Dicter le fragment (« C D 2 8 7 »)">
                {listening ? "… écoute" : "🎤 Dicter"}
              </button>
            )}
            <button className={d.illegible ? "active" : ""} aria-pressed={d.illegible} onClick={() => onChange({ ...d, illegible: !d.illegible, fragment: null })}>
              Plaque illisible
            </button>
          </div>
          {d.fragment && !d.illegible && (
            <div className="tiny">
              Fragment lu : <strong>{d.fragment}</strong>{" "}
              <button className="small ghost" onClick={() => input.current?.focus()}>
                Corriger
              </button>
            </div>
          )}
          {notice && <div className="tiny" role="status">🛡 {notice}</div>}
        </div>
      )}
      <div className="choice-grid" role="group" aria-label="Carrosserie">
        {VEHICLE_TYPES.map((t) => (
          <button key={t.id} className={d.type === t.id ? "active" : ""} aria-pressed={d.type === t.id} onClick={() => change({ type: d.type === t.id ? null : t.id, source: d.source === "vision" ? "vision" : "manuel" })}>
            <span className="ico" aria-hidden>
              {t.icon}
            </span>
            {t.label}
          </button>
        ))}
      </div>
      <div className="choice-grid four" role="group" aria-label="Couleur">
        {VEHICLE_COLORS.map((c) => (
          <button
            key={c.id}
            className={`color-btn ${d.couleur === c.id ? "sel" : ""}`}
            aria-pressed={d.couleur === c.id}
            style={{ background: c.swatch, color: c.ink, minHeight: compact ? "2.6rem" : undefined }}
            onClick={() => change({ couleur: d.couleur === c.id ? null : c.id })}
          >
            {d.couleur === c.id ? "✓ " : ""}
            {c.label}
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: "0.4rem" }}>
        {"mediaDevices" in navigator && (
          <button onClick={() => setCamera(true)} title="Viser le véhicule : couleur calculée sur l'appareil, image jamais enregistrée">
            📷 Viser
          </button>
        )}
        {!withFragment && (
          <button className={d.illegible ? "active" : ""} aria-pressed={d.illegible} onClick={() => onChange({ ...d, illegible: !d.illegible })} title="Véhicule présent mais non identifiable (obscurité, bâche…)">
            Non identifiable
          </button>
        )}
        {d.modele && (
          <span className="chip-status" title="Modèle approché (reconnaissance visuelle)">
            {d.modele}
            {d.confiance != null ? ` · ${Math.round(d.confiance * 100)} %` : ""}{" "}
            <button className="small ghost" aria-label="Retirer le modèle" onClick={() => onChange({ ...d, modele: null })}>
              ✕
            </button>
          </span>
        )}
      </div>
      {camera && (
        <CameraSheet
          onClose={() => setCamera(false)}
          onResult={(sig) =>
            change({
              type: sig.type ?? d.type,
              couleur: sig.couleur ?? d.couleur,
              modele: sig.modele ?? d.modele,
              confiance: sig.confiance ?? null,
              source: "vision",
            })
          }
        />
      )}
    </div>
  );
}
