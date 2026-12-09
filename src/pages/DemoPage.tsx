import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MapView } from "../components/MapView";
import { CircuitQr, ensureToken } from "../components/Qr";
import { boundsOf, spotShape } from "../components/spotLayers";
import { Empty, fmtTime, Kpi, pct, Tabs, useNow, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { put, uid } from "../db/store";
import { analyse, type Analysis } from "../lib/analysis";
import { gridFromCsv, observationsToCsv, readObservationCsv, type CsvGrid } from "../lib/csv";
import { JURY_OFFSPOT, JURY_TRUTH } from "../lib/demo";
import { distance } from "../lib/geo";
import { colorLabel, INFRACTIONS, typeLabel } from "../lib/labels";
import { latestObservations, obsIdentifier, sigLongLabel } from "../lib/matching";
import { fragmentKey } from "../lib/plate";
import { fmtDuration } from "../lib/schedule";
import type { CampaignBundle, Circuit, PaperSheet, Spot } from "../types";
import { loadScenario } from "./Home";

type Tab = "script" | "rejeu" | "banc";

/** Démonstration jury (US-74 à US-76). */
export default function DemoPage() {
  const b = useCampaign();
  const [tab, setTab] = useState<Tab>("script");
  return (
    <div className="page">
      <h1>Démonstration jury</h1>
      <Tabs
        tabs={[
          { id: "script", label: "1 · Scénario et QR codes" },
          { id: "rejeu", label: "2 · Rejeu cartographique + grille CSV" },
          { id: "banc", label: "3 · Banc d'essai papier / smartphone" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "script" && <Script b={b} />}
      {tab === "rejeu" && <Replay b={b} />}
      {tab === "banc" && <Bench b={b} />}
    </div>
  );
}

/* ============================== Scénario (US-74) ============================== */

const vehLabel = (x: { frag: string; type: any; couleur: any }) => `${typeLabel(x.type)} ${colorLabel(x.couleur).toLowerCase()} · ${x.frag}`;

function Script({ b }: { b: CampaignBundle }) {
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const circuits = b.circuits.filter((c) => !c.deleted);
  const isJury = b.campaign.demo === "jury";
  const last = b.campaign.passes[b.campaign.passes.length - 1];

  const reload = async (kind: "jury" | "journee") => {
    setBusy(kind);
    try {
      const r = await loadScenario(kind);
      toast.show(`Scénario prêt en ${(r.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} s`);
      nav(`/c/${r.id}/demo`);
    } catch (e: any) {
      toast.show(e.message);
    } finally {
      setBusy(null);
    }
  };

  const allTokens = async () => {
    for (const c of circuits) await ensureToken(b.campaign, c);
  };

  const a = useMemo(() => analyse(b), [b]);
  const byCircuit = (c: Circuit) => {
    const ca = analyse(b, { circuitIds: [c.id] });
    return ca.stats.map((s) => ({ hour: s.pass.hour, surveyed: s.surveyed, occ: s.occupied, cap: s.capacity, arr: s.arrivals, dep: s.departures }));
  };

  return (
    <div className="col" style={{ gap: "1rem" }}>
      <div className="card row between">
        <div>
          <strong>Charger le scénario « Démo jury »</strong>
          <div className="tiny">20 places (P01–P16 + section S01 de 4 places), circuits A et B, passages 07 h et 08 h pré-remplis à 15/20, passage 09 h à jouer en direct.</div>
        </div>
        <div className="row">
          <button className="primary" disabled={!!busy} onClick={() => reload("jury")}>
            {busy === "jury" ? "Chargement…" : "Charger le scénario Démo Jury"}
          </button>
          <button disabled={!!busy} onClick={() => reload("journee")}>
            Journée type 06 h–20 h
          </button>
        </div>
      </div>

      {!isJury && <div className="notice">Cette campagne n'est pas le scénario jury : le script ci-dessous s'applique au scénario « Démo jury ».</div>}

      <div className="cols-2">
        <div className="card">
          <h2>Déroulé (≈ 6 minutes)</h2>
          <ol style={{ margin: 0, paddingLeft: "1.2rem", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
            <li>
              <strong>Volet 1 — préparation.</strong> <Link to="../inventaire">Inventaire</Link> : 16 places dessinées sur l'orthophoto IGN + une section sans marquage ; deux places masquées par
              les arbres restent « à vérifier ». <Link to="../circuits">Circuits</Link> : A (10 places) et B (10 places).
            </li>
            <li>
              <strong>Même occupation, rotation différente.</strong> <Link to="../grille">Grille</Link> : 15/20 à 07 h et 08 h (75 %), mais 0 véhicule renouvelé sur A contre 6 sur B.
            </li>
            <li>
              <strong>Passage 09 h en direct.</strong> Scanner un QR code ci-dessous avec un téléphone, « Démarrer le passage de 09 h », suivre la feuille de route ; ajouter le
              hors-case. La supervision et la grille se mettent à jour en temps réel.
            </li>
            <li>
              <strong>Traçabilité.</strong> Onglet 2 : rejeu des 3 passages, position exacte de chaque saisie, grille reconstruite depuis le CSV exporté.
            </li>
            <li>
              <strong>Valeur.</strong> Onglet 3 : chronomètre réel du smartphone contre la fiche papier témoin (temps, décalages de ligne, erreurs de rapprochement).
            </li>
          </ol>
        </div>
        <div className="card">
          <h2>État du scénario</h2>
          <table className="grid-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Circuit</th>
                {a.passes.map((p) => (
                  <th key={p.number}>{p.hour.replace(":00", " h")}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {circuits.map((c) => (
                <tr key={c.id}>
                  <th>
                    <span className="swatch" style={{ background: c.color }} /> {c.name}
                  </th>
                  {byCircuit(c).map((s, i) => (
                    <td key={i}>
                      {s.surveyed ? (
                        <>
                          {s.occ}/{s.cap}
                          {i > 0 ? <div className="tiny">+{s.arr} / −{s.dep}</div> : null}
                        </>
                      ) : (
                        <span className="tiny">à jouer</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                {a.stats.map((s) => (
                  <td key={s.pass.number}>{s.surveyed ? `${s.occupied}/${s.capacity} · ${pct(s.pct)}` : ""}</td>
                ))}
              </tr>
            </tfoot>
          </table>
          <p className="tiny" style={{ marginTop: "0.5rem" }}>
            Entrées / sorties par passage. Circuit A : véhicules immobiles (« ventouses ») ; circuit B : forte rotation à occupation constante.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <h2 style={{ margin: 0 }}>QR codes des circuits (US-21)</h2>
          <button onClick={allTokens}>Créer les liens manquants</button>
        </div>
        <div className="cols-3" style={{ marginTop: "0.7rem" }}>
          {circuits.map((c) => (
            <div key={c.id} className="col" style={{ alignItems: "stretch" }}>
              <CircuitQr campaign={b.campaign} circuit={c} />
              <Link className="btn small" to={`/terrain/${b.campaign.id}/${c.id}`}>
                Ouvrir la saisie sur ce poste
              </Link>
            </div>
          ))}
        </div>
      </div>

      {isJury && (
        <div className="card">
          <h2>Feuille de route du passage {last.hour.replace(":00", " h")} (à saisir en direct)</h2>
          <div className="cols-2">
            {circuits.map((c) => (
              <div key={c.id}>
                <h3>
                  <span className="swatch" style={{ background: c.color }} /> {c.name}
                </h3>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                  <tbody>
                    {c.spot_ids.map((id) => {
                      const s = b.spots.find((x) => x.id === id);
                      if (!s) return null;
                      const t = JURY_TRUTH[s.code] ?? [];
                      const now = t[2] ?? null;
                      const before = t[1] ?? null;
                      const list = Array.isArray(now) ? now : now ? [now] : [];
                      const prevList = Array.isArray(before) ? before : before ? [before] : [];
                      return (
                        <tr key={id} style={{ borderBottom: "1px solid var(--line)" }}>
                          <td style={{ padding: "0.25rem 0.4rem", fontWeight: 650 }}>{s.code}</td>
                          <td style={{ padding: "0.25rem 0.4rem" }}>
                            {!list.length
                              ? "Libre"
                              : list.map((x, k) => (
                                  <div key={k}>{prevList.some((p) => p.frag === x.frag) ? <strong>= Même véhicule</strong> : <>Nouveau : {vehLabel(x)}</>}</div>
                                ))}
                            {s.code === JURY_OFFSPOT.near && (
                              <div style={{ color: "var(--offspot)" }}>
                                + Hors-case : {typeLabel(JURY_OFFSPOT.type).toLowerCase()} {colorLabel(JURY_OFFSPOT.couleur).toLowerCase()} {JURY_OFFSPOT.frag}, {INFRACTIONS.find((i) => i.id === JURY_OFFSPOT.infraction)?.label.toLowerCase()}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
          <p className="tiny">Identifiants entièrement fictifs. Mode d'identification de la démo : hybride (empreinte visuelle + fragment « CD-287 »).</p>
        </div>
      )}
      {toast.node}
    </div>
  );
}

/* ============================== Rejeu (US-75) ============================== */

type CellState = "libre" | "meme" | "nouveau" | "rotation" | "non_releve" | "neutralisee";
const STATE_STYLE: Record<CellState, { fill: string; stroke: string; label: string; icon: string }> = {
  meme: { fill: "#0f4d45", stroke: "#0f4d45", label: "Même véhicule qu'au passage précédent", icon: "🔒" },
  rotation: { fill: "#f47230", stroke: "#f47230", label: "Véhicule changé à occupation constante", icon: "↻" },
  nouveau: { fill: "#257de0", stroke: "#257de0", label: "Arrivée sur une place libre", icon: "＋" },
  libre: { fill: "#ffffff", stroke: "#5d6360", label: "Libre", icon: "○" },
  neutralisee: { fill: "#8a908c", stroke: "#5d6360", label: "Neutralisée / exempté", icon: "▨" },
  non_releve: { fill: "#ffffff", stroke: "#8a908c", label: "Non relevé", icon: "·" },
};

function cellState(a: Analysis, rowIdx: number, i: number): CellState {
  const c = a.rows[rowIdx].cells[i];
  if (c.kind === "non_releve") return "non_releve";
  if (c.kind === "neutralisee" || c.kind === "exempte") return "neutralisee";
  if (!c.sessions.length) return "libre";
  if (c.changed) return "rotation";
  const prev = i > 0 ? a.rows[rowIdx].cells[i - 1] : null;
  const prevIds = new Set(prev?.sessions.map((s) => s.id) ?? []);
  return c.sessions.every((s) => prevIds.has(s.id)) ? "meme" : "nouveau";
}

function Replay({ b }: { b: CampaignBundle }) {
  const a = useMemo(() => analyse(b), [b]);
  const surveyed = a.stats.map((s, i) => ({ s, i })).filter((x) => x.s.surveyed);
  const [i, setI] = useState(() => surveyed[surveyed.length - 1]?.i ?? 0);
  const [playing, setPlaying] = useState(false);
  const [showPoints, setShowPoints] = useState(true);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [csvName, setCsvName] = useState<string>("export généré depuis la base");
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const pass = a.passes[i];

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setI((x) => (x + 1) % a.passes.length), 2200);
    return () => clearInterval(t);
  }, [playing, a.passes.length]);

  const obs = useMemo(
    () => latestObservations(b.observations, b.spots).filter((o) => !o.deleted && o.pass_number === pass?.number),
    [b.observations, b.spots, pass?.number],
  );
  const spotById = useMemo(() => new Map(b.spots.map((s) => [s.id, s] as const)), [b.spots]);
  const circuitColor = useMemo(() => new Map(b.circuits.map((c) => [c.id, c.color] as const)), [b.circuits]);

  useEffect(() => {
    const map = mapRef.current;
    const g = layer.current;
    if (!ready || !map || !g || !pass) return;
    g.clearLayers();
    a.rows.forEach((r, ri) => {
      const st = cellState(a, ri, i);
      const sty = STATE_STYLE[st];
      const shape = spotShape(r.spot, {
        color: sty.stroke,
        weight: st === "rotation" ? 3 : 1.5,
        fillColor: sty.fill,
        fillOpacity: st === "libre" || st === "non_releve" ? 0.35 : 0.75,
        dashArray: st === "non_releve" ? "3 4" : undefined,
        className: st === "rotation" ? "halo" : undefined,
      });
      const c = r.cells[i];
      shape.bindTooltip(`${r.spot.code} ${sty.icon}`, { permanent: true, direction: "center", className: "spot-label" });
      shape.bindPopup(`<strong>${r.spot.code}</strong> — ${sty.label}<br>${c.text || "—"}`);
      shape.addTo(g);
    });
    if (showPoints) {
      for (const o of obs) {
        if (o.lat == null || o.lng == null) continue;
        const off = o.status === "hors_case" || o.is_off_spot;
        const ref = spotById.get((off ? o.section_id : o.spot_id) ?? "");
        if (ref) L.polyline([[o.lat, o.lng], ref.center], { color: off ? "#d02f2f" : "#5d6360", weight: 1, dashArray: "2 3", opacity: 0.9 }).addTo(g);
        const m = L.circleMarker([o.lat, o.lng], {
          radius: off ? 8 : 4,
          color: "#ffffff",
          weight: off ? 2 : 1,
          fillColor: off ? "#d02f2f" : (circuitColor.get(o.circuit_id) ?? "#257de0"),
          fillOpacity: 1,
        });
        const d = ref ? Math.round(distance([o.lat, o.lng], ref.center)) : null;
        m.bindPopup(
          `<strong>${off ? "Hors-case" : (ref?.code ?? "?")}</strong> · ${fmtTime(o.observed_at)}<br>` +
            `${off ? (INFRACTIONS.find((x) => x.id === o.infraction)?.label ?? "") + (ref ? ` · rattaché à ${ref.code}` : "") + "<br>" : ""}` +
            `${o.status === "libre" ? "Libre" : obsIdentifier(o) || "véhicule"} ${sigLongLabel(o.vehicle_sig) ? "· " + sigLongLabel(o.vehicle_sig) : ""}<br>` +
            `GPS ${o.lat.toFixed(6)}, ${o.lng.toFixed(6)} ± ${o.accuracy ?? "?"} m${d != null ? ` · ${d} m de la place` : ""}<br>` +
            `<span style="color:#5d6360">${o.input === "telephone" ? "Saisie smartphone" : o.input === "demo" ? "Pré-remplissage de démonstration" : (o.input ?? "")}${o.surveyor ? " · " + o.surveyor : ""}</span>`,
        );
        m.addTo(g);
      }
    }
  }, [ready, a, i, obs, showPoints, pass, spotById, circuitColor]);

  const csv = useMemo(() => csvText ?? observationsToCsv(b), [b, csvText]);
  const parsed = useMemo(() => readObservationCsv(csv), [csv]);
  const grid = useMemo(() => gridFromCsv(parsed.records, b.campaign.passes, b.spots), [parsed, b.campaign.passes, b.spots]);
  const check = useMemo(() => compareGrids(a, grid), [a, grid]);
  const phoneObs = obs.filter((o) => o.input === "telephone");
  const off = obs.filter((o) => o.status === "hors_case" || o.is_off_spot);

  if (!b.spots.length) return <Empty>Aucune place.</Empty>;

  return (
    <div className="col" style={{ gap: "0.8rem" }}>
      <div className="row between">
        <div className="seg" role="group" aria-label="Passage">
          {a.passes.map((p, k) => (
            <button key={p.number} className={k === i ? "active" : ""} onClick={() => setI(k)} disabled={!a.stats[k].surveyed}>
              Passage {p.number} ({p.hour.replace(":00", " h")})
            </button>
          ))}
        </div>
        <div className="row">
          <button onClick={() => setPlaying(!playing)}>{playing ? "⏸ Pause" : "▶ Rejouer"}</button>
          <label className="check">
            <input type="checkbox" checked={showPoints} onChange={(e) => setShowPoints(e.target.checked)} /> Points GPS des saisies
          </label>
        </div>
      </div>
      <div className="cols-4">
        <Kpi label={`Occupées à ${pass?.hour ?? ""}`} value={`${a.stats[i]?.occupied ?? 0} / ${a.stats[i]?.capacity ?? 0}`} sub={pct(a.stats[i]?.pct ?? 0)} />
        <Kpi label="Entrées / sorties" value={i > 0 ? `+${a.stats[i].arrivals} / −${a.stats[i].departures}` : "—"} sub="par rapport au passage précédent" />
        <Kpi label="Saisies smartphone géolocalisées" value={phoneObs.filter((o) => o.lat != null).length} sub={`sur ${obs.length} observations du passage`} />
        <Kpi label="Hors-case" value={off.length} sub={off.map((o) => INFRACTIONS.find((x) => x.id === o.infraction)?.label).join(", ") || "aucun"} />
      </div>
      <div className="cols-2" style={{ alignItems: "start" }}>
        <div>
          <div className="map-wrap" style={{ height: 560 }}>
            <MapView
              center={b.campaign.center}
              zoom={19}
              onReady={(m) => {
                mapRef.current = m;
                layer.current = L.layerGroup().addTo(m);
                const bb = boundsOf(b.spots);
                if (bb) m.fitBounds(bb, { padding: [30, 30], maxZoom: 20 });
                setReady(true);
              }}
            />
          </div>
          <div className="legend" style={{ marginTop: "0.4rem" }}>
            {(Object.keys(STATE_STYLE) as CellState[]).map((k) => (
              <span key={k} className="item">
                <span className="swatch" style={{ background: STATE_STYLE[k].fill, border: `1.5px solid ${STATE_STYLE[k].stroke}` }} /> {STATE_STYLE[k].icon} {STATE_STYLE[k].label}
              </span>
            ))}
            <span className="item">
              <span className="swatch" style={{ background: "#d02f2f", borderRadius: "50%" }} /> Hors-case géolocalisé (relié à sa section)
            </span>
            <span className="item">
              <span className="swatch" style={{ background: "#5d6360", borderRadius: "50%", width: 8, height: 8 }} /> Point GPS d'une saisie (couleur du circuit)
            </span>
          </div>
        </div>
        <div className="col" style={{ minWidth: 0 }}>
          <div className="row between">
            <h3 style={{ margin: 0 }}>Grille reconstruite depuis le CSV</h3>
            <label className="btn small">
              Importer un CSV…
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setCsvText(await f.text());
                  setCsvName(f.name);
                }}
              />
            </label>
          </div>
          <div className="tiny">
            Source : {csvName} — {parsed.records.length} lignes au format du sujet (<code>circuit;heure_passage;id_place_ou_section;…</code>)
            {csvText && (
              <button className="small ghost" onClick={() => (setCsvText(null), setCsvName("export généré depuis la base"))}>
                revenir à l'export courant
              </button>
            )}
          </div>
          {parsed.errors.length > 0 && <div className="notice crit">{parsed.errors.join(" · ")}</div>}
          <div className={`notice ${check.mismatches.length ? "warn" : ""}`}>
            {check.mismatches.length ? (
              <>
                ⚠ {check.mismatches.length} écart(s) avec la grille calculée : {check.mismatches.slice(0, 6).join(" ; ")}
              </>
            ) : (
              <>✓ Grille identique à la grille calculée en base : {check.cells} cellules et totaux d'occupation comparés, 0 écart.</>
            )}
          </div>
          <CsvGridTable grid={grid} />
        </div>
      </div>
    </div>
  );
}

function CsvGridTable({ grid }: { grid: CsvGrid }) {
  return (
    <div className="table-wrap" style={{ maxHeight: 470 }}>
      <table className="grid-table">
        <thead>
          <tr>
            <th style={{ left: 0, position: "sticky", zIndex: 3 }}>Place</th>
            {grid.columns.map((p) => (
              <th key={p.number}>{p.hour.replace(":00", " h")}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((r) => (
            <tr key={r.id}>
              <th>{r.id}</th>
              {r.cells.map((c, k) => (
                <td key={k} className={`${c.kind} ${c.changed ? "changed" : ""}`}>
                  {c.text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>Occupées</th>
            {grid.columns.map((p, k) => (
              <td key={p.number}>{grid.capacity[k] ? `${grid.occupied[k]} / ${grid.capacity[k]}` : ""}</td>
            ))}
          </tr>
          <tr>
            <th>Hors case</th>
            {grid.columns.map((p, k) => (
              <td key={p.number}>{grid.capacity[k] ? grid.offSpot[k] : ""}</td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Compare la grille issue du CSV à la grille calculée en base (occupation par place et par passage, totaux). */
function compareGrids(a: Analysis, g: CsvGrid) {
  const mismatches: string[] = [];
  let cells = 0;
  const col = new Map(g.columns.map((p, k) => [p.number, k] as const));
  const rowBy = new Map(g.rows.map((r) => [r.id, r] as const));
  a.stats.forEach((s, i) => {
    if (!s.surveyed) return;
    const k = col.get(s.pass.number);
    if (k == null) return;
    if (g.occupied[k] !== s.occupied) mismatches.push(`${s.pass.hour} : ${g.occupied[k]} occupées dans le CSV contre ${s.occupied}`);
    if (g.offSpot[k] !== s.offSpot) mismatches.push(`${s.pass.hour} : ${g.offSpot[k]} hors-case dans le CSV contre ${s.offSpot}`);
    for (const r of a.rows) {
      const c = r.cells[i];
      if (c.kind === "non_releve") continue;
      cells++;
      const gc = rowBy.get(r.spot.code)?.cells[k];
      const occDb = c.sessions.length;
      const occCsv = gc && gc.kind === "vehicule" ? Number(/^(\d+)\//.exec(gc.text)?.[1] ?? 1) : 0;
      if (!c.text.startsWith("↔") && occDb !== occCsv) mismatches.push(`${r.spot.code} à ${s.pass.hour}`);
    }
  });
  return { mismatches, cells };
}

/* ============================== Banc d'essai (US-76) ============================== */

interface PaperScore {
  loc: string[];
  match: string[];
  read: string[];
  compared: number;
}

/** Interprète une fiche papier par rapport aux saisies smartphone du même circuit et du même passage. */
function scorePaper(b: CampaignBundle, a: Analysis, paper: PaperSheet, circuit: Circuit): PaperScore {
  const res: PaperScore = { loc: [], match: [], read: [], compared: 0 };
  const i = a.passes.findIndex((p) => p.number === paper.pass_number);
  if (i < 0) return res;
  const rowBy = new Map(a.rows.map((r) => [r.spot.id, r] as const));
  const ids = circuit.spot_ids;
  const idAt = (sid: string) => rowBy.get(sid)?.cells[i].sessions.map((s) => fragmentKey(s.fragment ?? s.label)) ?? [];
  ids.forEach((sid, k) => {
    const row = rowBy.get(sid);
    if (!row) return;
    const cell = row.cells[i];
    if (cell.kind === "non_releve") return;
    const raw = (paper.cells[sid] ?? "").trim();
    res.compared++;
    const paperFree = !raw || /^(x|libre|l|0)$/i.test(raw);
    const paperSame = raw === "=";
    const phoneOcc = cell.sessions.length > 0;
    const prevIds = new Set(i > 0 ? row.cells[i - 1].sessions.map((s) => s.id) : []);
    const phoneSame = phoneOcc && cell.sessions.every((s) => prevIds.has(s.id));
    const code = row.spot.code;
    if (paperFree !== !phoneOcc) {
      res.loc.push(`${code} : ${paperFree ? "notée libre, occupée en réalité" : "notée occupée, libre en réalité"}`);
      return;
    }
    if (!phoneOcc) return;
    if (!paperSame) {
      const key = fragmentKey(raw);
      const mine = idAt(sid);
      const neighbours = [ids[k - 1], ids[k + 1]].filter(Boolean).flatMap((n) => idAt(n!));
      const matches = (list: string[]) => list.some((x) => x && key && (x.startsWith(key) || key.startsWith(x)));
      if (!matches(mine) && matches(neighbours)) {
        res.loc.push(`${code} : identifiant de la place voisine (décalage de ligne)`);
        return;
      }
      if (phoneSame) res.match.push(`${code} : même véhicule non reconnu (« ${raw} » au lieu de « = »)`);
      else if (!matches(mine)) res.read.push(`${code} : « ${raw} » mal lu`);
    } else if (!phoneSame) {
      res.match.push(`${code} : « = » alors que le véhicule a changé`);
    }
  });
  return res;
}

function Bench({ b }: { b: CampaignBundle }) {
  const a = useMemo(() => analyse(b), [b]);
  const now = useNow(1000);
  const circuits = b.circuits.filter((c) => !c.deleted);
  const papers = b.papers.filter((p) => !p.deleted);
  const [editing, setEditing] = useState<PaperSheet | null>(null);
  const runs = b.passruns.filter((r) => !r.deleted && r.started_at).sort((x, y) => x.pass_number - y.pass_number || x.circuit_id.localeCompare(y.circuit_id));
  const runSec = (r: (typeof runs)[number]) => (r.status === "en_cours" && r.started_at ? (now - Date.parse(r.started_at)) / 1000 : (r.duration_s ?? 0));
  const ref = papers[0];
  const refCircuit = ref ? circuits.find((c) => c.id === ref.circuit_id) : undefined;
  const phoneRef = ref ? runs.find((r) => r.circuit_id === ref.circuit_id && r.pass_number === ref.pass_number) : undefined;
  const live = [...runs].reverse().find((r) => r.status === "en_cours") ?? [...runs].reverse().find((r) => r.device_id !== "demo");
  const phone = live ?? phoneRef;
  const phoneSec = phone ? runSec(phone) : null;
  const score = ref && refCircuit ? scorePaper(b, a, ref, refCircuit) : null;
  const gpsGaps = useMemo(() => {
    const spot = new Map(b.spots.map((s) => [s.id, s] as const));
    const list = b.observations.filter((o) => !o.deleted && o.input === "telephone" && o.lat != null && o.spot_id);
    return { n: list.length, far: list.filter((o) => distance([o.lat!, o.lng!], spot.get(o.spot_id!)!.center) > 25).length };
  }, [b.observations, b.spots]);
  const gain = phoneSec != null && ref ? 1 - phoneSec / ref.field_seconds : null;
  const nSpots = refCircuit?.spot_ids.length ?? 0;

  return (
    <div className="col" style={{ gap: "1rem" }}>
      {!ref ? (
        <Empty>Aucune fiche papier témoin : saisissez-en une ci-dessous pour comparer.</Empty>
      ) : (
        <>
          <p className="muted">
            Référence papier : {refCircuit?.name}, passage {ref.pass_number} ({a.passes.find((p) => p.number === ref.pass_number)?.hour}), {nSpots} places. Smartphone :{" "}
            {phone ? `${circuits.find((c) => c.id === phone.circuit_id)?.name}, passage ${phone.pass_number}${phone.status === "en_cours" ? " (en cours, chronomètre réel)" : ""}` : "aucun passage chronométré"}.
          </p>
          <div className="cols-4">
            <BenchTile
              label="Temps de relevé terrain"
              phone={phoneSec != null ? fmtDuration(phoneSec) : "—"}
              paper={fmtDuration(ref.field_seconds)}
              verdict={gain != null ? `${gain >= 0 ? "−" : "+"}${Math.abs(Math.round(gain * 100))} % de temps terrain` : ""}
              live={phone?.status === "en_cours"}
            />
            <BenchTile label="Dépouillement et ressaisie" phone="0 s (automatique)" paper={fmtDuration(ref.entry_seconds)} verdict="aucune ressaisie Excel / SIG" />
            <BenchTile
              label="Erreurs de localisation (décalage de ligne)"
              phone={`0 / ${nSpots} · ${gpsGaps.far} point(s) GPS à plus de 25 m`}
              paper={`${score!.loc.length} / ${score!.compared} (${pct(score!.loc.length / Math.max(1, score!.compared))})`}
              verdict="place imposée par le guidage séquentiel"
            />
            <BenchTile
              label="Erreurs de rapprochement inter-passages"
              phone={`${a.match.ambiguities.length} cas soumis à la console`}
              paper={`${score!.match.length} / ${score!.compared}${score!.read.length ? ` + ${score!.read.length} mal lu(s)` : ""}`}
              verdict="« = » en un geste + règles automatiques"
            />
          </div>
          {(score!.loc.length > 0 || score!.match.length > 0 || score!.read.length > 0) && (
            <div className="card flat">
              <h3>Erreurs relevées sur la fiche papier</h3>
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {[...score!.loc, ...score!.match, ...score!.read].map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <div className="card">
        <h3>Passages chronométrés sur smartphone</h3>
        {runs.length ? (
          <table className="grid-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Circuit</th>
                <th>Passage</th>
                <th>Début</th>
                <th>Durée</th>
                <th>Places / min</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => {
                const c = circuits.find((x) => x.id === r.circuit_id);
                const sec = runSec(r);
                return (
                  <tr key={r.id}>
                    <th>{c?.name}</th>
                    <td>{r.pass_hour}</td>
                    <td>{fmtTime(r.started_at)}</td>
                    <td>
                      {fmtDuration(sec)}
                      {r.status === "en_cours" ? " ⏱" : ""}
                    </td>
                    <td>{sec > 0 ? (((c?.spot_ids.length ?? 0) / sec) * 60).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) : "—"}</td>
                    <td>{r.device_id === "demo" ? "pré-remplissage" : "smartphone"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty>Aucun passage démarré.</Empty>
        )}
      </div>

      <div className="card">
        <div className="row between">
          <h3 style={{ margin: 0 }}>Fiches papier témoins</h3>
          <button
            onClick={() =>
              setEditing({
                id: `${b.campaign.id}:paper:${uid().slice(0, 6)}`,
                campaign_id: b.campaign.id,
                updated_at: "",
                circuit_id: circuits[0]?.id ?? "",
                pass_number: b.campaign.passes[0]?.number ?? 1,
                field_seconds: 0,
                entry_seconds: 0,
                cells: {},
                surveyor: "Relevé papier",
              })
            }
          >
            + Saisir une fiche papier
          </button>
        </div>
        {papers.map((p) => (
          <div key={p.id} className="row between" style={{ padding: "0.35rem 0", borderBottom: "1px dashed var(--line)" }}>
            <span>
              {circuits.find((c) => c.id === p.circuit_id)?.name} · passage {p.pass_number} · terrain {fmtDuration(p.field_seconds)} · ressaisie {fmtDuration(p.entry_seconds)}
            </span>
            <button className="small" onClick={() => setEditing(p)}>
              Modifier
            </button>
          </div>
        ))}
      </div>
      {editing && <PaperEditor b={b} sheet={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function BenchTile({ label, phone, paper, verdict, live }: { label: string; phone: string; paper: string; verdict: string; live?: boolean }) {
  return (
    <div className="card kpi">
      <div className="label">{label}</div>
      <div className="row between" style={{ marginTop: "0.35rem", alignItems: "baseline" }}>
        <span className="tiny">📱 Smartphone{live ? " (direct)" : ""}</span>
        <strong className="num" style={{ fontSize: "1.15rem" }}>
          {phone}
        </strong>
      </div>
      <div className="row between" style={{ alignItems: "baseline" }}>
        <span className="tiny">📝 Papier</span>
        <strong className="num" style={{ fontSize: "1.15rem", color: "var(--ink-2)" }}>
          {paper}
        </strong>
      </div>
      {verdict && <div className="sub" style={{ marginTop: "0.3rem" }}>{verdict}</div>}
    </div>
  );
}

function PaperEditor({ b, sheet, onClose }: { b: CampaignBundle; sheet: PaperSheet; onClose: () => void }) {
  const [s, setS] = useState<PaperSheet>(sheet);
  const [timer, setTimer] = useState<{ field: "field_seconds" | "entry_seconds"; t0: number } | null>(null);
  const now = useNow(500);
  const circuit = b.circuits.find((c) => c.id === s.circuit_id);
  const spots: Spot[] = (circuit?.spot_ids ?? []).map((id) => b.spots.find((x) => x.id === id)).filter((x): x is Spot => !!x);
  const toast = useToast();
  const val = (f: "field_seconds" | "entry_seconds") => (timer?.field === f ? s[f] + (now - timer.t0) / 1000 : s[f]);
  const toggle = (f: "field_seconds" | "entry_seconds") => {
    if (timer?.field === f) {
      setS({ ...s, [f]: Math.round(s[f] + (Date.now() - timer.t0) / 1000) });
      setTimer(null);
    } else setTimer({ field: f, t0: Date.now() });
  };
  const save = async () => {
    try {
      await put("papers", s);
      onClose();
    } catch (e: any) {
      toast.show(e.message);
    }
  };
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label="Fiche papier" onClick={(e) => e.stopPropagation()}>
        <h2>Fiche papier témoin</h2>
        <div className="form-grid">
          <label className="field">
            Circuit
            <select value={s.circuit_id} onChange={(e) => setS({ ...s, circuit_id: e.target.value })}>
              {b.circuits.filter((c) => !c.deleted).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Passage
            <select value={s.pass_number} onChange={(e) => setS({ ...s, pass_number: Number(e.target.value) })}>
              {b.campaign.passes.map((p) => (
                <option key={p.number} value={p.number}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {(["field_seconds", "entry_seconds"] as const).map((f) => (
            <label key={f} className="field">
              {f === "field_seconds" ? "Temps de relevé terrain (s)" : "Temps de ressaisie (s)"}
              <div className="row" style={{ flexWrap: "nowrap" }}>
                <input type="number" min={0} value={Math.round(val(f))} onChange={(e) => setS({ ...s, [f]: Number(e.target.value) || 0 })} style={{ width: "6rem" }} />
                <button className="small" onClick={() => toggle(f)}>
                  {timer?.field === f ? "⏹ Arrêter" : "⏱ Chrono"}
                </button>
              </div>
              <span className="tiny">{fmtDuration(val(f))}</span>
            </label>
          ))}
        </div>
        <p className="tiny">Recopier la fiche : « X » ou vide = libre, « = » = même véhicule, sinon l'identifiant noté (ex. « CD-28 »).</p>
        <div className="table-wrap" style={{ maxHeight: 320 }}>
          <table className="grid-table" style={{ width: "100%" }}>
            <tbody>
              {spots.map((sp) => (
                <tr key={sp.id}>
                  <th>{sp.code}</th>
                  <td style={{ textAlign: "left" }}>
                    <input value={s.cells[sp.id] ?? ""} onChange={(e) => setS({ ...s, cells: { ...s.cells, [sp.id]: e.target.value } })} style={{ width: "100%" }} aria-label={`Valeur papier ${sp.code}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row" style={{ marginTop: "0.8rem", justifyContent: "flex-end" }}>
          <button onClick={onClose}>Annuler</button>
          <button className="primary" onClick={save}>
            Enregistrer la fiche
          </button>
        </div>
        {toast.node}
      </div>
    </div>
  );
}

