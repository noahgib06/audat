import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { geotiffOverlay } from "../components/MapView";
import { boundsOf } from "../components/spotLayers";
import { download, Empty, fr, LazyInput, Modal } from "../components/ui";
import { put } from "../db/store";
import { apiPost, useSyncState } from "../db/sync";
import { spotCapacity } from "../lib/analysis";
import { distance, nearestOnLine, ll2lnglat, type LatLng } from "../lib/geo";
import { guessMapping, spotsGeoJSON, tronconsGeoJSON, type Crs } from "../lib/geojson";
import { readGeoFile } from "../lib/importGeo";
import { codeAllocator, DEFAULT_NUMBERING, guessStreetField, isSection, makePlace, mapRegulation, resizePlace, spotFromFeature, type ImportFields } from "../lib/inventory";
import { REG_FAMILIES, REGULATIONS, regulationOf } from "../lib/labels";
import { captureOrtho, detectionsToSpots, scanMasks, visionImage, type Detection } from "../lib/ortho";
import type { CampaignBundle, Regulation, Spot, SpotEquipment, Troncon } from "../types";

export interface Change {
  before: Spot | null;
  after: Spot | null;
}

export interface InvOps {
  commit: (changes: Change[]) => Promise<boolean>;
  newId: () => string;
  alloc: () => (kind: Spot["kind"]) => string;
  select: (ids: string[]) => void;
  flyTo: (s: Spot) => void;
  map: () => L.Map | null;
  toast: (m: string) => void;
  gps: { p: LatLng; acc: number } | null;
  setGps: (g: { p: LatLng; acc: number } | null) => void;
  fit: () => void;
}

const EQUIP: { id: keyof Omit<SpotEquipment, "note">; label: string }[] = [
  { id: "bateau", label: "Bateau" },
  { id: "potelets", label: "Potelets" },
  { id: "irve", label: "IRVE" },
  { id: "arceaux_velo", label: "Arceaux" },
  { id: "horodateur", label: "Horodateur" },
];

const appendNote = (notes: string | undefined, line: string) => (notes?.includes(line) ? notes : notes ? `${notes} · ${line}` : line);

/* =================== US-12 — Carnet de terrain =================== */

