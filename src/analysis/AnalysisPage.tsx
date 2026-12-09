import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapView } from "../components/MapView";
import { boundsOf, spotShape } from "../components/spotLayers";
import { Empty, fmtTime, LevelBadge, Modal, pct } from "../components/ui";
import { useCampaign } from "../context";
import { analyse, DURATION_CLASSES, hoursLabel, ratios, respectRatios, type Analysis, type Ratio } from "../lib/analysis";
import { INFRACTIONS, OBS_STATUS, REG_FAMILIES, regulationOf, type RegFamily } from "../lib/labels";
import { obsIdentifier } from "../lib/matching";
import type { CampaignBundle, Spot } from "../types";
import { CLASS_VAR, DurationChart, DurationLegend, DurationTable, exportCsvTable, exportPng, exportSvg, FlowChart } from "./charts";

export interface Filters {
  circuit: string;
  sector: string;
  troncon: string;
  family: string;
}

export function useFilteredAnalysis(b: CampaignBundle, f: Filters): Analysis {
  return useMemo(() => {
    let ids: Set<string> | null = null;
    if (f.sector !== "all" || f.troncon !== "all" || f.family !== "all") {
      ids = new Set(
        b.spots
          .filter(
            (s) =>
              (f.sector === "all" || s.sector_id === f.sector || b.troncons.find((t) => t.id === s.troncon_id)?.sector_id === f.sector) &&
              (f.troncon === "all" || s.troncon_id === f.troncon) &&
              (f.family === "all" || regulationOf(s.regulation).family === f.family),
          )
          .map((s) => s.id),
      );
    }
    return analyse(b, { circuitIds: f.circuit === "all" ? null : [f.circuit], spotIds: ids });
  }, [b, f.circuit, f.sector, f.troncon, f.family]);
}

