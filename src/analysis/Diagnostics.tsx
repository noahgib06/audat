import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MapView } from "../components/MapView";
import { boundsOf, spotShape, toLatLngs } from "../components/spotLayers";
import { Empty, fr, Kpi, Tabs, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { useBundle, useCampaigns } from "../db/store";
import { analyse, durationClassOf, passMinute, PROFILE_LABELS, profileOf, spotCapacity, type Analysis, type Profile } from "../lib/analysis";
import { bufferPolygon, pointInPolygon } from "../lib/geo";
import { tronconIndicators, type TronconIndicator } from "../lib/indicators";
import type { Session } from "../lib/matching";
import { fragmentKey, isIllegibleToken } from "../lib/plate";
import { STANDARD_ROTATION, ventouseRanking } from "../lib/recommend";
import { loadScenario } from "../pages/Home";
import { VentouseTable } from "../pages/Report";
import type { CampaignBundle, Polygon, Spot } from "../types";
import { CLASS_VAR, niceMax, Tooltip, useWidth } from "./charts";

type Tab = "profils" | "ventouses" | "comparateur" | "simulateur" | "avant_apres";
const TAB_IDS: Tab[] = ["profils", "ventouses", "comparateur", "simulateur", "avant_apres"];

const pct = (v: number | null | undefined, d = 0) => (v == null ? "—" : `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: d })} %`);
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")} h ${String(Math.round(m % 60)).padStart(2, "0")}`;
const hh = (h?: string | null) => (h ? h.replace(":00", " h").replace(":", " h ") : "—");
const sessionsOf = (a: Analysis, spotId: string) => a.match.sessions.filter((s) => s.spot_id === spotId && s.kind !== "hors_case").sort((x, y) => x.first - y.first);
const classOf = (a: Analysis, s: Session) => a.sessionClass.get(s.id) ?? durationClassOf(s.durationMin);

/** Aide à la décision (EPIC 8) : profils d'usagers, ventouses, occupation ≠ rotation, simulateur, avant / après. */
export default function Diagnostics() {
  const b = useCampaign();
  const a = useMemo(() => analyse(b, { display: "identifiant" }), [b]);
  const ind = useMemo(() => tronconIndicators(b, a), [b, a]);
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (TAB_IDS.includes(params.get("onglet") as Tab) ? (params.get("onglet") as Tab) : "profils"));
  return (
    <div className="page">
      <h1>Diagnostics</h1>
      <Tabs
        tabs={[
          { id: "profils", label: "Profils d'usagers" },
          { id: "ventouses", label: "Voitures-ventouses" },
          { id: "comparateur", label: "Occupation ≠ rotation" },
          { id: "simulateur", label: "Simulateur de régulation" },
          { id: "avant_apres", label: "Avant / après" },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div style={{ marginTop: "1rem" }}>
        {tab === "profils" && <Profiles b={b} a={a} />}
        {tab === "ventouses" && <Ventouses b={b} ind={ind} />}
        {tab === "comparateur" && <Comparator b={b} a={a} ind={ind} />}
        {tab === "simulateur" && <Simulator b={b} ind={ind} />}
        {tab === "avant_apres" && <BeforeAfter b={b} />}
      </div>
    </div>
  );
}

/* =================== US-49 — profils et véhicules récurrents =================== */

interface Recurring {
  key: string;
  label: string;
  zone: string;
  out: { spot: string; from: string; to: string };
  back: { spot: string; from: string; to: string };
  kind: "soir" | "midi";
}

export function recurringVehicles(b: CampaignBundle, a: Analysis): Recurring[] {
  const spotById = new Map(b.spots.map((s) => [s.id, s] as const));
  const zoneOf = (s?: Spot) => (s ? (b.sectors.find((x) => x.id === s.sector_id)?.name ?? b.troncons.find((t) => t.id === s.troncon_id)?.street ?? "Secteur") : "Secteur");
  const groups = new Map<string, Session[]>();
  for (const s of a.match.sessions) {
    if (s.kind === "hors_case" || !s.fragment || isIllegibleToken(s.fragment)) continue;
    const k = `${zoneOf(spotById.get(s.spot_id ?? ""))}|${fragmentKey(s.fragment)}`;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const at = (n: number) => passMinute(a.passes, n);
  const out: Recurring[] = [];
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    list.sort((x, y) => x.first - y.first);
    const morning = list.find((s) => at(s.first) <= 8 * 60 + 59 && at(s.last) < 12 * 60);
    if (!morning) continue;
    const later = list.find((s) => s !== morning && s.first > morning.last && at(s.first) >= 12 * 60);
    if (!later) continue;
    const kind = at(later.first) >= 17 * 60 ? "soir" : "midi";
    const end = (s: Session) => a.passes.find((p) => p.number === s.last)?.hour ?? "";
    const start = (s: Session) => a.passes.find((p) => p.number === s.first)?.hour ?? "";
    out.push({
      key: k,
      label: morning.label,
      zone: k.split("|")[0],
      out: { spot: spotById.get(morning.spot_id ?? "")?.code ?? "?", from: start(morning), to: end(morning) },
      back: { spot: spotById.get(later.spot_id ?? "")?.code ?? "?", from: start(later), to: end(later) },
      kind,
    });
  }
  return out;
}

function Profiles({ b, a }: { b: CampaignBundle; a: Analysis }) {
  const counts = new Map<Profile, number>();
  for (const s of a.match.sessions) {
    if (s.kind === "hors_case") continue;
    const cls = a.sessionClass.get(s.id);
    if (!cls) continue;
    counts.set(profileOf(cls), (counts.get(profileOf(cls)) ?? 0) + 1);
  }
  const total = [...counts.values()].reduce((m, v) => m + v, 0);
  const max = Math.max(1, ...counts.values());
  const rec = useMemo(() => recurringVehicles(b, a), [b, a]);
  const order: Profile[] = ["resident_ventouse", "resident_pendulaire", "actif_pendulaire", "visiteur"];
  return (
    <div className="cols-2" style={{ alignItems: "start" }}>
      <div className="card">
        <h2>Profils comportementaux</h2>
        <p className="tiny muted">Chaque stationnement reconstitué est rattaché à un profil d'après sa classe de durée et sa présence au premier et au dernier passage.</p>
        {total ? (
          <div className="col" style={{ gap: "0.55rem" }} role="table" aria-label="Stationnements par profil">
            {order.map((p) => {
              const n = counts.get(p) ?? 0;
              return (
                <div key={p} role="row" title={`${PROFILE_LABELS[p]} : ${n} stationnements (${pct(n / total)})`}>
                  <div className="row between tiny" role="cell">
                    <span>{PROFILE_LABELS[p]}</span>
                    <strong className="num">
                      {n} · {pct(n / total)}
                    </strong>
                  </div>
                  <div style={{ height: 10, background: "var(--surface-2)", borderRadius: 4 }}>
                    <div style={{ width: `${(n / max) * 100}%`, height: "100%", background: "var(--brand-2)", borderRadius: 4 }} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty>Aucun stationnement reconstitué.</Empty>
        )}
        <div className="cols-2" style={{ marginTop: "1rem" }}>
          <Kpi label="Résidents immobiles en journée" value={counts.get("resident_ventouse") ?? 0} sub="présents du premier au dernier passage" />
          <Kpi label="Pendulaires domicile-travail" value={counts.get("resident_pendulaire") ?? 0} sub="partis le matin ou rentrés le soir" />
        </div>
      </div>
      <div className="card">
        <h2>Véhicules récurrents dans le secteur</h2>
        <p className="tiny muted">
          Même fragment de plaque vu tôt le matin (06 h–08 h), parti avant midi, puis revu dans le même secteur entre midi et deux ou le soir, sur la même place ou une autre.
        </p>
        {b.campaign.id_mode === "RGPD_VISUAL_ONLY" ? (
          <div className="notice">Mode visuel strict : sans fragment de plaque, un véhicule ne peut pas être suivi d'une place à l'autre. La segmentation par profil reste disponible.</div>
        ) : rec.length ? (
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Véhicule</th>
                  <th>Secteur</th>
                  <th>Matin</th>
                  <th>Retour</th>
                  <th>Profil</th>
                </tr>
              </thead>
              <tbody>
                {rec.map((r) => (
                  <tr key={r.key}>
                    <td>
                      <code>{r.label}</code>
                    </td>
                    <td className="tiny">{r.zone}</td>
                    <td className="tiny">
                      {r.out.spot} · {hh(r.out.from)}–{hh(r.out.to)}
                    </td>
                    <td className="tiny">
                      {r.back.spot} · dès {hh(r.back.from)}
                    </td>
                    <td className="tiny">{r.kind === "soir" ? "Résident pendulaire" : "Retour à midi"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Aucun aller-retour repéré sur les passages relevés.</Empty>
        )}
      </div>
    </div>
  );
}

/* =================== US-57 — voitures-ventouses =================== */

function Ventouses({ b, ind }: { b: CampaignBundle; ind: TronconIndicator[] }) {
  const toast = useToast();
  const rank = useMemo(() => ventouseRanking(b, ind), [b, ind]);
  const over = rank.filter((r) => r.share > 0.3);
  const top = rank.slice(0, 5);
  const immobilised = over.reduce((m, r) => m + r.immobilised, 0);
  const lost = over.reduce((m, r) => m + r.lostClients, 0);
  const pitch = over.length
    ? `${over.length} tronçon${over.length > 1 ? "s" : ""} ont plus de 30 % de leurs places immobilisées toute la journée (${immobilised} places). ` +
      over
        .slice(0, 5)
        .map((r) => `${r.ind.rue} (${r.ind.troncon}) : ${pct(r.share)} des places, soit ${r.lostClients} clients potentiels par jour`)
        .join(" ; ") +
      `. Avec une rotation de ${STANDARD_ROTATION} véhicules par place et par jour, ces places accueilleraient ${lost} clients de plus chaque jour.`
    : "Aucun tronçon ne dépasse 30 % de places immobilisées par des voitures-ventouses.";
  return (
    <div className="col" style={{ gap: "1rem" }}>
      <div className="cols-3">
        <Kpi label="Tronçons au-delà de 30 %" value={over.length} sub={`dont ${over.filter((r) => r.commercial).length} commerçants (densité D ou E)`} />
        <Kpi label="Places immobilisées" value={immobilised} sub="ventouses et plus de 8 h" />
        <Kpi label="Clients potentiels par jour" value={`+${lost}`} sub={`à ${STANDARD_ROTATION} véhicules par place`} />
      </div>
      <div className="card">
        <h2>Top 5 des tronçons les plus pénalisés</h2>
        <VentouseTable rank={top} />
      </div>
      <div className="card">
        <div className="row between">
          <h2 style={{ margin: 0 }}>Chiffres clés pour les associations de commerçants</h2>
          <button className="small" onClick={() => void navigator.clipboard?.writeText(pitch).then(() => toast.show("Texte copié"))}>
            Copier
          </button>
        </div>
        <p style={{ marginTop: "0.6rem" }}>{pitch}</p>
      </div>
      {toast.node}
    </div>
  );
}

/* =================== US-58 — même occupation, rotation opposée =================== */

function autoPair(ind: TronconIndicator[], hour: string | null): [string, string] | null {
  const rows = ind.filter((r) => r.troncon_id && r.capacite >= 3 && r.rotation != null);
  let best: [string, string] | null = null;
  let score = -Infinity;
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const x = rows[i];
      const y = rows[j];
      const ox = (hour ? x.occupation[hour] : x.taux_moyen) ?? 0;
      const oy = (hour ? y.occupation[hour] : y.taux_moyen) ?? 0;
      const s = Math.abs(x.rotation! - y.rotation!) - 8 * Math.max(0, Math.abs(ox - oy) - 0.1);
      if (s > score) {
        score = s;
        best = x.rotation! <= y.rotation! ? [x.troncon_id!, y.troncon_id!] : [y.troncon_id!, x.troncon_id!];
      }
    }
  return best;
}

function Comparator({ b, a, ind }: { b: CampaignBundle; a: Analysis; ind: TronconIndicator[] }) {
  const day = a.stats.filter((s) => s.surveyed && !s.pass.night);
  const peak = day.length ? day.reduce((m, s) => (s.pct > m.pct ? s : m), day[0]) : null;
  const [hour, setHour] = useState<string | null>(peak?.pass.hour ?? null);
  const pair = useMemo(() => autoPair(ind, hour), [ind, hour]);
  const [ids, setIds] = useState<[string, string] | null>(null);
  const cur = ids ?? pair;
  const troncons = ind.filter((r) => r.troncon_id);
  if (troncons.length < 2 || !cur) return <Empty>Il faut au moins deux tronçons relevés pour comparer.</Empty>;
  return (
    <div className="col" style={{ gap: "0.8rem" }}>
      <div className="row">
        <label className="row tiny">
          Heure de référence
          <select value={hour ?? ""} onChange={(e) => setHour(e.target.value || null)}>
            {day.map((s) => (
              <option key={s.pass.number} value={s.pass.hour}>
                {hh(s.pass.hour)}
              </option>
            ))}
          </select>
        </label>
        <button className="small" onClick={() => setIds(null)}>
          Paire la plus parlante
        </button>
        <span className="tiny muted">Occupation proche, rotation la plus différente.</span>
      </div>
      <div className="cols-2" style={{ alignItems: "start" }}>
        {[0, 1].map((k) => {
          const r = troncons.find((x) => x.troncon_id === cur[k]) ?? troncons[k];
          const spots = a.spots.filter((s) => s.troncon_id === r.troncon_id).sort((x, y) => (x.sort_key ?? 0) - (y.sort_key ?? 0) || x.code.localeCompare(y.code, "fr", { numeric: true }));
          return (
            <div key={k} className="card">
              <select
                value={r.troncon_id ?? ""}
                onChange={(e) => setIds(k === 0 ? [e.target.value, cur[1]] : [cur[0], e.target.value])}
                aria-label={k === 0 ? "Tronçon de gauche" : "Tronçon de droite"}
                style={{ fontWeight: 700, maxWidth: "100%" }}
              >
                {troncons.map((t) => (
                  <option key={t.troncon_id} value={t.troncon_id!}>
                    {t.troncon} — {t.rue}
                  </option>
                ))}
              </select>
              <div className="cols-3" style={{ margin: "0.6rem 0" }}>
                <Kpi label={`Occupation à ${hh(hour)}`} value={pct(hour ? r.occupation[hour] : r.taux_moyen)} />
                <Kpi label="Rotation" value={r.rotation != null ? fr(r.rotation, 1) : "—"} sub="véhicules par place" />
                <Kpi label="Durée moyenne" value={r.duree_moyenne_min != null ? hhmm(r.duree_moyenne_min) : "—"} sub={`${r.ventouses} ventouse${r.ventouses > 1 ? "s" : ""}`} />
              </div>
              <Timeline a={a} spots={spots} hour={hour} />
            </div>
          );
        })}
      </div>
      <p className="tiny muted">
        Chaque ligne est une place ; chaque bande, un véhicule, de son premier à son dernier passage, colorée selon sa classe de durée. Deux rues aussi pleines l'une que l'autre :
        l'une immobilisée par quelques véhicules, l'autre servant des dizaines de clients.
      </p>
    </div>
  );
}

function Timeline({ a, spots, hour }: { a: Analysis; spots: Spot[]; hour: string | null }) {
  const { ref, w } = useWidth<HTMLDivElement>(480);
  const [hover, setHover] = useState<{ x: number; y: number; s: Session; spot: Spot } | null>(null);
  const day = a.passes.filter((p) => !p.night);
  if (!day.length) return null;
  const t0 = passMinute(a.passes, day[0].number);
  const t1 = passMinute(a.passes, day[day.length - 1].number) + a.stepMin;
  const M = { l: 46, r: 46, t: 18, b: 4 };
  const iw = Math.max(50, w - M.l - M.r);
  const x = (m: number) => M.l + ((Math.max(t0, Math.min(t1, m)) - t0) / (t1 - t0)) * iw;
  const rowH = 14;
  const rows = spots.map((spot) => {
    const ss = sessionsOf(a, spot.id);
    const lanes: number[] = [];
    const placed = ss.map((s) => {
      const st = passMinute(a.passes, s.first);
      const en = passMinute(a.passes, s.last) + a.stepMin;
      let lane = lanes.findIndex((end) => end <= st);
      if (lane < 0) {
        lane = lanes.length;
        lanes.push(en);
      } else lanes[lane] = en;
      return { s, st, en, lane };
    });
    return { spot, placed, lanes: Math.max(1, lanes.length), n: ss.length };
  });
  let yAcc = M.t;
  const layout = rows.map((r) => {
    const y = yAcc;
    yAcc += r.lanes * rowH + 4;
    return { ...r, y };
  });
  const h = yAcc + M.b;
  const ticks: number[] = [];
  for (let m = Math.ceil(t0 / 120) * 120; m <= t1; m += 120) ticks.push(m);
  const refM = hour ? passMinute(a.passes, a.passes.find((p) => p.hour === hour)?.number ?? 0) : null;
  return (
    <div ref={ref} style={{ position: "relative" }} onMouseLeave={() => setHover(null)}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Frise des stationnements de ${spots.length} places`}>
        {ticks.map((m) => (
          <g key={m}>
            <line x1={x(m)} x2={x(m)} y1={M.t - 4} y2={h - M.b} stroke="var(--grid)" />
            <text x={x(m)} y={10} textAnchor="middle" fontSize={10} fill="var(--ink-2)">
              {String(m / 60).padStart(2, "0")} h
            </text>
          </g>
        ))}
        {refM != null && <line x1={x(refM + a.stepMin / 2)} x2={x(refM + a.stepMin / 2)} y1={M.t - 4} y2={h - M.b} stroke="var(--ink-2)" strokeDasharray="3 3" />}
        {layout.map((r) => (
          <g key={r.spot.id}>
            <text x={M.l - 6} y={r.y + rowH - 3} textAnchor="end" fontSize={10} fill="var(--ink-2)">
              {r.spot.code}
            </text>
            <rect x={M.l} y={r.y} width={iw} height={r.lanes * rowH} fill="var(--surface-2)" rx={2} />
            {r.placed.map(({ s, st, en, lane }) => (
              <rect
                key={s.id}
                x={x(st) + 1}
                y={r.y + lane * rowH + 1}
                width={Math.max(2, x(en) - x(st) - 2)}
                height={rowH - 2}
                rx={3}
                fill={CLASS_VAR[classOf(a, s)]}
                stroke={hover?.s.id === s.id ? "var(--ink)" : "none"}
                onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setHover({ x: e.clientX - box.left, y: e.clientY - box.top, s, spot: r.spot });
                }}
              />
            ))}
            <text x={w - M.r + 6} y={r.y + rowH - 3} fontSize={10} fill="var(--ink)">
              {r.n} véh.
            </text>
          </g>
        ))}
      </svg>
      {hover && (
        <Tooltip x={hover.x} y={hover.y} containerW={w}>
          <strong>
            {hover.spot.code} — {hover.s.label}
          </strong>
          <div className="r">
            <span>
              {hh(a.passes.find((p) => p.number === hover.s.first)?.hour)} → {hh(a.passes.find((p) => p.number === hover.s.last)?.hour)}
            </span>
            <span>{hhmm(hover.s.durationMin)}</span>
          </div>
          <div className="r">
            <span>
              <span className="k" style={{ background: CLASS_VAR[classOf(a, hover.s)] }} /> {labelOfClass(classOf(a, hover.s))}
            </span>
          </div>
        </Tooltip>
      )}
    </div>
  );
}

const CLASS_LABEL: Record<string, string> = {
  ventouse: "Ventouse",
  sortie: "Sortie (résident qui part)",
  entree: "Entrée (résident qui rentre)",
  tres_longue: "Très longue (> 8 h)",
  longue: "Longue (4–8 h)",
  moyenne: "Moyenne (2–4 h)",
  courte: "Courte (1–2 h)",
  tres_courte: "Très courte (≤ 1 h)",
};
const labelOfClass = (c: string) => CLASS_LABEL[c] ?? c;

/* =================== US-59 — simulateur =================== */

const MEASURES = [
  { id: "zone_bleue", label: "Zone bleue 1 h 30", target: 4.5 },
  { id: "payant", label: "Payant rotatif", target: 5.5 },
  { id: "libre", label: "Rotation cible libre", target: 5 },
];

function Simulator({ b, ind }: { b: CampaignBundle; ind: TronconIndicator[] }) {
  const rows = ind.filter((r) => r.troncon_id && r.capacite > 0);
  const def = [...rows].sort((x, y) => (y.taux_max ?? 0) - (x.taux_max ?? 0) || (x.rotation ?? 9) - (y.rotation ?? 9))[0];
  const [tid, setTid] = useState<string | null>(def?.troncon_id ?? null);
  const r = rows.find((x) => x.troncon_id === tid) ?? def;
  const [cap, setCap] = useState(0);
  const [rot, setRot] = useState(0);
  const [vent, setVent] = useState(0);
  const [measure, setMeasure] = useState("zone_bleue");
  const [target, setTarget] = useState(4.5);
  const [report, setReport] = useState(0.6);
  useEffect(() => {
    if (!r) return;
    setCap(r.capacite);
    setRot(r.rotation ?? 1);
    setVent(Math.min(r.capacite, r.ventouses + r.tres_longues));
  }, [r?.troncon_id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return <Empty>Aucun tronçon relevé.</Empty>;
  const before = Math.round(cap * rot);
  const remaining = Math.round(vent * (1 - report));
  const after = Math.round(remaining + Math.max(0, cap - remaining) * target);
  const gain = after - before;
  return (
    <div className="cols-2" style={{ alignItems: "start" }}>
      <div className="card col" style={{ gap: "0.6rem" }}>
        <h2>Paramètres</h2>
        <label className="field">
          Tronçon
          <select value={r.troncon_id ?? ""} onChange={(e) => setTid(e.target.value)}>
            {rows.map((x) => (
              <option key={x.troncon_id} value={x.troncon_id!}>
                {x.troncon} — {x.rue} (pointe {pct(x.taux_max)}, rotation {x.rotation != null ? fr(x.rotation, 1) : "—"})
              </option>
            ))}
          </select>
        </label>
        <div className="seg">
          {MEASURES.map((m) => (
            <button
              key={m.id}
              className={measure === m.id ? "active" : ""}
              onClick={() => {
                setMeasure(m.id);
                setTarget(m.target);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
        <Slider label="Capacité du tronçon" value={cap} min={1} max={Math.max(60, cap)} step={1} onChange={setCap} fmt={(v) => `${v} places`} />
        <Slider label="Rotation observée" value={rot} min={0.5} max={8} step={0.1} onChange={setRot} fmt={(v) => `${fr(v, 1)} véh./place/jour`} />
        <Slider label="Rotation cible après régulation (CERTU : 4,5 à 5,5)" value={target} min={1} max={8} step={0.1} onChange={(v) => (setTarget(v), setMeasure("libre"))} fmt={(v) => `${fr(v, 1)} véh./place/jour`} />
        <Slider label="Places immobilisées (ventouses, > 8 h)" value={vent} min={0} max={cap} step={1} onChange={setVent} fmt={(v) => `${v} places`} />
        <Slider label="Part des ventouses reportées vers un parc à 300–400 m" value={report} min={0} max={1} step={0.05} onChange={setReport} fmt={(v) => pct(v)} />
      </div>
      <div className="card">
        <h2>Bilan quotidien</h2>
        <div className="row" style={{ gap: "1rem", alignItems: "stretch", flexWrap: "wrap" }}>
          <div className="card kpi" style={{ flex: 1 }}>
            <div className="label">Avant</div>
            <div className="value">{before}</div>
            <div className="sub">véhicules par jour</div>
          </div>
          <div style={{ alignSelf: "center", fontSize: "1.6rem" }} aria-hidden>
            →
          </div>
          <div className="card kpi" style={{ flex: 1 }}>
            <div className="label">Après</div>
            <div className="value">{after}</div>
            <div className="sub">véhicules par jour</div>
          </div>
        </div>
        <p style={{ fontSize: "1.15rem", marginTop: "0.8rem" }}>
          {gain >= 0 ? (
            <>
              Soit <strong>+{gain} clients potentiels</strong> par jour sur le même espace public ({cap} places × 20 m² = {(cap * 20).toLocaleString("fr-FR")} m²).
            </>
          ) : (
            <>La rotation cible est inférieure à la rotation observée : la mesure réduirait l'accueil de {-gain} véhicules par jour.</>
          )}
        </p>
        <ul className="tiny">
          <li>
            Avant : {cap} places × {fr(rot, 1)} véhicules par place = {before} véhicules.
          </li>
          <li>
            Après : {remaining} ventouse{remaining > 1 ? "s" : ""} restante{remaining > 1 ? "s" : ""} + {Math.max(0, cap - remaining)} places × {fr(target, 1)} = {after} véhicules ;{" "}
            {vent - remaining} véhicule{vent - remaining > 1 ? "s" : ""} reporté{vent - remaining > 1 ? "s" : ""} vers un parc relais.
          </li>
          <li>Hypothèses à confirmer par un contrôle effectif : sans respect de la règle, la rotation cible n'est pas atteinte.</li>
        </ul>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: (v: number) => string }) {
  return (
    <label className="field">
      <span className="row between">
        <span>{label}</span>
        <strong className="num">{fmt(value)}</strong>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/* =================== US-60 — avant / après =================== */

type Zone = "centre" | "couronne";

interface ZoneMetrics {
  cap: number;
  occ: number | null;
  rotation: number | null;
  hcShare: number | null;
  series: Map<string, number>;
}

function zoneMetrics(a: Analysis, zoneOf: (s: Spot) => Zone | null, zone: Zone): ZoneMetrics {
  const spots = a.spots.filter((s) => zoneOf(s) === zone);
  const ids = new Set(spots.map((s) => s.id));
  const cap = spots.reduce((m, s) => m + spotCapacity(s), 0);
  const day = a.stats.filter((s) => s.surveyed && !s.pass.night);
  const occ = new Map<number, number>();
  const hc = new Map<number, number>();
  let vehicles = 0;
  for (const s of a.match.sessions) {
    if (!s.spot_id || !ids.has(s.spot_id)) continue;
    if (s.kind === "hors_case") {
      for (const p of s.passes) hc.set(p, (hc.get(p) ?? 0) + 1);
      continue;
    }
    vehicles++;
    for (const p of s.passes) occ.set(p, (occ.get(p) ?? 0) + 1);
  }
  const series = new Map<string, number>();
  for (const st of day) if (cap) series.set(st.pass.hour, (occ.get(st.pass.number) ?? 0) / cap);
  const rates = [...series.values()];
  const parked = day.reduce((m, st) => m + (occ.get(st.pass.number) ?? 0), 0);
  const off = day.reduce((m, st) => m + (hc.get(st.pass.number) ?? 0), 0);
  return {
    cap,
    occ: rates.length ? rates.reduce((m, v) => m + v, 0) / rates.length : null,
    rotation: cap ? vehicles / cap : null,
    hcShare: parked + off ? off / (parked + off) : null,
    series,
  };
}

function BeforeAfter({ b }: { b: CampaignBundle }) {
  const nav = useNavigate();
  const all = useCampaigns() ?? [];
  const c = b.campaign;
  const candidates = all.filter((x) => x.id !== c.id && !x.deleted && (x.parent_study_id === c.study_id || c.parent_study_id === x.study_id || (!!x.insee && x.insee === c.insee)));
  const preferred = candidates.find((x) => x.parent_study_id === c.study_id || c.parent_study_id === x.study_id) ?? candidates[0];
  const [otherId, setOtherId] = useState<string | null>(null);
  const oid = otherId ?? preferred?.id;
  const other = useBundle(oid);
  const [busy, setBusy] = useState(false);

  const pairs = useMemo(() => {
    if (!other) return null;
    const otherIsT0 = c.parent_study_id === other.campaign.study_id || (other.campaign.parent_study_id !== c.study_id && other.campaign.date_start <= c.date_start && other.campaign.created_at <= c.created_at);
    const t0 = otherIsT0 ? other : b;
    const t1 = otherIsT0 ? b : other;
    const core: Polygon | null = t1.campaign.perimeter ?? t0.campaign.perimeter ?? null;
    if (!core) return { t0, t1, core: null, ring: null, rows: null };
    const ring = bufferPolygon(core, t1.campaign.buffer_m ?? t0.campaign.buffer_m ?? 250);
    const zoneOf = (s: Spot): Zone | null => (pointInPolygon(s.center, core) ? "centre" : pointInPolygon(s.center, ring) ? "couronne" : null);
    const a0 = analyse(t0);
    const a1 = analyse(t1);
    const rows = (["centre", "couronne"] as Zone[]).map((z) => ({ zone: z, m0: zoneMetrics(a0, zoneOf, z), m1: zoneMetrics(a1, zoneOf, z) }));
    return { t0, t1, core, ring, rows, zoneOf };
  }, [b, other, c]);

  const loadDemo = async () => {
    setBusy(true);
    const r = await loadScenario("avant_apres");
    setBusy(false);
    nav(`/c/${r.id}/diagnostic`);
  };

  if (!candidates.length || !oid)
    return (
      <div className="card">
        <h2>Évaluation avant / après</h2>
        <p className="muted">
          Aucune autre campagne sur ce périmètre. Dupliquez celle-ci pour un relevé T1 (Campagne → Évaluation avant / après), réalisez l'enquête après l'aménagement, puis
          revenez ici.
        </p>
        <button onClick={() => void loadDemo()} disabled={busy}>
          {busy ? "Chargement…" : "Charger la démo avant / après (données simulées)"}
        </button>
      </div>
    );
  return (
    <div className="col" style={{ gap: "1rem" }}>
      <div className="row">
        <label className="row tiny">
          Comparer avec
          <select value={oid} onChange={(e) => setOtherId(e.target.value)}>
            {candidates.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.study_id})
              </option>
            ))}
          </select>
        </label>
        {pairs && (
          <span className="tiny">
            T0 : <strong>{pairs.t0.campaign.study_id}</strong> → T1 : <strong>{pairs.t1.campaign.study_id}</strong>
          </span>
        )}
      </div>
      {!other ? (
        <div className="muted">Chargement…</div>
      ) : !pairs?.rows ? (
        <div className="notice warn">Définissez le périmètre d'intervention (Campagne → Périmètre d'étude) pour distinguer le cœur de la couronne tampon.</div>
      ) : (
        <>
          <div className="card">
            <h2>Écarts T1 − T0 par zone</h2>
            <div className="table-wrap">
              <table className="grid-table">
                <thead>
                  <tr>
                    <th>Zone</th>
                    <th className="num">Places</th>
                    <th className="num">Occupation T0 → T1</th>
                    <th className="num">Δ Occupation</th>
                    <th className="num">Rotation T0 → T1</th>
                    <th className="num">Δ Rotation</th>
                    <th className="num">Hors case T0 → T1</th>
                    <th className="num">Δ Hors case</th>
                  </tr>
                </thead>
                <tbody>
                  {pairs.rows.map(({ zone, m0, m1 }) => (
                    <tr key={zone}>
                      <td>
                        <strong>{zone === "centre" ? "Périmètre modifié" : `Couronne tampon (${pairs.t1.campaign.buffer_m ?? 250} m)`}</strong>
                      </td>
                      <td className="num">
                        {m0.cap} → {m1.cap}
                      </td>
                      <td className="num">
                        {pct(m0.occ)} → {pct(m1.occ)}
                      </td>
                      <td className="num">
                        <Delta v={m0.occ != null && m1.occ != null ? (m1.occ - m0.occ) * 100 : null} unit=" pts" />
                      </td>
                      <td className="num">
                        {m0.rotation != null ? fr(m0.rotation, 2) : "—"} → {m1.rotation != null ? fr(m1.rotation, 2) : "—"}
                      </td>
                      <td className="num">
                        <Delta v={m0.rotation && m1.rotation != null ? ((m1.rotation - m0.rotation) / m0.rotation) * 100 : null} unit=" %" />
                      </td>
                      <td className="num">
                        {pct(m0.hcShare, 1)} → {pct(m1.hcShare, 1)}
                      </td>
                      <td className="num">
                        <Delta v={m0.hcShare != null && m1.hcShare != null ? (m1.hcShare - m0.hcShare) * 100 : null} unit=" pts" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tiny muted">
              Δ Occupation et Δ Hors case en points de pourcentage ; Δ Rotation en variation relative. Une hausse des ventouses ou de l'occupation dans la couronne signale un report
              de stationnement.
            </p>
          </div>
          <div className="cols-2" style={{ alignItems: "start" }}>
            {pairs.rows.map(({ zone, m0, m1 }) => {
              const hours = [...new Set([...m0.series.keys(), ...m1.series.keys()])].sort();
              return (
                <div key={zone} className="card">
                  <h3>Occupation horaire — {zone === "centre" ? "périmètre modifié" : "couronne tampon"}</h3>
                  <LineCompare
                    hours={hours}
                    series={[
                      { label: "T0", color: "var(--s1)", values: hours.map((h) => (m0.series.has(h) ? m0.series.get(h)! * 100 : null)) },
                      { label: "T1", color: "var(--s2)", values: hours.map((h) => (m1.series.has(h) ? m1.series.get(h)! * 100 : null)) },
                    ]}
                  />
                </div>
              );
            })}
          </div>
          <div className="card">
            <h3>Zones comparées</h3>
            <ZonesMap t1={pairs.t1} core={pairs.core!} ring={pairs.ring!} zoneOf={pairs.zoneOf!} />
          </div>
        </>
      )}
    </div>
  );
}

function Delta({ v, unit }: { v: number | null; unit: string }) {
  if (v == null) return <>—</>;
  const r = Math.round(v * 10) / 10;
  return (
    <strong>
      {r > 0 ? "▲ +" : r < 0 ? "▼ " : ""}
      {r.toLocaleString("fr-FR")}
      {unit}
    </strong>
  );
}

/** Courbes comparées sur un seul axe (%), légende + étiquettes en bout de ligne, réticule au survol. */
function LineCompare({ hours, series }: { hours: string[]; series: { label: string; color: string; values: (number | null)[] }[] }) {
  const { ref, w } = useWidth<HTMLDivElement>(420);
  const [hi, setHi] = useState<number | null>(null);
  const h = 210;
  const M = { l: 40, r: 34, t: 12, b: 26 };
  const iw = w - M.l - M.r;
  const ih = h - M.t - M.b;
  const n = hours.length;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const { max, step } = niceMax(Math.max(100, ...all), 4);
  const x = (i: number) => M.l + (n > 1 ? (i / (n - 1)) * iw : iw / 2);
  const y = (v: number) => M.t + ih - (v / max) * ih;
  const path = (vals: (number | null)[]) => {
    let d = "";
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) return void (pen = false);
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const ends = series.map((s) => {
    const i = s.values.map((v, k) => (v != null ? k : -1)).filter((k) => k >= 0).pop();
    return i == null ? null : { i, y: y(s.values[i]!), label: s.label };
  });
  if (ends[0] && ends[1] && Math.abs(ends[0].y - ends[1].y) < 12) {
    const mid = (ends[0].y + ends[1].y) / 2;
    const up = ends[0].y <= ends[1].y ? 0 : 1;
    ends[up]!.y = mid - 6;
    ends[1 - up]!.y = mid + 6;
  }
  if (!n) return <Empty>Pas de passage relevé.</Empty>;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <div className="legend" style={{ marginBottom: 4 }}>
        {series.map((s) => (
          <span key={s.label} className="item">
            <span style={{ width: 14, height: 3, background: s.color, borderRadius: 2 }} /> {s.label}
          </span>
        ))}
      </div>
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="Taux d'occupation horaire T0 et T1"
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = e.clientX - box.left;
          setHi(Math.max(0, Math.min(n - 1, Math.round(((px - M.l) / Math.max(1, iw)) * (n - 1)))));
        }}
        onMouseLeave={() => setHi(null)}
      >
        {Array.from({ length: Math.round(max / step) + 1 }, (_, k) => k * step).map((v) => (
          <g key={v}>
            <line x1={M.l} x2={w - M.r} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
            <text x={M.l - 6} y={y(v) + 3} textAnchor="end" fontSize={10} fill="var(--ink-2)">
              {v} %
            </text>
          </g>
        ))}
        {hours.map((hr, i) =>
          i % Math.max(1, Math.ceil(n / 8)) === 0 ? (
            <text key={hr} x={x(i)} y={h - 8} textAnchor="middle" fontSize={10} fill="var(--ink-2)">
              {hr.replace(":00", " h")}
            </text>
          ) : null,
        )}
        {hi != null && <line x1={x(hi)} x2={x(hi)} y1={M.t} y2={M.t + ih} stroke="var(--axis)" />}
        {series.map((s) => (
          <g key={s.label}>
            <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />
            {s.values.map((v, i) => (v != null ? <circle key={i} cx={x(i)} cy={y(v)} r={hi === i ? 5 : 4} fill={s.color} stroke="var(--surface)" strokeWidth={2} /> : null))}
          </g>
        ))}
        {ends.map((e, k) =>
          e ? (
            <text key={k} x={x(e.i) + 8} y={e.y + 3} fontSize={11} fontWeight={600} fill="var(--ink)">
              {e.label}
            </text>
          ) : null,
        )}
      </svg>
      {hi != null && (
        <Tooltip x={x(hi)} y={M.t + 10} containerW={w}>
          <strong>{hours[hi].replace(":00", " h")}</strong>
          {series.map((s) => (
            <div key={s.label} className="r">
              <span>
                <span className="k" style={{ background: s.color }} /> {s.label}
              </span>
              <span className="num">{s.values[hi] != null ? `${Math.round(s.values[hi]!)} %` : "non relevé"}</span>
            </div>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

function ZonesMap({ t1, core, ring, zoneOf }: { t1: CampaignBundle; core: Polygon; ring: Polygon; zoneOf: (s: Spot) => Zone | null }) {
  return (
    <div className="map-wrap" style={{ height: 320 }}>
      <MapView
        center={t1.campaign.center}
        zoom={t1.campaign.zoom}
        base="plan"
        onReady={(m) => {
          L.polygon(toLatLngs(ring), { color: "#5d6360", weight: 1.5, dashArray: "6 5", fillOpacity: 0.04, interactive: false }).addTo(m);
          L.polygon(toLatLngs(core), { color: "#191919", weight: 2, fillOpacity: 0.06, interactive: false }).addTo(m);
          const spots = t1.spots.filter((s) => !s.deleted);
          for (const s of spots) {
            const z = zoneOf(s);
            const color = z === "centre" ? "#6a4ce2" : z === "couronne" ? "#00b894" : "#c9cec9";
            spotShape(s, { color, weight: 1.5, fillColor: color, fillOpacity: 0.6 })
              .bindTooltip(`${s.code} — ${z === "centre" ? "périmètre modifié" : z === "couronne" ? "couronne tampon" : "hors zone"}`)
              .addTo(m);
          }
          const bb = boundsOf(spots);
          if (bb) m.fitBounds(bb.pad(0.3));
        }}
      >
        <div className="map-legend">
          <div className="item">
            <span style={{ width: 14, height: 10, background: "#6a4ce2", borderRadius: 2 }} /> Périmètre modifié (trait plein)
          </div>
          <div className="item">
            <span style={{ width: 14, height: 10, background: "#00b894", borderRadius: 2 }} /> Couronne tampon (pointillés)
          </div>
        </div>
      </MapView>
    </div>
  );
}