export function FieldNotebook({ b, spots, troncons, editable, ops, selected }: { b: CampaignBundle; spots: Spot[]; troncons: Troncon[]; editable: boolean; ops: InvOps; selected: Spot[] }) {
  const [filter, setFilter] = useState<"a_verifier" | "tous">("a_verifier");
  const [watching, setWatching] = useState(false);
  const [gpsErr, setGpsErr] = useState<string | null>(null);
  const watchId = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current);
    },
    [],
  );
  const toggleGps = () => {
    if (watchId.current != null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
      setWatching(false);
      ops.setGps(null);
      return;
    }
    if (!("geolocation" in navigator)) return setGpsErr("Géolocalisation indisponible sur cet appareil.");
    setWatching(true);
    let first = true;
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        const pos: LatLng = [p.coords.latitude, p.coords.longitude];
        ops.setGps({ p: pos, acc: p.coords.accuracy });
        setGpsErr(null);
        if (first) ops.map()?.flyTo(pos, 20, { duration: 0.5 });
        first = false;
      },
      (e) => setGpsErr(e.code === 1 ? "Autorisez la localisation (HTTPS requis sur téléphone)." : "Position indisponible."),
      { enableHighAccuracy: true, maximumAge: 2000 },
    );
  };
  const list = useMemo(() => {
    const l = spots.filter((s) => filter === "tous" || s.verification !== "verifie_terrain");
    const here = ops.gps?.p;
    return here ? [...l].sort((x, y) => distance(here, x.center) - distance(here, y.center)) : [...l].sort((x, y) => x.code.localeCompare(y.code, "fr", { numeric: true }));
  }, [spots, filter, ops.gps]);
  const verify = (l: Spot[]) => ops.commit(l.filter((s) => s.verification !== "verifie_terrain").map((s) => ({ before: s, after: { ...s, verification: "verifie_terrain" } })));
  const cur = selected.length === 1 ? selected[0] : null;
  return (
    <div className="col" style={{ gap: "0.6rem" }}>
      <div className="row">
        <button className={watching ? "active" : ""} onClick={toggleGps}>
          📍 {watching ? "Localisation active" : "Me localiser"}
        </button>
        {ops.gps && <span className="tiny">± {Math.round(ops.gps.acc)} m · liste triée par distance</span>}
      </div>
      {gpsErr && <div className="notice warn tiny">{gpsErr}</div>}
      <div className="card" style={{ padding: "0.6rem" }}>
        <strong className="tiny">Statut par tronçon</strong>
        {troncons.length ? (
          troncons.map((t) => {
            const ts = spots.filter((s) => s.troncon_id === t.id);
            const ok = ts.filter((s) => s.verification === "verifie_terrain").length;
            const done = ts.length > 0 && ok === ts.length;
            return (
              <div key={t.id} className="row between" style={{ padding: "0.2rem 0", borderBottom: "1px dashed var(--line)" }}>
                <span className="tiny">
                  <strong>{t.code}</strong> {t.street} {t.masque && <span className="badge warning">◐ masque aérien</span>}
                </span>
                <span className="row" style={{ gap: 4 }}>
                  <span className={`badge ${done ? "good" : "warning"}`}>{done ? "✓ Vérifié sur terrain" : `Pré-inventaire aérien ${ok}/${ts.length}`}</span>
                  {!done && editable && ts.length > 0 && (
                    <button className="small" onClick={() => void verify(ts)}>
                      Valider
                    </button>
                  )}
                </span>
              </div>
            );
          })
        ) : (
          <div className="tiny muted">Aucun tronçon : découpez la zone dans « Circuits et tronçons ».</div>
        )}
      </div>
      {cur && <CotesForm s={cur} editable={editable} ops={ops} />}
      <div className="row between">
        <div className="seg">
          <button className={filter === "a_verifier" ? "active" : ""} onClick={() => setFilter("a_verifier")}>
            À vérifier ({spots.filter((s) => s.verification !== "verifie_terrain").length})
          </button>
          <button className={filter === "tous" ? "active" : ""} onClick={() => setFilter("tous")}>
            Toutes
          </button>
        </div>
      </div>
      {list.length ? (
        <div className="col" style={{ gap: 2 }}>
          {list.slice(0, 60).map((s) => (
            <div key={s.id} className="row between" style={{ padding: "0.3rem 0.2rem", borderBottom: "1px solid var(--line)", background: cur?.id === s.id ? "var(--accent)" : undefined }}>
              <button className="ghost" style={{ textAlign: "left", flex: 1 }} onClick={() => (ops.select([s.id]), ops.flyTo(s))}>
                <strong>{s.code}</strong> <span className="tiny">{regulationOf(s.regulation).code}</span>
                {s.occluded && <span className="badge warning" style={{ marginLeft: 4 }}>◐ masquée</span>}
                {ops.gps && <span className="tiny muted"> · {Math.round(distance(ops.gps.p, s.center))} m</span>}
                <div className="tiny muted">
                  {isSection(s) ? `${fr(s.length_m, 1)} m · ${spotCapacity(s)} pl.` : `${fr(s.length_m, 2)} × ${fr(s.width_m, 2)} m`}
                  {s.equipment && Object.entries(s.equipment).some(([k, v]) => k !== "note" && v) ? ` · ${EQUIP.filter((q) => s.equipment?.[q.id]).map((q) => q.label).join(", ")}` : ""}
                </div>
              </button>
              {s.verification === "verifie_terrain" ? (
                <span className="badge good">✓ terrain</span>
              ) : (
                editable && (
                  <button className="small" onClick={() => void verify([s])}>
                    ✓ Vérifiée
                  </button>
                )
              )}
            </div>
          ))}
          {list.length > 60 && <div className="tiny muted">… {list.length - 60} autres (rapprochez-vous ou filtrez).</div>}
        </div>
      ) : (
        <Empty>Tout l'inventaire est vérifié sur le terrain.</Empty>
      )}
    </div>
  );
}

