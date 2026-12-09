import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapView } from "../components/MapView";
import { boundsOf, spotShape } from "../components/spotLayers";
import { download, Empty, fr, Kpi, LevelBadge, Tabs, useNow, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { canWrite, nowIso, put, softDelete, uid } from "../db/store";
import { analyse, spotCapacity } from "../lib/analysis";
import { parseCsv } from "../lib/csv";
import { distance, nearestOnLine, type LatLng } from "../lib/geo";
import { isPublicLegal, regulationOf } from "../lib/labels";
import type { CampaignBundle, SurveyRecord } from "../types";

/** Enquêtes complémentaires du référentiel CERTU (EPIC 9) et données d'exploitation (US-71). */

type Kind = SurveyRecord["kind"];
const TABS: { id: Kind; label: string }[] = [
  { id: "prive", label: "Hors voirie privé" },
  { id: "parc", label: "Parcs et garages" },
  { id: "recherche", label: "Temps de recherche" },
  { id: "cordon", label: "Interviews cordon" },
  { id: "horodateurs", label: "Horodateurs et PV" },
];

const recordsOf = (b: CampaignBundle, kind: Kind) => b.surveys.filter((s) => !s.deleted && s.kind === kind).sort((x, y) => x.updated_at.localeCompare(y.updated_at));

async function saveSurvey(b: CampaignBundle, kind: Kind, data: Record<string, unknown>, id?: string) {
  const rec: SurveyRecord = { id: id ?? `${b.campaign.id}:sv:${uid()}`, campaign_id: b.campaign.id, updated_at: nowIso(), kind, data };
  await put("surveys", rec);
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".")) || 0);
const P = (v: unknown) => v as LatLng;

export default function Surveys() {
  const b = useCampaign();
  const [tab, setTab] = useState<Kind>("prive");
  return (
    <div className="page">
      <h1>Autres enquêtes CERTU</h1>
      <Balance b={b} />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <div style={{ marginTop: "1rem" }}>
        {tab === "prive" && <PrivateOffer b={b} />}
        {tab === "parc" && <Facilities b={b} />}
        {tab === "recherche" && <SearchTime b={b} />}
        {tab === "cordon" && <Cordon b={b} />}
        {tab === "horodateurs" && <Operations b={b} />}
      </div>
    </div>
  );
}

/* ---------- bilan global de l'offre (US-61) ---------- */

function Balance({ b }: { b: CampaignBundle }) {
  const spots = b.spots.filter((s) => !s.deleted);
  const street = spots.filter((s) => isPublicLegal(s.regulation)).reduce((m, s) => m + spotCapacity(s), 0);
  const reserved = spots.filter((s) => regulationOf(s.regulation).family === "reserve").reduce((m, s) => m + spotCapacity(s), 0);
  const priv = recordsOf(b, "prive");
  const parcs = recordsOf(b, "parc");
  const privCap = priv.reduce((m, r) => m + num(r.data.capacite), 0);
  const privEmpty = priv.reduce((m, r) => m + num(r.data.vides), 0);
  const parcCap = parcs.reduce((m, r) => m + num(r.data.capacite), 0);
  const ha = b.campaign.area_ha;
  const total = street + reserved + privCap + parcCap;
  return (
    <div className="cols-4" style={{ marginBottom: "1rem" }}>
      <Kpi label="Voirie (licite banalisée)" value={street} sub={`+ ${reserved} réservées`} />
      <Kpi label="Parcs publics et garages" value={parcCap} sub={`${parcs.length} ouvrage${parcs.length > 1 ? "s" : ""}`} />
      <Kpi label="Privé hors voirie" value={privCap} sub={`${privEmpty} vides inutilisées${ha ? ` · ${fr(privCap / ha, 1)} pl./ha (réf. ≈ 30)` : ""}`} />
      <Kpi label="Offre totale du secteur" value={total} sub={ha ? `${fr(total / ha, 1)} places / ha sur ${fr(ha, 2)} ha` : "surface du périmètre non définie"} />
    </div>
  );
}

/* ---------- carte de pointage ---------- */

interface Mark {
  p: LatLng;
  color: string;
  label?: string;
  r?: number;
}