export function FilterBar({ b, f, setF }: { b: CampaignBundle; f: Filters; setF: (f: Filters) => void }) {
  return (
    <div className="row" role="group" aria-label="Filtres">
      <select value={f.circuit} onChange={(e) => setF({ ...f, circuit: e.target.value })} aria-label="Circuit">
        <option value="all">Tous les circuits</option>
        {b.circuits.filter((c) => !c.deleted).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <select value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })} aria-label="Secteur">
        <option value="all">Tous les secteurs</option>
        {b.sectors.filter((s) => !s.deleted).map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <select value={f.troncon} onChange={(e) => setF({ ...f, troncon: e.target.value })} aria-label="Tronçon">
        <option value="all">Tous les tronçons</option>
        {b.troncons.filter((t) => !t.deleted).map((t) => (
          <option key={t.id} value={t.id}>
            {t.code} — {t.street}
          </option>
        ))}
      </select>
      <select value={f.family} onChange={(e) => setF({ ...f, family: e.target.value })} aria-label="Réglementation">
        <option value="all">Toutes réglementations</option>
        {REG_FAMILIES.filter((r) => r.id !== "interdit").map((r) => (
          <option key={r.id} value={r.id}>
            {r.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export const ALL: Filters = { circuit: "all", sector: "all", troncon: "all", family: "all" };
export const isAll = (f: Filters) => f.circuit === "all" && f.sector === "all" && f.troncon === "all" && f.family === "all";

/** Durées, flux, ratios CERTU et carte des tensions (US-52 à US-56). */
export default function AnalysisPage() {
  const b = useCampaign();
  const [f, setF] = useState<Filters>(ALL);
  const a = useFilteredAnalysis(b, f);
  const [unit, setUnit] = useState<"veh" | "pct">("veh");
  const [view, setView] = useState<"chart" | "table">("chart");
  const svgRef = useRef<SVGSVGElement>(null);
  const rs = useMemo(() => ratios(a, { densite: b.campaign.fiche?.densiteCommerciale, areaHa: isAll(f) ? b.campaign.area_ha : null }), [a, b.campaign, f]);
  const respect = useMemo(() => (b.campaign.protocols.includes("occupation_respect") ? respectRatios(b.observations) : []), [b.campaign.protocols, b.observations]);
  const sessions = a.match.sessions.filter((s) => s.kind !== "hors_case");
  const classTotals = DURATION_CLASSES.map((c) => ({ c, n: sessions.filter((s) => a.sessionClass.get(s.id) === c.id).length }));
  const name = `${b.campaign.study_id}_durees`;

  if (!a.rows.length) return <div className="page"><Empty>Aucune place dans ce filtre.</Empty></div>;

  return (
    <div className="page">
      <div className="row between">
        <h1 style={{ margin: 0 }}>Durées, ratios et carte des tensions</h1>
        <FilterBar b={b} f={f} setF={setF} />
      </div>
      {b.campaign.locked && (
        <div style={{ margin: "0.5rem 0" }}>
          <span className="seal" title={`SHA-256 ${b.campaign.lock_hash ?? ""}`}>
            🔒 Données certifiées
          </span>
        </div>
      )}

      <div className="card chart-card" style={{ marginTop: "0.8rem" }}>
        <div className="row between">
          <div>
            <h2 style={{ margin: 0 }}>Véhicules garés par classe de durée</h2>
            <div className="tiny">
              {sessions.length} stationnements · capacité {a.totalCapacity} places · pas de {a.stepMin} min
            </div>
          </div>
          <div className="row">
            <div className="seg" role="group" aria-label="Unité de l'axe">
              <button className={unit === "veh" ? "active" : ""} onClick={() => setUnit("veh")}>
                Véhicules
              </button>
              <button className={unit === "pct" ? "active" : ""} onClick={() => setUnit("pct")}>
                % capacité
              </button>
            </div>
            <div className="seg" role="group" aria-label="Vue">
              <button className={view === "chart" ? "active" : ""} onClick={() => setView("chart")}>
                Graphique
              </button>
              <button className={view === "table" ? "active" : ""} onClick={() => setView("table")}>
                Tableau
              </button>
            </div>
            <button className="small" onClick={() => exportPng(svgRef.current, name)} disabled={view !== "chart"}>
              PNG
            </button>
            <button className="small" onClick={() => exportSvg(svgRef.current, name)} disabled={view !== "chart"}>
              SVG
            </button>
            <button
              className="small"
              onClick={() =>
                exportCsvTable(
                  name,
                  ["passage", "heure", ...DURATION_CLASSES.map((c) => c.short), "occupees", "capacite", "taux", "entrees", "sorties", "hors_case"],
                  a.stats.filter((s) => s.surveyed).map((s) => [s.pass.number, s.pass.hour, ...DURATION_CLASSES.map((c) => s.byClass[c.id]), s.occupied, s.capacity, s.pct.toFixed(3), s.arrivals, s.departures, s.offSpot]),
                )
              }
            >
              CSV
            </button>
          </div>
        </div>
        <figure style={{ margin: "0.6rem 0 0" }}>{view === "chart" ? <DurationChart a={a} unit={unit} svgRef={svgRef} /> : <DurationTable a={a} />}</figure>
        <DurationLegend />
        <div className="row" style={{ marginTop: "0.6rem", gap: "0.4rem" }}>
          {classTotals.map(({ c, n }) => (
            <span key={c.id} className="badge" title={c.hint}>
              <span className="swatch" style={{ background: CLASS_VAR[c.id] }} /> {c.short} : {n} ({sessions.length ? pct(n / sessions.length) : "—"})
            </span>
          ))}
        </div>
        <EventsNote b={b} />
      </div>

      <div className="cols-2" style={{ marginTop: "1rem", alignItems: "start" }}>
        <div className="card">
          <h2>Flux d'entrées et de sorties</h2>
          <FlowChart a={a} />
          <div className="legend">
            <span className="item">
              <span className="swatch" style={{ background: "var(--c-entree)" }} /> Entrées (nouveaux véhicules au passage)
            </span>
            <span className="item">
              <span className="swatch" style={{ background: "var(--c-sortie)" }} /> Sorties (présents au passage précédent, partis)
            </span>
          </div>
          <FlowCheck a={a} />
        </div>
        <div className="card">
          <h2>Ratios CERTU</h2>
          <RatioList list={rs} />
          {respect.length > 0 && (
            <>
              <h3 style={{ marginTop: "0.8rem" }}>Occupation–respect</h3>
              <RatioList list={respect} />
            </>
          )}
        </div>
      </div>

      <TensionMap b={b} a={a} />
    </div>
  );
}

function EventsNote({ b }: { b: CampaignBundle }) {
  const ev = b.campaign.events ?? [];
  if (!ev.length) return null;
  return (
    <div className="tiny" style={{ marginTop: "0.5rem" }}>
      Annotations :{" "}
      {ev.map((e) => (
        <span key={e.id} className="badge" style={{ marginRight: 4 }}>
          {fmtTime(e.at).slice(0, 5)} · {e.code ? `${e.code} ` : ""}
          {e.text}
        </span>
      ))}
    </div>
  );
}

function FlowCheck({ a }: { a: Analysis }) {
  const rows = a.stats
    .map((s, i) => ({ s, p: a.stats[i - 1] }))
    .filter(({ s, p }) => p && s.surveyed && p.surveyed);
  const ok = rows.every(({ s, p }) => p!.occupied + s.arrivals - s.departures === s.occupied);
  if (!rows.length) return null;
  return (
    <div className={`notice ${ok ? "" : "warn"}`} style={{ marginTop: "0.5rem" }}>
      {ok ? "✓" : "!"} Équilibre vérifié à chaque passage : Occupation(t) = Occupation(t−1) + Entrées(t) − Sorties(t)
      {!ok && " — écart dû à des places neutralisées, à des véhicules à cheval ou à des sections."}
    </div>
  );
}

export function RatioList({ list }: { list: Ratio[] }) {
  return (
    <div className="col" style={{ gap: "0.5rem" }}>
      {list.map((r) => (
        <div key={r.id} className="row between top" style={{ borderBottom: "1px solid var(--line)", paddingBottom: "0.45rem", flexWrap: "nowrap" }}>
          <div style={{ minWidth: 0 }}>
            <div>
              <strong>{r.label}</strong>
            </div>
            <div className="tiny">{r.formula}</div>
            <div style={{ marginTop: 3 }}>
              <LevelBadge level={r.level}>{r.diagnostic}</LevelBadge>
            </div>
          </div>
          <div className="num" style={{ fontSize: "1.25rem", fontWeight: 650, whiteSpace: "nowrap" }}>
            {r.display}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- carte choroplèthe (US-55) ---------- */

const OCC_LEVELS = [
  { max: 0.8, color: "#0aac23", label: "< 80 % — facile", icon: "✓", level: "good" as const },
  { max: 0.95, color: "#fbb315", label: "80–95 % — tendu", icon: "!", level: "warning" as const },
  { max: Infinity, color: "#dc3c3d", label: "> 95 % — saturé", icon: "✕", level: "critical" as const },
];
const DUR_STEPS = [
  { max: 60, color: "#d6e6fb", label: "≤ 1 h" },
  { max: 120, color: "#a6c8f4", label: "1–2 h" },
  { max: 240, color: "#6aa3ea", label: "2–4 h" },
  { max: 480, color: "#2f7bd9", label: "4–8 h" },
  { max: Infinity, color: "#174f97", label: "> 8 h" },
];

function TensionMap({ b, a }: { b: CampaignBundle; a: Analysis }) {
  const [t, setT] = useState<number>(-1); // -1 = journée
  const [mode, setMode] = useState<"occ" | "dur">("occ");
  const [spot, setSpot] = useState<Spot | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const surveyedIdx = a.stats.map((s, i) => (s.surveyed ? i : -1)).filter((i) => i >= 0);

  /** Taux d'occupation par tronçon (ou par place hors tronçon) au passage t, ou moyenne de la journée. */
  const occOf = useMemo(() => {
    const idx = t >= 0 ? [t] : surveyedIdx;
    const groups = new Map<string, { occ: number; cap: number }>();
    for (const r of a.rows) {
      const key = r.spot.troncon_id ?? r.spot.id;
      const g = groups.get(key) ?? { occ: 0, cap: 0 };
      for (const i of idx) {
        const c = r.cells[i];
        if (c.kind === "non_releve" || c.kind === "neutralisee" || c.kind === "exempte") continue;
        g.cap += Math.max(1, r.spot.capacity_override ?? r.spot.capacity);
        g.occ += c.text.startsWith("↔") ? 1 : c.sessions.length;
      }
      groups.set(key, g);
    }
    return (s: Spot) => {
      const g = groups.get(s.troncon_id ?? s.id);
      return g && g.cap ? g.occ / g.cap : null;
    };
  }, [a, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const durOf = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const s of a.match.sessions) {
      if (s.kind === "hors_case" || s.excludeFromDurations || !s.spot_id) continue;
      if (t >= 0 && !s.passes.includes(a.passes[t].number)) continue;
      const sp = a.spots.find((x) => x.id === s.spot_id);
      const key = sp?.troncon_id ?? s.spot_id;
      m.set(key, [...(m.get(key) ?? []), s.durationMin]);
    }
    return (s: Spot) => {
      const l = m.get(s.troncon_id ?? s.id);
      return l?.length ? l.reduce((x, y) => x + y, 0) / l.length : null;
    };
  }, [a, t]);

  useEffect(() => {
    const g = layer.current;
    if (!ready || !g) return;
    g.clearLayers();
    for (const r of a.rows) {
      const s = r.spot;
      let color = "#ffffff";
      let label = "Non relevé";
      if (mode === "occ") {
        const v = occOf(s);
        if (v != null) {
          const lv = OCC_LEVELS.find((x) => v < x.max) ?? OCC_LEVELS[2];
          color = lv.color;
          label = `${lv.icon} ${pct(v)} (${s.troncon_id ? "tronçon" : "place"})`;
        }
      } else {
        const v = durOf(s);
        if (v != null) {
          color = (DUR_STEPS.find((x) => v <= x.max) ?? DUR_STEPS[4]).color;
          label = `durée moyenne ${hoursLabel(v)}`;
        }
      }
      spotShape(s, { color: "#3a3d3b", weight: 1, fillColor: color, fillOpacity: color === "#ffffff" ? 0.3 : 0.85 })
        .bindTooltip(`<strong>${s.code}</strong> · ${regulationOf(s.regulation).code}<br>${label}`)
        .on("click", () => setSpot(s))
        .addTo(g);
    }
    const passNo = t >= 0 ? a.passes[t].number : null;
    for (const o of b.observations) {
      if (o.deleted || !(o.is_off_spot || o.status === "hors_case") || o.lat == null || o.lng == null) continue;
      if (passNo != null && o.pass_number !== passNo) continue;
      const inf = INFRACTIONS.find((x) => x.id === o.infraction);
      L.circleMarker([o.lat, o.lng], { radius: 6, color: "#ffffff", weight: 2, fillColor: "#5b2a86", fillOpacity: 1 })
        .bindTooltip(`Hors-case · ${o.pass_hour} · ${inf?.label ?? o.infraction ?? ""}${o.opposite_side ? " (côté opposé)" : ""}${obsIdentifier(o) ? " · " + obsIdentifier(o) : ""}`)
        .on("click", () => {
          const sp = b.spots.find((x) => x.id === o.section_id);
          if (sp) setSpot(sp);
        })
        .addTo(g);
    }
  }, [ready, a, mode, occOf, durOf, t, b.observations, b.spots]);

  return (
    <div className="card" style={{ marginTop: "1rem" }}>
      <div className="row between">
        <h2 style={{ margin: 0 }}>Carte des tensions</h2>
        <div className="seg" role="group" aria-label="Symbologie">
          <button className={mode === "occ" ? "active" : ""} onClick={() => setMode("occ")}>
            Taux d'occupation
          </button>
          <button className={mode === "dur" ? "active" : ""} onClick={() => setMode("dur")}>
            Durée moyenne
          </button>
        </div>
      </div>
      <div className="row" style={{ margin: "0.6rem 0" }}>
        <label className="grow row" style={{ flexWrap: "nowrap" }}>
          <span className="tiny" style={{ whiteSpace: "nowrap" }}>
            {t < 0 ? "Journée (moyenne)" : a.passes[t].label}
          </span>
          <input type="range" min={-1} max={a.passes.length - 1} value={t} onChange={(e) => setT(Number(e.target.value))} className="grow" aria-label="Curseur temporel" />
        </label>
        <button className="small" onClick={() => setT(-1)}>
          Journée
        </button>
      </div>
      <div className="map-wrap" style={{ height: 480 }}>
        <MapView
          center={b.campaign.center}
          zoom={b.campaign.zoom}
          onReady={(m) => {
            mapRef.current = m;
            layer.current = L.layerGroup().addTo(m);
            const bb = boundsOf(a.spots);
            if (bb) m.fitBounds(bb, { padding: [30, 30], maxZoom: 20 });
            setReady(true);
          }}
        >
          <div className="map-legend">
            {mode === "occ"
              ? OCC_LEVELS.map((l) => (
                  <div key={l.label} className="item">
                    <span className="swatch" style={{ background: l.color }} /> {l.icon} {l.label}
                  </div>
                ))
              : DUR_STEPS.map((l) => (
                  <div key={l.label} className="item">
                    <span className="swatch" style={{ background: l.color }} /> {l.label}
                  </div>
                ))}
            <div className="item">
              <span className="swatch" style={{ background: "#5b2a86", borderRadius: "50%" }} /> Hors-case
            </div>
            <div className="tiny">Taux calculé par tronçon (place isolée sinon). Cliquez une place : historique.</div>
          </div>
        </MapView>
      </div>
      {spot && <SpotHistory b={b} a={a} spot={spot} onClose={() => setSpot(null)} />}
    </div>
  );
}

export function SpotHistory({ b, a, spot, onClose }: { b: CampaignBundle; a: Analysis; spot: Spot; onClose: () => void }) {
  const row = a.rows.find((r) => r.spot.id === spot.id);
  const offs = b.observations.filter((o) => !o.deleted && o.is_off_spot && o.section_id === spot.id);
  const fam: RegFamily = regulationOf(spot.regulation).family;
  return (
    <Modal title={`${spot.code} — historique de la journée`} onClose={onClose}>
      <div className="tiny" style={{ marginBottom: "0.5rem" }}>
        {regulationOf(spot.regulation).label} ({fam}) · {spot.street ?? ""} · capacité {spot.capacity_override ?? spot.capacity}
      </div>
      <table className="grid-table" style={{ width: "100%" }}>
        <thead>
          <tr>
            <th>Passage</th>
            <th>État</th>
            <th>Classe de durée</th>
            <th>Hors-case rattachés</th>
          </tr>
        </thead>
        <tbody>
          {a.passes.map((p, i) => {
            const c = row?.cells[i];
            const cls = c?.sessions.map((s) => DURATION_CLASSES.find((d) => d.id === a.sessionClass.get(s.id))?.short).join(", ");
            const o = offs.filter((x) => x.pass_number === p.number);
            return (
              <tr key={p.number}>
                <th>{p.hour}</th>
                <td className={`${c?.kind ?? ""} ${c?.changed ? "changed" : ""}`}>{c ? (c.kind === "libre" ? OBS_STATUS.libre : c.text) : "—"}</td>
                <td>{cls || ""}</td>
                <td>{o.map((x) => INFRACTIONS.find((i) => i.id === x.infraction)?.label ?? x.infraction).join(", ")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Modal>
  );
}