function CotesForm({ s, editable, ops }: { s: Spot; editable: boolean; ops: InvOps }) {
  const set = (after: Spot) => ops.commit([{ before: s, after }]);
  const num = (v: string) => Number(v.replace(",", "."));
  return (
    <fieldset disabled={!editable} className="card col" style={{ gap: "0.4rem", padding: "0.6rem", margin: 0 }}>
      <strong>
        Fiche {s.code} — cotes relevées
      </strong>
      {!isSection(s) ? (
        <div className="row">
          <label className="row tiny">
            Longueur
            <LazyInput value={String(s.length_m)} inputMode="decimal" style={{ width: "4.5rem" }} onCommit={(v) => num(v) > 0 && void set(resizePlace(s, num(v), s.width_m))} /> m
          </label>
          <label className="row tiny">
            Largeur
            <LazyInput value={String(s.width_m)} inputMode="decimal" style={{ width: "4.5rem" }} onCommit={(v) => num(v) > 0 && void set(resizePlace(s, s.length_m, num(v)))} /> m
          </label>
        </div>
      ) : (
        <label className="row tiny">
          Capacité constatée
          <LazyInput value={String(s.capacity_override ?? s.capacity)} inputMode="numeric" style={{ width: "4rem" }} onCommit={(v) => Math.round(num(v)) > 0 && void set({ ...s, capacity_override: Math.round(num(v)) })} /> véhicules
        </label>
      )}
      <label className="row tiny">
        Distance entre obstacles
        <LazyInput value={s.equipment?.note ?? ""} placeholder="ex. 11,40 m entre potelets" onCommit={(v) => void set({ ...s, equipment: { ...s.equipment, note: v } })} />
      </label>
      <div className="row" style={{ gap: 4 }}>
        {EQUIP.map((q) => (
          <button key={q.id} className={`small ${s.equipment?.[q.id] ? "active" : ""}`} aria-pressed={!!s.equipment?.[q.id]} onClick={() => void set({ ...s, equipment: { ...s.equipment, [q.id]: !s.equipment?.[q.id] } })}>
            {s.equipment?.[q.id] ? "✓ " : "+ "}
            {q.label}
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: 4 }}>
        <button className="primary small" onClick={() => void set({ ...s, verification: "verifie_terrain" })} disabled={s.verification === "verifie_terrain"}>
          ✓ Vérifiée sur terrain
        </button>
        {s.occluded && (
          <button className="small" onClick={() => void set({ ...s, occluded: false, verification: "verifie_terrain", notes: appendNote(s.notes, "Masque levé sur place") })}>
            Masque levé : marquage confirmé
          </button>
        )}
      </div>
    </fieldset>
  );
}

/* =================== US-15, US-07, US-08, US-09 — SIG et IA =================== */

interface OverlayInfo {
  layer: L.ImageOverlay;
  url: string;
  name: string;
  epsg: number;
  opacity: number;
  map: L.Map;
}
const overlayStore: { cur: OverlayInfo | null } = { cur: null };

interface Pending {
  name: string;
  features: any[];
  crs: string;
}

export function SigPanel({ b, spots, troncons, editable, ops }: { b: CampaignBundle; spots: Spot[]; troncons: Troncon[]; editable: boolean; ops: InvOps }) {
  const sync = useSyncState();
  const [pending, setPending] = useState<Pending | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [overlay, setOverlayState] = useState<OverlayInfo | null>(overlayStore.cur);
  const [iaReport, setIaReport] = useState<string | null>(null);
  const c = b.campaign;
  const sid = c.study_id || c.id.slice(0, 8);

  // le calque reste affiché quand on change d'onglet ; il disparaît avec la carte
  useEffect(() => {
    if (overlay && overlay.map !== ops.map()) setOverlay(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setOverlay = (o: OverlayInfo | null) => {
    if (!o && overlayStore.cur) {
      overlayStore.cur.layer.remove();
      URL.revokeObjectURL(overlayStore.cur.url);
    }
    overlayStore.cur = o;
    setOverlayState(o);
  };

  const exportGeo = (kind: "places" | "troncons", crs: Crs) => {
    const fc = kind === "places" ? spotsGeoJSON(b, crs) : tronconsGeoJSON(b, crs);
    download(`${sid}_${kind === "places" ? "places_sections" : "troncons"}_${crs === "EPSG:4326" ? "WGS84" : "L93"}.geojson`, JSON.stringify(fc, null, 1), "application/geo+json");
  };

  const onFile = async (f: File) => {
    setErr(null);
    try {
      const r = await readGeoFile(f);
      if (!r.features.length) throw new Error("Aucune entité dans le fichier.");
      setPending({ name: f.name, ...r });
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const onTiff = async (f: File) => {
    const m = ops.map();
    if (!m) return;
    setErr(null);
    setBusy("tiff");
    try {
      const r = await geotiffOverlay(f);
      setOverlay(null);
      const layer = L.imageOverlay(r.url, r.bounds, { opacity: 0.9, interactive: false }).addTo(m);
      layer.bringToBack();
      m.fitBounds(r.bounds);
      setOverlay({ layer, url: r.url, name: f.name, epsg: r.epsg, opacity: 0.9, map: m });
    } catch (e: any) {
      setErr(`GeoTIFF : ${e.message}`);
    } finally {
      setBusy(null);
    }
  };

  /* US-09 — repérage local des masques sur l'orthophoto */
  const scan = async () => {
    const m = ops.map();
    if (!m) return;
    setErr(null);
    setBusy("masques");
    try {
      const cap = await captureOrtho(m);
      const inView = spots.filter((s) => cap.bounds.contains(L.latLng(s.center[0], s.center[1])) && s.verification !== "verifie_terrain");
      const hits = scanMasks(cap, inView);
      const byId = new Map(spots.map((s) => [s.id, s] as const));
      const changes: Change[] = [];
      for (const h of hits) {
        const s = byId.get(h.id)!;
        const line = `À vérifier sur place (masque aérien : ${h.nature === "canopee" ? "canopée" : "ombre portée"})`;
        if (s.occluded && s.notes?.includes(line)) continue;
        changes.push({ before: s, after: { ...s, occluded: true, verification: "a_verifier", notes: appendNote(s.notes, line) } });
      }
      if (changes.length) await ops.commit(changes);
      await flagTroncons(troncons, hits.map((h) => ({ spot: byId.get(h.id)!, nature: h.nature })));
      ops.toast(`${hits.length} objet${hits.length > 1 ? "s" : ""} sous canopée ou ombre sur ${inView.length} analysés (${Math.round(cap.canvas.width * cap.metersPerPixel)} m × ${Math.round(cap.canvas.height * cap.metersPerPixel)} m)`);
      cap.canvas.width = 0;
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  /* US-08 — détection IA des emplacements marqués */
  const detect = async () => {
    const m = ops.map();
    if (!m) return;
    setErr(null);
    setIaReport(null);
    setBusy("ia");
    try {
      if (m.getZoom() < 18) throw new Error("Zoomez au niveau de la rue (1:2 000 ou plus près) avant de lancer la détection.");
      const cap = await captureOrtho(m, { maxSide: 1600 });
      const img = visionImage(cap);
      const r = (await apiPost("/api/vision/places", { image: img.base64, meta: { width: img.width, height: img.height, mpp: img.mpp } }, 130000)) as {
        places: Detection[];
        masques: { x1: number; y1: number; x2: number; y2: number; nature: "canopee" | "ombre" | "autre" }[];
        duree_ms: number;
      };
      const det = detectionsToSpots(r.places, cap, img);
      const fresh = det.filter((d) => !spots.some((s) => distance(s.center, d.center) < 2.5));
      const a = ops.alloc();
      const created = fresh.map((d) =>
        makePlace({
          id: ops.newId(),
          campaign_id: c.id,
          code: a("place"),
          center: d.center,
          heading: d.heading,
          orientation: d.orientation,
          regulation: "gratuit",
          source: "ia",
          length: d.length,
          width: d.width,
          extra: { confidence: Math.round(d.confidence * 100) / 100, verification: "a_verifier" },
        }),
      );
      // masques renvoyés par le modèle : objets à moins de 3 m d'un segment masqué
      const segs = r.masques.map((k) => ({ a: cap.toLatLng(k.x1 / img.scale, k.y1 / img.scale), b: cap.toLatLng(k.x2 / img.scale, k.y2 / img.scale), nature: k.nature === "ombre" ? ("ombre" as const) : ("canopee" as const) }));
      const near = (s: Spot) => segs.find((g) => nearestOnLine(s.center, [ll2lnglat(g.a), ll2lnglat(g.b)]).dist < 3);
      const changes: Change[] = created.map((s) => {
        const g = near(s);
        return { before: null, after: g ? { ...s, occluded: true, notes: appendNote(s.notes, "À vérifier sur place (masque aérien)") } : s };
      });
      for (const s of spots) {
        const g = near(s);
        if (g && !s.occluded && s.verification !== "verifie_terrain") changes.push({ before: s, after: { ...s, occluded: true, verification: "a_verifier", notes: appendNote(s.notes, "À vérifier sur place (masque aérien)") } });
      }
      if (changes.length) await ops.commit(changes);
      const all = [...spots, ...created];
      await flagTroncons(troncons, all.filter((s) => near(s)).map((s) => ({ spot: s, nature: near(s)!.nature })));
      const hi = created.filter((s) => (s.confidence ?? 0) >= 0.8).length;
      setIaReport(
        `${r.places.length} emplacements détectés en ${fr(r.duree_ms / 1000, 1)} s : ${created.length} nouveaux (${hi} à haute confiance ≥ 80 %, ${created.length - hi} à valider), ${det.length - fresh.length} déjà inventoriés, ${segs.length} segment${segs.length > 1 ? "s" : ""} masqué${segs.length > 1 ? "s" : ""}.`,
      );
      if (created.length) ops.select(created.map((s) => s.id));
      cap.canvas.width = 0;
    } catch (e: any) {
      setErr(`Détection IA : ${e.message}`);
    } finally {
      setBusy(null);
    }
  };

  const iaSpots = spots.filter((s) => s.source === "ia" && s.verification === "a_verifier");
  const iaHigh = iaSpots.filter((s) => (s.confidence ?? 0) >= 0.8);
  const iaLow = iaSpots.filter((s) => (s.confidence ?? 0) < 0.8);
  const iaReady = sync.server && sync.vision;

  return (
    <div className="col" style={{ gap: "0.7rem" }}>
      {err && <div className="notice warn">{err}</div>}
      <div className="card col" style={{ gap: "0.4rem", padding: "0.6rem" }}>
        <strong>Importer un inventaire existant</strong>
        <span className="tiny">GeoJSON (WGS84 ou Lambert-93, reprojeté automatiquement) ou Shapefile zippé (.zip avec .shp, .dbf, .prj).</span>
        <label className={`btn ${editable ? "" : "disabled"}`}>
          Choisir un fichier…
          <input type="file" accept=".geojson,.json,.zip,.gpkg" hidden disabled={!editable} onChange={(e) => (e.target.files?.[0] && void onFile(e.target.files[0]), (e.target.value = ""))} />
        </label>
      </div>
      <div className="card col" style={{ gap: "0.4rem", padding: "0.6rem" }}>
        <strong>Exporter pour QGIS / ArcGIS</strong>
        <div className="row" style={{ gap: 4 }}>
          <button className="small" onClick={() => exportGeo("places", "EPSG:4326")}>
            Places et sections — WGS84 (EPSG:4326)
          </button>
          <button className="small" onClick={() => exportGeo("places", "EPSG:2154")}>
            Lambert-93 (EPSG:2154)
          </button>
        </div>
        <div className="row" style={{ gap: 4 }}>
          <button className="small" onClick={() => exportGeo("troncons", "EPSG:4326")}>
            Tronçons — WGS84
          </button>
          <button className="small" onClick={() => exportGeo("troncons", "EPSG:2154")}>
            Tronçons — Lambert-93
          </button>
        </div>
        <span className="tiny muted">Attributs : id (P01…), type, capacités théorique et retenue, réglementation, cotes, équipements, tronçon, circuit, vérification, confiance IA, occultation.</span>
      </div>
      <div className="card col" style={{ gap: "0.4rem", padding: "0.6rem" }}>
        <strong>Orthophoto de drone (GeoTIFF)</strong>
        {overlay ? (
          <>
            <span className="tiny">
              {overlay.name} · EPSG:{overlay.epsg}
            </span>
            <label className="row tiny">
              Opacité
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={overlay.opacity}
                onChange={(e) => {
                  overlay.layer.setOpacity(Number(e.target.value));
                  overlayStore.cur = { ...overlay, opacity: Number(e.target.value) };
                  setOverlayState(overlayStore.cur);
                }}
              />
            </label>
            <button className="small" onClick={() => setOverlay(null)}>
              Retirer le calque
            </button>
          </>
        ) : (
          <label className="btn small">
            {busy === "tiff" ? "Lecture du GeoTIFF…" : "Superposer un GeoTIFF (4326, 3857, 2154, UTM 31/32)"}
            <input type="file" accept=".tif,.tiff" hidden onChange={(e) => (e.target.files?.[0] && void onTiff(e.target.files[0]), (e.target.value = ""))} />
          </label>
        )}
        <span className="tiny muted">Affiché pour la session, sous les places ; l'image reste sur ce poste.</span>
      </div>
      <div className="card col" style={{ gap: "0.4rem", padding: "0.6rem" }}>
        <strong>Pré-inventaire automatique (IA)</strong>
        <span className="tiny">
          Analyse l'orthophoto IGN de la vue affichée (niveau 19, ≈ 0,2 m/pixel) et pré-génère les places marquées : créneau, bataille, épi, avec un score de confiance. Toutes les
          détections restent « à vérifier ».
        </span>
        <button className="primary" onClick={() => void detect()} disabled={!editable || !iaReady || busy === "ia"}>
          {busy === "ia" ? "Analyse de l'orthophoto…" : "Détecter les places sur la vue"}
        </button>
        {!iaReady && <span className="tiny muted">{sync.server ? "Reconnaissance visuelle non configurée sur le serveur (clé Gemini ou identifiants Anthropic)." : "Serveur injoignable : la détection IA s'exécute côté serveur."}</span>}
        {iaReport && <div className="notice tiny">{iaReport}</div>}
        {iaSpots.length > 0 && (
          <div className="row" style={{ gap: 4 }}>
            <button className="small" onClick={() => ops.select(iaHigh.map((s) => s.id))}>
              ◆ {iaHigh.length} ≥ 80 %
            </button>
            <button className="small" onClick={() => ops.select(iaLow.map((s) => s.id))}>
              ! {iaLow.length} &lt; 80 %
            </button>
            <button className="small" disabled={!iaHigh.length || !editable} onClick={() => void ops.commit(iaHigh.map((s) => ({ before: s, after: { ...s, verification: "valide" } })))}>
              Valider les ≥ 80 %
            </button>
            <button className="small danger" disabled={!iaLow.length || !editable} onClick={() => void ops.commit(iaLow.map((s) => ({ before: s, after: null })))}>
              Écarter les &lt; 80 %
            </button>
          </div>
        )}
      </div>
      <div className="card col" style={{ gap: "0.4rem", padding: "0.6rem" }}>
        <strong>Zones occultées (canopée, ombres portées)</strong>
        <span className="tiny">
          Mesure, sur l'emprise de chaque place de la vue, la part de pixels de végétation ou d'ombre. Au-delà de 45 %, la place passe « à vérifier sur place » et son tronçon
          s'affiche en pointillés orange. Calcul local, sans serveur.
        </span>
        <button onClick={() => void scan()} disabled={!editable || busy === "masques" || !spots.length}>
          {busy === "masques" ? "Analyse…" : "Repérer les masques sur la vue"}
        </button>
      </div>
      {pending && <ImportDialog pending={pending} b={b} spots={spots} ops={ops} onClose={() => setPending(null)} />}
    </div>
  );
}

async function flagTroncons(troncons: Troncon[], hits: { spot: Spot; nature: "canopee" | "ombre" }[]) {
  const by = new Map<string, "canopee" | "ombre">();
  for (const h of hits) if (h.spot.troncon_id && !by.has(h.spot.troncon_id)) by.set(h.spot.troncon_id, h.nature);
  for (const t of troncons) {
    const n = by.get(t.id);
    if (n && t.masque !== n) await put("troncons", { ...t, masque: n });
  }
}

function ImportDialog({ pending, b, spots, ops, onClose }: { pending: Pending; b: CampaignBundle; spots: Spot[]; ops: InvOps; onClose: () => void }) {
  const keys = useMemo(() => {
    const s = new Set<string>();
    for (const f of pending.features.slice(0, 200)) for (const k of Object.keys(f.properties ?? {})) s.add(k);
    return [...s];
  }, [pending]);
  const guess = useMemo(() => guessMapping(keys), [keys]);
  const [fields, setFields] = useState<ImportFields>({ code: guess.code, capacity: guess.capacity, regulation: guess.regulation, street: guessStreetField(keys) });
  const [keepCodes, setKeepCodes] = useState(!!guess.code);
  const [defReg, setDefReg] = useState<Regulation>("gratuit");
  const [busy, setBusy] = useState(false);
  const types = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of pending.features) m.set(f.geometry?.type ?? "sans géométrie", (m.get(f.geometry?.type ?? "sans géométrie") ?? 0) + 1);
    return [...m];
  }, [pending]);
  const regPreview = useMemo(() => {
    if (!fields.regulation) return [];
    const m = new Map<string, Regulation | null>();
    for (const f of pending.features) {
      const v = f.properties?.[fields.regulation];
      if (v != null && !m.has(String(v))) m.set(String(v), mapRegulation(v));
      if (m.size > 12) break;
    }
    return [...m];
  }, [pending, fields.regulation]);

  const run = async () => {
    setBusy(true);
    const t0 = performance.now();
    const c = b.campaign;
    const existing = new Set(spots.map((s) => s.code));
    const kept = new Set<string>();
    const wanted = pending.features.map((f) => {
      const raw = keepCodes && fields.code ? String(f.properties?.[fields.code] ?? "").trim() : "";
      if (raw && !existing.has(raw) && !kept.has(raw)) {
        kept.add(raw);
        return raw;
      }
      return "";
    });
    const alloc = codeAllocator([...existing, ...kept], c.numbering ?? DEFAULT_NUMBERING);
    let sort = spots.reduce((m, s) => Math.max(m, s.sort_key ?? 0), 0);
    let skipped = 0;
    let renamed = 0;
    const created: Spot[] = [];
    pending.features.forEach((f, i) => {
      const s = spotFromFeature(f, fields, { id: ops.newId(), campaign_id: c.id, code: "", regulation: defReg });
      if (!s) {
        skipped++;
        return;
      }
      if (keepCodes && fields.code && f.properties?.[fields.code] != null && !wanted[i]) renamed++;
      s.code = wanted[i] || alloc(s.kind);
      s.sort_key = ++sort;
      created.push(s);
    });
    const ok = await ops.commit(created.map((s) => ({ before: null, after: s })));
    setBusy(false);
    if (!ok) return;
    const dt = (performance.now() - t0) / 1000;
    ops.toast(`${created.length} objets importés en ${fr(dt, 2)} s${skipped ? ` · ${skipped} entités sans géométrie exploitable` : ""}${renamed ? ` · ${renamed} codes déjà pris renommés` : ""}`);
    ops.select(created.map((s) => s.id));
    const bb = boundsOf(created);
    if (bb) ops.map()?.fitBounds(bb, { padding: [30, 30], maxZoom: 20 });
    onClose();
  };

  const fieldSel = (k: keyof ImportFields, label: string) => (
    <label className="field">
      {label}
      <select value={fields[k] ?? ""} onChange={(e) => setFields({ ...fields, [k]: e.target.value || undefined })}>
        <option value="">— aucun —</option>
        {keys.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );

  return (
    <Modal title={`Import — ${pending.name}`} onClose={onClose} wide>
      <p className="tiny">
        {pending.features.length} entités · {types.map(([t, n]) => `${n} ${t}`).join(", ")} · système : {pending.crs}
      </p>
      <div className="form-grid">
        {fieldSel("code", "Identifiant (id_place)")}
        {fieldSel("regulation", "Réglementation")}
        {fieldSel("capacity", "Capacité")}
        {fieldSel("street", "Nom de voie")}
        <label className="field">
          Réglementation par défaut
          <RegSelect value={defReg} onChange={setDefReg} />
        </label>
      </div>
      <label className="check" style={{ marginTop: "0.5rem" }}>
        <input type="checkbox" checked={keepCodes} disabled={!fields.code} onChange={(e) => setKeepCodes(e.target.checked)} /> Conserver les identifiants du fichier (un code déjà utilisé reçoit le prochain numéro libre)
      </label>
      {regPreview.length > 0 && (
        <div className="tiny" style={{ marginTop: "0.5rem" }}>
          Correspondance des valeurs :{" "}
          {regPreview.map(([v, r]) => (
            <span key={v} className="badge" style={{ marginRight: 4 }}>
              {v} → {r ? regulationOf(r).code : `défaut (${regulationOf(defReg).code})`}
            </span>
          ))}
        </div>
      )}
      <p className="tiny muted">
        Points → places de 5,00 × 2,20 m à orienter ; polygones → places (grand côté = azimut) ou sections si la capacité dépasse 1 ; lignes → sections sans marquage (capacité
        ⌊longueur / 5⌋ ou valeur du fichier).
      </p>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button onClick={onClose}>Annuler</button>
        <button className="primary" onClick={() => void run()} disabled={busy}>
          {busy ? "Import…" : `Importer ${pending.features.length} entités`}
        </button>
      </div>
    </Modal>
  );
}

export function RegSelect({ value, onChange, mixed }: { value: Regulation | ""; onChange: (r: Regulation) => void; mixed?: boolean }) {
  return (
    <select value={value} onChange={(e) => e.target.value && onChange(e.target.value as Regulation)}>
      {mixed && <option value="">— valeurs multiples —</option>}
      {REG_FAMILIES.map((f) => (
        <optgroup key={f.id} label={f.label}>
          {REGULATIONS.filter((r) => r.family === f.id).map((r) => (
            <option key={r.id} value={r.id}>
              {r.code} — {r.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