function PickMap({ b, marks, lines = [], circles = [], track, onPick, height = 340, hint }: { b: CampaignBundle; marks: Mark[]; lines?: { a: LatLng; b: LatLng; color: string; dash?: string; w?: number }[]; circles?: { p: LatLng; r: number }[]; track?: LatLng[]; onPick?: (p: LatLng) => void; height?: number; hint?: string }) {
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const g = layer.current;
    if (!ready || !g) return;
    g.clearLayers();
    for (const c of circles) L.circle(c.p, { radius: c.r, color: "#257de0", weight: 1.5, dashArray: "5 5", fillOpacity: 0.05, interactive: false }).addTo(g);
    if (track && track.length > 1) L.polyline(track, { color: "#257de0", weight: 3, opacity: 0.85 }).addTo(g);
    for (const l of lines) L.polyline([l.a, l.b], { color: l.color, weight: l.w ?? 2, dashArray: l.dash, opacity: 0.85 }).addTo(g);
    for (const m of marks) {
      const cm = L.circleMarker(m.p, { radius: m.r ?? 7, color: "#ffffff", weight: 2, fillColor: m.color, fillOpacity: 0.95 });
      if (m.label) cm.bindTooltip(m.label);
      cm.addTo(g);
    }
  }, [ready, marks, lines, circles, track]);
  return (
    <div className="map-wrap" style={{ height }}>
      <MapView
        center={b.campaign.center}
        zoom={b.campaign.zoom}
        onReady={(m) => {
          map.current = m;
          for (const s of b.spots.filter((x) => !x.deleted)) spotShape(s, { color: "#5f6661", weight: 2, fillColor: "#8a908c", fillOpacity: 0.35, interactive: false }).addTo(m);
          layer.current = L.layerGroup().addTo(m);
          m.on("click", (e) => pick.current?.([e.latlng.lat, e.latlng.lng]));
          const bb = boundsOf(b.spots.filter((x) => !x.deleted));
          if (bb) m.fitBounds(bb.pad(0.15));
          setReady(true);
        }}
      >
        {hint && (
          <div className="map-toolbar" style={{ left: 56 }}>
            <span className="badge solid">{hint}</span>
          </div>
        )}
      </MapView>
    </div>
  );
}

/* ---------- US-61 — hors voirie privé ---------- */

const NATURES = [
  { id: "C", label: "Cour" },
  { id: "P", label: "Parc sous immeuble" },
  { id: "E", label: "Entrepôt" },
];
const AFFECTATIONS = [
  { id: "L", label: "Logement" },
  { id: "B", label: "Bureau" },
  { id: "A", label: "Activité" },
];

function PrivateOffer({ b }: { b: CampaignBundle }) {
  const list = recordsOf(b, "prive");
  const editable = canWrite("surveys") && !b.campaign.locked;
  const empty = { nature: "C", affectation: "L", capacite: 10, vides: 0, louees: 0, contact: "", adresse: "" };
  const [d, setD] = useState<Record<string, any>>(empty);
  const [p, setP] = useState<LatLng | null>(null);
  const ha = b.campaign.area_ha;
  const cap = list.reduce((m, r) => m + num(r.data.capacite), 0);
  return (
    <div className="cols-2" style={{ alignItems: "start" }}>
      <div className="card col" style={{ gap: "0.5rem" }}>
        <h2>Fiche hors voirie</h2>
        <fieldset disabled={!editable} className="form-grid" style={{ border: 0, padding: 0, margin: 0 }}>
          <label className="field">
            Nature
            <select value={d.nature} onChange={(e) => setD({ ...d, nature: e.target.value })}>
              {NATURES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id} — {x.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Affectation
            <select value={d.affectation} onChange={(e) => setD({ ...d, affectation: e.target.value })}>
              {AFFECTATIONS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id} — {x.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Capacité totale
            <input type="number" min={0} value={d.capacite} onChange={(e) => setD({ ...d, capacite: Number(e.target.value) })} />
          </label>
          <label className="field">
            Places vides inutilisées
            <input type="number" min={0} value={d.vides} onChange={(e) => setD({ ...d, vides: Number(e.target.value) })} />
          </label>
          <label className="field">
            Louées à l'extérieur
            <input type="number" min={0} value={d.louees} onChange={(e) => setD({ ...d, louees: Number(e.target.value) })} />
          </label>
          <label className="field">
            Syndic / gardien (contact professionnel)
            <input value={d.contact} onChange={(e) => setD({ ...d, contact: e.target.value })} />
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>
            Adresse de l'accès
            <input value={d.adresse} onChange={(e) => setD({ ...d, adresse: e.target.value })} />
          </label>
        </fieldset>
        <button
          className="primary"
          disabled={!editable || !p || !(d.capacite > 0)}
          onClick={() => {
            void saveSurvey(b, "prive", { ...d, p });
            setD(empty);
            setP(null);
          }}
        >
          {p ? "Enregistrer l'accès" : "Pointez l'accès sur la carte"}
        </button>
        <div className="tiny">
          {list.length} accès · {cap} places{ha ? ` · densité ${fr(cap / ha, 1)} places privées par hectare (référence centre-ville ≈ 30)` : ""}
        </div>
        <RecordTable
          rows={list}
          cols={[
            ["Nature", (r) => NATURES.find((x) => x.id === r.data.nature)?.label ?? ""],
            ["Affect.", (r) => String(r.data.affectation)],
            ["Cap.", (r) => String(r.data.capacite)],
            ["Vides", (r) => String(r.data.vides)],
            ["Louées", (r) => String(r.data.louees)],
            ["Adresse", (r) => String(r.data.adresse || "—")],
          ]}
          editable={editable}
        />
      </div>
      <PickMap b={b} onPick={editable ? setP : undefined} hint="Cliquez l'accès (bateau, porche, rampe)" marks={[...list.map((r) => ({ p: P(r.data.p), color: "#6a4ce2", label: `${r.data.capacite} pl. — ${r.data.adresse || ""}` })), ...(p ? [{ p, color: "#111111", label: "nouvel accès" }] : [])]} />
    </div>
  );
}

/* ---------- US-62 — parcs publics et garages ---------- */

const PARC_TYPES = [
  { id: "A", label: "Aérien (silo)" },
  { id: "S", label: "Souterrain" },
  { id: "T", label: "Terre-plein / enclos" },
];
const SATURATION = [
  { id: "H", label: "H — chaque jour aux heures de pointe" },
  { id: "J", label: "J — certains jours" },
  { id: "S", label: "S — chaque semaine" },
  { id: "M", label: "M — chaque mois" },
  { id: "A", label: "A — quelques fois par an" },
  { id: "JAM", label: "JAM — jamais" },
];

function Facilities({ b }: { b: CampaignBundle }) {
  const list = recordsOf(b, "parc");
  const editable = canWrite("surveys") && !b.campaign.locked;
  const empty = { nom: "", type: "S", capacite: 200, tarif_1h: 2, tarif_2h: 3.8, abonnement: 120, abonnes: 60, saturation: "J", occupation: 60, tarif_voirie: 1.5, voirie_gratuite: false };
  const [d, setD] = useState<Record<string, any>>(empty);
  const [p, setP] = useState<LatLng | null>(null);
  const field = (k: string, label: string, step = 1) => (
    <label className="field">
      {label}
      <input type="number" min={0} step={step} value={d[k]} onChange={(e) => setD({ ...d, [k]: Number(e.target.value) })} />
    </label>
  );
  return (
    <div className="cols-2" style={{ alignItems: "start" }}>
      <div className="card col" style={{ gap: "0.5rem" }}>
        <h2>Fiche d'ouvrage</h2>
        <fieldset disabled={!editable} className="form-grid" style={{ border: 0, padding: 0, margin: 0 }}>
          <label className="field">
            Nom
            <input value={d.nom} onChange={(e) => setD({ ...d, nom: e.target.value })} placeholder="Parking Liberté" />
          </label>
          <label className="field">
            Type
            <select value={d.type} onChange={(e) => setD({ ...d, type: e.target.value })}>
              {PARC_TYPES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.id} — {x.label}
                </option>
              ))}
            </select>
          </label>
          {field("capacite", "Capacité publique banalisée")}
          {field("occupation", "Occupation observée (%)")}
          {field("tarif_1h", "Tarif 1re heure (€)", 0.1)}
          {field("tarif_2h", "Tarif 2 heures (€)", 0.1)}
          {field("abonnement", "Abonnement mensuel (€)", 1)}
          {field("abonnes", "Abonnés")}
          <label className="field">
            Fréquence de saturation
            <select value={d.saturation} onChange={(e) => setD({ ...d, saturation: e.target.value })}>
              {SATURATION.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          {field("tarif_voirie", "Tarif 1re heure sur la voirie adjacente (€)", 0.1)}
          <label className="check">
            <input type="checkbox" checked={d.voirie_gratuite} onChange={(e) => setD({ ...d, voirie_gratuite: e.target.checked })} /> Voirie adjacente gratuite ou en zone bleue
          </label>
        </fieldset>
        <button
          className="primary"
          disabled={!editable || !p || !d.nom}
          onClick={() => {
            void saveSurvey(b, "parc", { ...d, p });
            setD(empty);
            setP(null);
          }}
        >
          {p ? "Enregistrer l'ouvrage" : "Pointez l'entrée sur la carte"}
        </button>
      </div>
      <div className="col" style={{ gap: "0.8rem" }}>
        <PickMap b={b} height={260} onPick={editable ? setP : undefined} hint="Cliquez l'entrée du parc" marks={[...list.map((r) => ({ p: P(r.data.p), color: "#257de0", label: String(r.data.nom) })), ...(p ? [{ p, color: "#111111", label: "nouvel ouvrage" }] : [])]} />
        {list.length ? (
          list.map((r) => {
            const d0 = r.data as Record<string, any>;
            const coh = d0.tarif_1h > 0 ? d0.abonnement / d0.tarif_1h : null;
            const usage = d0.capacite > 0 ? (d0.abonnes * (2 / 3) + (d0.occupation / 100) * d0.capacite) / d0.capacite : null;
            const cheaper = d0.voirie_gratuite || (d0.tarif_voirie != null && d0.tarif_voirie < d0.tarif_1h);
            return (
              <div key={r.id} className="card">
                <div className="row between">
                  <strong>
                    {d0.nom} <span className="tiny muted">({PARC_TYPES.find((x) => x.id === d0.type)?.label})</span>
                  </strong>
                  {editable && (
                    <button className="small ghost" onClick={() => void softDelete("surveys", r.id)} aria-label="Supprimer">
                      ✕
                    </button>
                  )}
                </div>
                <div className="cols-3" style={{ marginTop: "0.4rem" }}>
                  <Kpi label="Cohérence tarifaire" value={coh != null ? fr(coh, 0) : "—"} sub="abonnement / 1re heure (réf. ≈ 70)" />
                  <Kpi label="Coefficient d'usage" value={usage != null ? `${Math.round(usage * 100)} %` : "—"} sub="abonnés × 2/3 + occupation horaire" />
                  <Kpi label="Saturation" value={String(d0.saturation)} sub={`${d0.capacite} places, ${d0.occupation} % occupées`} />
                </div>
                {cheaper && (
                  <div className="notice warn" style={{ marginTop: "0.5rem" }}>
                    ! La voirie adjacente est {d0.voirie_gratuite ? "gratuite ou en zone bleue" : `moins chère (${fr(d0.tarif_voirie, 2)} € contre ${fr(d0.tarif_1h, 2)} €)`} : la rue capte les
                    automobilistes au détriment de l'ouvrage — facteur de saturation de la voirie.
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <Empty>Aucun ouvrage recensé.</Empty>
        )}
      </div>
    </div>
  );
}

/* ---------- US-63 — temps de recherche (méthode Sareco) ---------- */

interface Run {
  dest: LatLng;
  start: LatLng | null;
  t0: number;
  track: LatLng[];
  dist: number;
}

function SearchTime({ b }: { b: CampaignBundle }) {
  const list = recordsOf(b, "recherche");
  const editable = canWrite("surveys") && !b.campaign.locked;
  const toast = useToast();
  const now = useNow(1000);
  const [dest, setDest] = useState<LatLng | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [pos, setPos] = useState<LatLng | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const watch = useRef<number | null>(null);
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(
    () => () => {
      if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    },
    [],
  );
  const stopWatch = () => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  };
  const finish = async (result: "trouvee" | "echec20" | "echec30", place: LatLng | null) => {
    const r = runRef.current;
    if (!r) return;
    stopWatch();
    const duration_s = Math.round((Date.now() - r.t0) / 1000);
    const start = r.start ?? r.track[0] ?? r.dest;
    const zero = result === "trouvee" && place && distance(place, start) < 50;
    await saveSurvey(b, "recherche", {
      dest: r.dest,
      start,
      found: place,
      track: r.track.filter((_, i) => i % Math.max(1, Math.ceil(r.track.length / 200)) === 0),
      duration_s,
      search_s: zero ? 0 : duration_s,
      distance_m: Math.round(r.dist),
      walk_m: place ? Math.round(distance(place, r.dest)) : null,
      result,
      at: new Date(r.t0).toISOString(),
    });
    setRun(null);
    toast.show(result === "trouvee" ? `Place trouvée en ${Math.round(duration_s / 60)} min${zero ? " (moins de 50 m du départ : temps compté 0)" : ""}` : `Recherche close : ${result === "echec20" ? "Échec 20'" : "Échec 30'"}`);
  };
  const startRun = () => {
    if (!dest) return;
    setErr(null);
    const r: Run = { dest, start: null, t0: Date.now(), track: [], dist: 0 };
    setRun(r);
    if (!("geolocation" in navigator)) return setErr("Pas de GPS : saisissez la recherche à la main ci-dessous.");
    watch.current = navigator.geolocation.watchPosition(
      (g) => {
        const p: LatLng = [g.coords.latitude, g.coords.longitude];
        setPos(p);
        setRun((cur) => {
          if (!cur) return cur;
          const last = cur.track[cur.track.length - 1];
          if (last && distance(last, p) < 5) return cur;
          return { ...cur, start: cur.start ?? p, track: [...cur.track, p], dist: cur.dist + (last ? distance(last, p) : 0) };
        });
      },
      (e) => setErr(e.code === 1 ? "Localisation refusée (HTTPS requis sur téléphone)." : "Position indisponible."),
      { enableHighAccuracy: true, maximumAge: 1000 },
    );
  };
  // règles d'arrêt CERTU / Sareco
  const elapsed = run ? Math.max(0, (now - run.t0) / 1000) : 0;
  useEffect(() => {
    if (!run) return;
    if (elapsed >= 20 * 60 && run.dist > 1000) void finish("echec20", null);
    else if (elapsed >= 30 * 60 && run.dist < 1000) void finish("echec30", null);
  }, [Math.floor(elapsed / 10)]); // eslint-disable-line react-hooks/exhaustive-deps

  const ok = list.filter((r) => r.data.result === "trouvee");
  const mean = (f: (r: SurveyRecord) => number | null) => {
    const v = ok.map(f).filter((x): x is number => x != null);
    return v.length ? v.reduce((m, x) => m + x, 0) / v.length : null;
  };
  const meanSearch = mean((r) => num(r.data.search_s));
  const meanDist = mean((r) => num(r.data.distance_m));
  const meanWalk = mean((r) => (r.data.walk_m == null ? null : num(r.data.walk_m)));
  const speed = (() => {
    const t = ok.reduce((m, r) => m + num(r.data.duration_s), 0);
    const d = ok.reduce((m, r) => m + num(r.data.distance_m), 0);
    return t ? d / 1000 / (t / 3600) : null;
  })();
  const [manual, setManual] = useState({ min: 6, dist: 900, walk: 120 });

  return (
    <div className="col" style={{ gap: "1rem" }}>
      <div className="cols-4">
        <Kpi label="Durée moyenne de recherche" value={meanSearch != null ? `${fr(meanSearch / 60, 1)} min` : "—"} sub={`${ok.length} recherche${ok.length > 1 ? "s" : ""} abouties`} />
        <Kpi label="Distance moyenne en voiture" value={meanDist != null ? `${Math.round(meanDist)} m` : "—"} />
        <Kpi label="Vitesse commerciale" value={speed != null ? `${fr(speed, 1)} km/h` : "—"} />
        <Kpi label="Marche finale moyenne" value={meanWalk != null ? `${Math.round(meanWalk)} m` : "—"} sub={`${list.length - ok.length} échec${list.length - ok.length > 1 ? "s" : ""}`} />
      </div>
      <div className="cols-2" style={{ alignItems: "start" }}>
        <div className="card col" style={{ gap: "0.6rem" }}>
          <h2>Mode chronomètre</h2>
          {!run ? (
            <>
              <p className="tiny">1. Pointez la destination fictive sur la carte (cercle de 250 m). 2. Démarrez au moment d'entrer dans le cercle. 3. Validez quand vous êtes garé.</p>
              <button className="primary" disabled={!editable || !dest} onClick={startRun}>
                ▶ Démarrer la recherche
              </button>
            </>
          ) : (
            <>
              <div className="row between">
                <div style={{ fontSize: "2.2rem", fontWeight: 700 }} className="num">
                  {String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(Math.floor(elapsed % 60)).padStart(2, "0")}
                </div>
                <div className="num">{fr(run.dist / 1000, 2)} km</div>
              </div>
              <div className="tiny muted">Arrêt automatique : « Échec 20' » après 20 min et plus de 1 km, « Échec 30' » après 30 min sous 1 km.</div>
              <div className="row">
                <button className="primary" onClick={() => void finish("trouvee", pos ?? run.track[run.track.length - 1] ?? run.dest)}>
                  🅿 Place trouvée ici
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    stopWatch();
                    setRun(null);
                  }}
                >
                  Abandonner
                </button>
              </div>
            </>
          )}
          {err && <div className="notice warn tiny">{err}</div>}
          <details>
            <summary className="tiny">Saisie manuelle d'une recherche (sans GPS)</summary>
            <div className="row" style={{ marginTop: "0.4rem" }}>
              <label className="row tiny">
                <input type="number" min={0} value={manual.min} onChange={(e) => setManual({ ...manual, min: Number(e.target.value) })} style={{ width: "4rem" }} /> min
              </label>
              <label className="row tiny">
                <input type="number" min={0} value={manual.dist} onChange={(e) => setManual({ ...manual, dist: Number(e.target.value) })} style={{ width: "5rem" }} /> m en voiture
              </label>
              <label className="row tiny">
                <input type="number" min={0} value={manual.walk} onChange={(e) => setManual({ ...manual, walk: Number(e.target.value) })} style={{ width: "4.5rem" }} /> m à pied
              </label>
              <button
                className="small"
                disabled={!editable || !dest}
                onClick={() => {
                  const fail = manual.min >= 30 && manual.dist < 1000 ? "echec30" : manual.min >= 20 && manual.dist > 1000 ? "echec20" : "trouvee";
                  void saveSurvey(b, "recherche", { dest, start: null, found: null, track: [], duration_s: manual.min * 60, search_s: manual.min * 60, distance_m: manual.dist, walk_m: fail === "trouvee" ? manual.walk : null, result: fail, at: nowIso(), manuel: true });
                }}
              >
                Ajouter
              </button>
            </div>
          </details>
          <RecordTable
            rows={list}
            cols={[
              ["Début", (r) => new Date(String(r.data.at)).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })],
              ["Résultat", (r) => (r.data.result === "trouvee" ? "Trouvée" : r.data.result === "echec20" ? "Échec 20'" : "Échec 30'")],
              ["Recherche", (r) => `${fr(num(r.data.search_s) / 60, 1)} min`],
              ["Voiture", (r) => `${r.data.distance_m} m`],
              ["Marche", (r) => (r.data.walk_m != null ? `${r.data.walk_m} m` : "—")],
            ]}
            editable={editable}
          />
        </div>
        <PickMap
          b={b}
          onPick={!run && editable ? setDest : undefined}
          hint={run ? "Recherche en cours" : "Cliquez la destination fictive"}
          circles={dest ? [{ p: dest, r: 250 }] : []}
          track={run?.track}
          marks={[...(dest ? [{ p: dest, color: "#111111", label: "destination" }] : []), ...(pos ? [{ p: pos, color: "#257de0", label: "position", r: 6 }] : []), ...ok.filter((r) => r.data.found).map((r) => ({ p: P(r.data.found), color: "#0aac23", label: `${fr(num(r.data.search_s) / 60, 1)} min`, r: 5 }))]}
        />
      </div>
      {toast.node}
    </div>
  );
}

/* ---------- US-64 — interviews en cordon ---------- */

const PROFILS = ["Résident", "Actif", "Visiteur"];
const MOTIFS = ["Achat", "Travail", "Loisir", "Démarche"];
const DUREES = ["< 1 h", "1–2 h", "2–4 h", "> 4 h", "Journée"];

function Cordon({ b }: { b: CampaignBundle }) {
  const list = recordsOf(b, "cordon");
  const editable = canWrite("surveys") && !b.campaign.locked;
  const toast = useToast();
  const [d, setD] = useState<{ profil: string | null; motif: string | null; duree: string | null; satisfaction: number | null; park: LatLng | null; dest: LatLng | null }>({ profil: null, motif: null, duree: null, satisfaction: null, park: null, dest: null });
  const t0 = useRef(Date.now());
  const troncons = b.troncons.filter((t) => !t.deleted);
  /** Quartier d'un point : secteur du tronçon le plus proche (≤ 150 m), sinon hors périmètre. */
  const quarterOf = (p: LatLng) => {
    let best: string | null = null;
    let bd = 150;
    for (const t of troncons) {
      const n = nearestOnLine(p, t.geom.coordinates);
      if (n.dist < bd) {
        bd = n.dist;
        best = b.sectors.find((s) => s.id === t.sector_id)?.name ?? t.street;
      }
    }
    return best ?? "Hors périmètre";
  };
  const complete = d.profil && d.motif && d.park && d.dest && d.duree;
  const save = async () => {
    if (!complete) return;
    await saveSurvey(b, "cordon", { ...d, walk_m: Math.round(distance(d.park!, d.dest!)), q_park: quarterOf(d.park!), q_dest: quarterOf(d.dest!), at: nowIso(), duree_saisie_s: Math.round((Date.now() - t0.current) / 1000) });
    toast.show(`Interview enregistrée en ${Math.round((Date.now() - t0.current) / 1000)} s`);
    setD({ profil: null, motif: null, duree: null, satisfaction: null, park: null, dest: null });
    t0.current = Date.now();
  };
  const flows = useMemo(() => {
    const m = new Map<string, { in: number; out: number; intra: number }>();
    const g = (k: string) => m.get(k) ?? { in: 0, out: 0, intra: 0 };
    for (const r of list) {
      const a = String(r.data.q_park);
      const z = String(r.data.q_dest);
      if (a === z) m.set(a, { ...g(a), intra: g(a).intra + 1 });
      else {
        m.set(a, { ...g(a), out: g(a).out + 1 });
        m.set(z, { ...g(z), in: g(z).in + 1 });
      }
    }
    return [...m.entries()];
  }, [list]);
  const walks = list.map((r) => num(r.data.walk_m));
  const chip = (k: "profil" | "motif" | "duree", v: string) => (
    <button key={v} className={d[k] === v ? "active" : ""} onClick={() => setD({ ...d, [k]: v })}>
      {v}
    </button>
  );
  const step = !d.park ? "Pointez le lieu de stationnement" : !d.dest ? "Pointez la destination finale" : "Points saisis";
  return (
    <div className="cols-2" style={{ alignItems: "start" }}>
      <div className="card col" style={{ gap: "0.55rem" }}>
        <h2>Interview (30 secondes)</h2>
        <fieldset disabled={!editable} className="col" style={{ border: 0, padding: 0, margin: 0, gap: "0.5rem" }}>
          <div className="seg">{PROFILS.map((v) => chip("profil", v))}</div>
          <div className="seg">{MOTIFS.map((v) => chip("motif", v))}</div>
          <div className="seg">{DUREES.map((v) => chip("duree", v))}</div>
          <div className="row tiny">
            Satisfaction
            <div className="seg">
              {[
                [1, "😞 Mécontent"],
                [2, "😐 Moyen"],
                [3, "🙂 Satisfait"],
              ].map(([v, l]) => (
                <button key={v} className={d.satisfaction === v ? "active" : ""} onClick={() => setD({ ...d, satisfaction: v as number })}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="row">
            <span className="tiny">{step}</span>
            {(d.park || d.dest) && (
              <button className="small ghost" onClick={() => setD({ ...d, park: null, dest: null })}>
                Repointer
              </button>
            )}
            {d.park && d.dest && <span className="badge">{Math.round(distance(d.park, d.dest))} m à pied</span>}
          </div>
          <button className="primary" disabled={!complete} onClick={() => void save()}>
            Enregistrer
          </button>
        </fieldset>
        <div className="tiny">
          {list.length} interview{list.length > 1 ? "s" : ""} · marche acceptée moyenne {walks.length ? `${Math.round(walks.reduce((m, v) => m + v, 0) / walks.length)} m` : "—"}
        </div>
        <h3>Flux entre quartiers</h3>
        {flows.length ? (
          <table className="grid-table">
            <thead>
              <tr>
                <th>Quartier</th>
                <th className="num">Se garent ici pour ailleurs</th>
                <th className="num">Viennent d'ailleurs</th>
                <th className="num">Internes</th>
                <th>Bilan</th>
              </tr>
            </thead>
            <tbody>
              {flows.map(([q, f]) => (
                <tr key={q}>
                  <td>{q}</td>
                  <td className="num">{f.out}</td>
                  <td className="num">{f.in}</td>
                  <td className="num">{f.intra}</td>
                  <td>{f.in > f.out ? <LevelBadge level="warning">{" Déficitaire"}</LevelBadge> : f.out > f.in ? <LevelBadge level="neutral">Bénéficiaire (accueille le report)</LevelBadge> : "Équilibré"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>Les lignes d'origine-destination apparaîtront avec les premières interviews.</Empty>
        )}
      </div>
      <PickMap
        b={b}
        hint={step}
        onPick={editable ? (p) => setD((cur) => (!cur.park ? { ...cur, park: p } : !cur.dest ? { ...cur, dest: p } : cur)) : undefined}
        lines={[
          ...list.map((r) => ({ a: P(r.data.park), b: P(r.data.dest), color: r.data.q_park === r.data.q_dest ? "#8a908c" : "#f47230", w: 2 })),
          ...(d.park && d.dest ? [{ a: d.park, b: d.dest, color: "#111111", dash: "4 4" }] : []),
        ]}
        marks={[
          ...list.flatMap((r) => [
            { p: P(r.data.park), color: "#257de0", r: 4, label: `stationnement — ${r.data.profil}, ${r.data.motif}` },
            { p: P(r.data.dest), color: "#111111", r: 3, label: "destination" },
          ]),
          ...(d.park ? [{ p: d.park, color: "#257de0", label: "stationnement" }] : []),
          ...(d.dest ? [{ p: d.dest, color: "#111111", label: "destination" }] : []),
        ]}
      />
      {toast.node}
    </div>
  );
}

/* ---------- US-71 — données d'exploitation ---------- */

function Operations({ b }: { b: CampaignBundle }) {
  const list = recordsOf(b, "horodateurs");
  const editable = canWrite("surveys") && !b.campaign.locked;
  const toast = useToast();
  const empty = { annee: new Date().getFullYear() - 1, recettes_ttc: 0, heures_payees: 0, transactions: 0, tarif_1h: 1.5, pv: 0, jours_payants: 300, debut: "09:00", fin: "19:00" };
  const [d, setD] = useState<Record<string, any>>(empty);
  const a = useMemo(() => analyse(b), [b]);
  const paying = a.spots.filter((s) => regulationOf(s.regulation).family === "payant");
  const payingCap = paying.reduce((m, s) => m + spotCapacity(s), 0);
  /** Heures × places occupées sur les places payantes, pendant la plage payante d'une journée relevée. */
  const occupiedHoursPerDay = (from: string, to: string) => {
    const ids = new Set(paying.map((s) => s.id));
    const inWindow = new Set(a.passes.filter((p) => p.hour >= from && p.hour < to).map((p) => p.number));
    let n = 0;
    for (const s of a.match.sessions) if (s.kind !== "hors_case" && s.spot_id && ids.has(s.spot_id)) n += s.passes.filter((p) => inWindow.has(p)).length;
    return (n * a.stepMin) / 60;
  };
  const importCsv = async (f: File) => {
    const rows = parseCsv(await f.text());
    if (rows.length < 2) return toast.show("Fichier vide");
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
    const idx = { annee: col("annee", "année", "periode"), recettes_ttc: col("recette"), heures_payees: col("heure"), transactions: col("transaction", "ticket"), tarif_1h: col("tarif"), pv: col("pv", "fps") };
    let n = 0;
    for (const r of rows.slice(1)) {
      if (!r.some((x) => x.trim())) continue;
      const rec: Record<string, any> = { ...empty };
      for (const [k, i] of Object.entries(idx)) if (i >= 0) rec[k] = num(r[i]);
      await saveSurvey(b, "horodateurs", rec);
      n++;
    }
    toast.show(`${n} ligne${n > 1 ? "s" : ""} d'exploitation importée${n > 1 ? "s" : ""}`);
  };
  const field = (k: string, label: string, step = 1) => (
    <label className="field">
      {label}
      <input type="number" min={0} step={step} value={d[k]} onChange={(e) => setD({ ...d, [k]: Number(e.target.value) })} />
    </label>
  );
  return (
    <div className="cols-2" style={{ alignItems: "start" }}>
      <div className="card col" style={{ gap: "0.5rem" }}>
        <h2>Statistiques d'exploitation</h2>
        <p className="tiny muted">
          Saisie ou import CSV (colonnes : annee ; recettes_ttc ; heures_payees ; transactions ; tarif_1h ; pv_fps). {payingCap} places payantes dans l'inventaire.
        </p>
        <fieldset disabled={!editable} className="form-grid" style={{ border: 0, padding: 0, margin: 0 }}>
          {field("annee", "Année")}
          {field("recettes_ttc", "Recettes TTC (€)", 100)}
          {field("heures_payees", "Heures payées")}
          {field("transactions", "Transactions (tickets, paiements mobiles)")}
          {field("tarif_1h", "Tarif moyen 1re heure (€)", 0.1)}
          {field("pv", "PV / FPS émis")}
          {field("jours_payants", "Jours payants par an")}
          <label className="field">
            Plage payante
            <span className="row">
              <input type="time" value={d.debut} onChange={(e) => setD({ ...d, debut: e.target.value })} /> → <input type="time" value={d.fin} onChange={(e) => setD({ ...d, fin: e.target.value })} />
            </span>
          </label>
        </fieldset>
        <div className="row">
          <button className="primary" disabled={!editable || !(d.heures_payees > 0)} onClick={() => (void saveSurvey(b, "horodateurs", d), setD(empty))}>
            Enregistrer
          </button>
          <label className={`btn ${editable ? "" : "disabled"}`}>
            Importer un CSV
            <input type="file" accept=".csv,.txt" hidden onChange={(e) => (e.target.files?.[0] && void importCsv(e.target.files[0]), (e.target.value = ""))} />
          </label>
          <button
            className="ghost small"
            onClick={() => download("modele_exploitation.csv", "﻿annee;recettes_ttc;heures_payees;transactions;tarif_1h;pv_fps\r\n2025;412000;268000;190000;1,50;5200\r\n", "text/csv;charset=utf-8")}
          >
            Modèle CSV
          </button>
        </div>
      </div>
      <div className="col" style={{ gap: "0.8rem" }}>
        {list.length ? (
          list.map((r) => {
            const x = r.data as Record<string, any>;
            const perPlace = payingCap ? x.heures_payees / payingCap : null;
            const meanPaid = x.transactions ? x.heures_payees / x.transactions : null;
            const pvMonth = payingCap ? x.pv / payingCap / 12 : null;
            const occYear = occupiedHoursPerDay(x.debut ?? "09:00", x.fin ?? "19:00") * (x.jours_payants || 300);
            const nonPay = occYear > 0 ? Math.max(0, 1 - x.heures_payees / occYear) : null;
            return (
              <div key={r.id} className="card">
                <div className="row between">
                  <strong>Exploitation {x.annee}</strong>
                  {editable && (
                    <button className="small ghost" onClick={() => void softDelete("surveys", r.id)} aria-label="Supprimer">
                      ✕
                    </button>
                  )}
                </div>
                <div className="cols-2" style={{ marginTop: "0.4rem" }}>
                  <Kpi label="Durée moyenne payée" value={meanPaid != null ? `${fr(meanPaid * 60, 0)} min` : "—"} sub="heures payées / transactions" />
                  <Kpi label="Heures payées par place et par an" value={perPlace != null ? fr(perPlace, 0) : "—"} sub="réf. voirie rotative bien exploitée ≈ 1 200 h" />
                  <Kpi label="PV par place et par mois" value={pvMonth != null ? fr(pvMonth, 2) : "—"} sub="réf. ≈ 2" />
                  <Kpi
                    label="Taux de non-paiement réel"
                    value={nonPay != null ? <LevelBadge level={nonPay > 0.5 ? "critical" : nonPay > 0.3 ? "warning" : "good"}>{` ${Math.round(nonPay * 100)} %`}</LevelBadge> : "—"}
                    sub={occYear ? `${Math.round(occYear).toLocaleString("fr-FR")} h occupées mesurées / an contre ${Number(x.heures_payees).toLocaleString("fr-FR")} h payées` : "aucun passage relevé dans la plage payante"}
                  />
                </div>
                <p className="tiny muted" style={{ marginTop: "0.4rem" }}>
                  Occupation mesurée sur le terrain ({fr(occupiedHoursPerDay(x.debut ?? "09:00", x.fin ?? "19:00"), 0)} places × heures par jour entre {x.debut ?? "09:00"} et {x.fin ?? "19:00"}) extrapolée à{" "}
                  {x.jours_payants || 300} jours payants.
                </p>
              </div>
            );
          })
        ) : (
          <Empty>Aucune donnée d'exploitation saisie.</Empty>
        )}
      </div>
      {toast.node}
    </div>
  );
}

/* ---------- tableau générique ---------- */

function RecordTable({ rows, cols, editable }: { rows: SurveyRecord[]; cols: [string, (r: SurveyRecord) => string][]; editable: boolean }) {
  if (!rows.length) return null;
  return (
    <div className="table-wrap">
      <table className="grid-table">
        <thead>
          <tr>
            {cols.map(([h]) => (
              <th key={h}>{h}</th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              {cols.map(([h, f]) => (
                <td key={h} className="tiny">
                  {f(r)}
                </td>
              ))}
              <td>
                {editable && (
                  <button className="small ghost" onClick={() => void softDelete("surveys", r.id)} aria-label="Supprimer">
                    ✕
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
