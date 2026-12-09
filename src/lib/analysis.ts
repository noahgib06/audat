import type { CampaignBundle, ID, Observation, PassDef, Spot } from "../types";
import { isPublicLegal } from "./labels";
import { isVehicle, latestObservations, matchObservations, obsIdentifier, type MatchResult, type Session } from "./matching";
import { dayPasses, hm2min, stepOf } from "./schedule";

/* =================== Capacité =================== */

export const spotCapacity = (s: Spot) => (s.capacity_override ?? s.capacity) || 0;

/** Places retenues dans l'analyse : hors places interdites (non offertes). */
export const analysedSpots = (spots: Spot[]) =>
  spots.filter((s) => !s.deleted && !s.regulation.startsWith("interdit")).sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }));

/* =================== Classes de durée (US-52, graphique du sujet) =================== */

export type DurationClass = "ventouse" | "sortie" | "entree" | "tres_longue" | "longue" | "moyenne" | "courte" | "tres_courte";

/** Ordre d'empilement du bas vers le haut, comme le graphique d'exemple du sujet (étape 07). */
export const DURATION_CLASSES: { id: DurationClass; label: string; short: string; hint: string }[] = [
  { id: "ventouse", label: "Ventouses", short: "Ventouses", hint: "Présents du premier au dernier passage" },
  { id: "sortie", label: "Sorties", short: "Sorties", hint: "Présents au premier passage, partis dans la journée (résidents qui partent)" },
  { id: "entree", label: "Entrées", short: "Entrées", hint: "Arrivés dans la journée, encore présents au dernier passage (résidents qui rentrent)" },
  { id: "tres_longue", label: "Très longues durées 08:00 – 13:00", short: "Très longues", hint: "Plus de 8 h" },
  { id: "longue", label: "Longues durées 04:00 – 08:00", short: "Longues", hint: "De 4 h à 8 h" },
  { id: "moyenne", label: "Moyennes durées 02:00 – 04:00", short: "Moyennes", hint: "De 2 h à 4 h" },
  { id: "courte", label: "Courtes durées 01:00 – 02:00", short: "Courtes", hint: "De 1 h à 2 h" },
  { id: "tres_courte", label: "Très courtes durées 00:00 – 01:00", short: "Très courtes", hint: "Jusqu'à 1 h" },
];

/**
 * Classe une session. Les bornes « premier / dernier passage » sont celles effectivement relevées
 * (une campagne en cours n'a pas encore de dernier passage : ses véhicules ne sont pas des « Sorties »).
 */
export function classifySession(s: Session, passes: PassDef[], surveyed?: Set<number>): DurationClass {
  const day = dayPasses(passes).filter((p) => !surveyed || surveyed.has(p.number));
  const first = day[0]?.number;
  const last = day[day.length - 1]?.number;
  const night = new Set(passes.filter((p) => p.night).map((p) => p.number));
  const atFirst = s.passes.includes(first) || s.passes.some((n) => night.has(n));
  const atLast = s.passes.includes(last);
  if (atFirst && atLast) return "ventouse";
  if (atFirst) return "sortie";
  if (atLast) return "entree";
  return durationClassOf(s.durationMin);
}

export function durationClassOf(min: number): DurationClass {
  if (min <= 60) return "tres_courte";
  if (min <= 120) return "courte";
  if (min <= 240) return "moyenne";
  if (min <= 480) return "longue";
  return "tres_longue";
}

/* =================== Analyse complète =================== */

export interface GridCell {
  text: string; // affichage
  kind: "libre" | "vehicule" | "egal" | "neutralisee" | "exempte" | "non_releve" | "section" | "manoeuvre";
  changed: boolean; // changement de véhicule sans vacance (mis en évidence)
  arrival: boolean;
  sessions: Session[];
  obs: Observation[];
  count?: number; // sections
  capacity?: number;
  title: string;
}

export interface GridRow {
  spot: Spot;
  cells: GridCell[];
}

export interface PassStats {
  pass: PassDef;
  surveyed: boolean;
  capacity: number; // capacité offerte au passage (hors neutralisées / exemptées)
  occupied: number; // véhicules garés sur places et sections
  offSpot: number; // hors case
  manoeuvre: number;
  pct: number; // occupied / capacity
  arrivals: number; // entrées (US-52)
  departures: number; // sorties (US-52)
  byClass: Record<DurationClass, number>;
}

export interface Analysis {
  match: MatchResult;
  passes: PassDef[];
  spots: Spot[];
  rows: GridRow[];
  stats: PassStats[];
  sessionClass: Map<ID, DurationClass>;
  totalCapacity: number;
  placeHours: number; // places × heures occupées (US-51)
  placeHoursBySpot: Map<ID, number>;
  stepMin: number;
}

export interface AnalysisOptions {
  circuitIds?: ID[] | null; // filtre circuits
  spotIds?: Set<ID> | null; // filtre tronçon / secteur
  display?: "identifiant" | "egal";
}

export function analyse(b: CampaignBundle, opts: AnalysisOptions = {}): Analysis {
  const passes = b.campaign.passes;
  let spots = analysedSpots(b.spots);
  const circuitSpot = new Set<ID>();
  if (opts.circuitIds && opts.circuitIds.length) {
    for (const c of b.circuits) if (opts.circuitIds.includes(c.id)) c.spot_ids.forEach((id) => circuitSpot.add(id));
    spots = spots.filter((s) => circuitSpot.has(s.id));
  }
  if (opts.spotIds) spots = spots.filter((s) => opts.spotIds!.has(s.id));
  const spotSet = new Set(spots.map((s) => s.id));
  const obs = latestObservations(
    b.observations.filter(
      (o) =>
        !o.deleted &&
        (!opts.circuitIds?.length || opts.circuitIds.includes(o.circuit_id)) &&
        (o.spot_id ? spotSet.has(o.spot_id) : o.section_id ? spotSet.has(o.section_id) : !opts.spotIds),
    ),
    b.spots,
  );
  const match = matchObservations(b.campaign, spots, obs, b.decisions);
  const surveyedSet = new Set(obs.map((o) => o.pass_number));
  const sessionClass = new Map<ID, DurationClass>();
  for (const s of match.sessions) sessionClass.set(s.id, classifySession(s, passes, surveyedSet));
  const step = stepOf(passes);
  const display = opts.display ?? "identifiant";

  // index : spot -> pass -> obs
  const idx = new Map<ID, Map<number, Observation[]>>();
  const offByPass = new Map<number, Observation[]>();
  const surveyedPasses = new Set<number>();
  for (const o of obs) {
    surveyedPasses.add(o.pass_number);
    if (o.status === "hors_case" || o.is_off_spot) {
      if (!offByPass.has(o.pass_number)) offByPass.set(o.pass_number, []);
      offByPass.get(o.pass_number)!.push(o);
      continue;
    }
    if (!o.spot_id) continue;
    if (!idx.has(o.spot_id)) idx.set(o.spot_id, new Map());
    const m = idx.get(o.spot_id)!;
    if (!m.has(o.pass_number)) m.set(o.pass_number, []);
    m.get(o.pass_number)!.push(o);
  }
  // véhicule à cheval : la place liée est occupée par le véhicule de la place principale
  const straddle = new Map<string, Observation>();
  for (const o of obs) if (o.linked_spot_ids?.length && isVehicle(o)) for (const l of o.linked_spot_ids) straddle.set(`${l}|${o.pass_number}`, o);

  const placeHoursBySpot = new Map<ID, number>();
  const rows: GridRow[] = spots.map((spot) => {
    const byPass = idx.get(spot.id) ?? new Map<number, Observation[]>();
    const cap = spotCapacity(spot);
    let prevSessions: Session[] = [];
    const cells: GridCell[] = passes.map((p) => {
      const all = byPass.get(p.number) ?? [];
      const list = all.filter((o) => match.byObs.has(o.id) || !isVehicle(o));
      const strad = straddle.get(`${spot.id}|${p.number}`);
      let cell: GridCell;
      if (!all.length && !strad) {
        cell = { text: surveyedPasses.has(p.number) ? "·" : "", kind: "non_releve", changed: false, arrival: false, sessions: [], obs: [], title: "Non relevé" };
        prevSessions = [];
        return cell;
      }
      const neut = all.find((o) => o.status === "neutralisee");
      const exem = all.find((o) => o.status === "exempte");
      if (neut || exem) {
        prevSessions = [];
        return {
          text: neut ? "N" : "E",
          kind: neut ? "neutralisee" : "exempte",
          changed: false,
          arrival: false,
          sessions: [],
          obs: all,
          title: neut ? "Neutralisée (travaux, déménagement…) — retirée de la capacité" : "Exempté — retiré de la capacité",
        };
      }
      const veh = list.filter(isVehicle).sort((x, y) => (x.order_in_section ?? 0) - (y.order_in_section ?? 0) || (x.slot ?? "A").localeCompare(y.slot ?? "A"));
      const sess = veh.map((o) => match.byObs.get(o.id)!).filter(Boolean);
      if (strad && !sess.length) {
        const s = match.byObs.get(strad.id);
        prevSessions = s ? [s] : [];
        return { text: `↔ ${obsIdentifier(strad) || "véh."}`, kind: "vehicule", changed: false, arrival: false, sessions: s ? [s] : [], obs: [strad], title: "Véhicule à cheval sur la place voisine" };
      }
      const manoeuvre = all.some((o) => o.status === "arret_manoeuvre");
      const prevIds = new Set(prevSessions.map((s) => s.id));
      const continuing = sess.filter((s) => prevIds.has(s.id));
      const newcomers = sess.filter((s) => !prevIds.has(s.id));
      const changed = newcomers.length > 0 && prevSessions.some((s) => !sess.find((x) => x.id === s.id));
      const arrival = newcomers.length > 0 && !changed;
      if (sess.length) placeHoursBySpot.set(spot.id, (placeHoursBySpot.get(spot.id) ?? 0) + (sess.length * step) / 60);
      prevSessions = sess;
      if (spot.kind === "section_non_materialisee") {
        const labels = sess.map((s) => (display === "egal" && prevIds.has(s.id) ? "=" : s.label));
        return {
          text: `${sess.length}/${cap}${labels.length ? " · " + labels.join(", ") : ""}`,
          kind: "section",
          changed,
          arrival,
          sessions: sess,
          obs: all,
          count: sess.length,
          capacity: cap,
          title: `${sess.length} véhicule(s) pour ${cap} places estimées${sess.length > cap ? " — dépassement de capacité" : ""}`,
        };
      }
      if (!sess.length) {
        return {
          text: manoeuvre ? "Libre (arrêt)" : "Libre",
          kind: manoeuvre ? "manoeuvre" : "libre",
          changed: false,
          arrival: false,
          sessions: [],
          obs: all,
          title: manoeuvre ? "Place libre — véhicule en arrêt ou manœuvre" : "Place libre",
        };
      }
      const text = sess.map((s) => (display === "egal" && prevIds.has(s.id) ? "=" : s.label)).join(" + ");
      return {
        text,
        kind: display === "egal" && continuing.length === sess.length ? "egal" : "vehicule",
        changed,
        arrival,
        sessions: sess,
        obs: all,
        title: sess.map((s) => `${s.label} — ${s.passes.length} passage(s)`).join("\n"),
      };
    });
    return { spot, cells };
  });

  const totalCapacity = spots.reduce((s, x) => s + spotCapacity(x), 0);
  const emptyClasses = () => Object.fromEntries(DURATION_CLASSES.map((c) => [c.id, 0])) as Record<DurationClass, number>;
  let placeHours = 0;
  const stats: PassStats[] = passes.map((p, i) => {
    const surveyed = surveyedPasses.has(p.number);
    let capacity = 0;
    let occupied = 0;
    let manoeuvre = 0;
    const byClass = emptyClasses();
    for (const r of rows) {
      const c = r.cells[i];
      if (c.kind === "neutralisee" || c.kind === "exempte") continue;
      capacity += spotCapacity(r.spot);
      if (c.kind === "manoeuvre") manoeuvre++;
      if (c.text.startsWith("↔")) {
        occupied += 1; // place occupée par un véhicule à cheval
        continue;
      }
      for (const s of c.sessions) {
        occupied += 1;
        byClass[sessionClass.get(s.id)!]++;
      }
    }
    const off = offByPass.get(p.number) ?? [];
    placeHours += (occupied * step) / 60;
    return { pass: p, surveyed, capacity, occupied, offSpot: off.filter(isVehicle).length, manoeuvre, pct: capacity ? occupied / capacity : 0, arrivals: 0, departures: 0, byClass };
  });

  // flux entrées / sorties : Occ(t) = Occ(t−1) + In(t) − Out(t)
  const onSpot = match.sessions.filter((s) => s.kind !== "hors_case");
  stats.forEach((st, i) => {
    if (i === 0 || !st.surveyed || !stats[i - 1].surveyed) return;
    const n = st.pass.number;
    const prevN = stats[i - 1].pass.number;
    st.arrivals = onSpot.filter((s) => s.first === n).length;
    st.departures = onSpot.filter((s) => s.passes.includes(prevN) && !s.passes.includes(n)).length;
  });

  return { match, passes, spots, rows, stats, sessionClass, totalCapacity, placeHours, placeHoursBySpot, stepMin: step };
}

/* =================== Ratios CERTU (US-56) =================== */

export type Level = "good" | "warning" | "serious" | "critical" | "neutral";

export interface Ratio {
  id: string;
  label: string;
  value: number | null;
  display: string;
  formula: string;
  level: Level;
  diagnostic: string;
}

const pct = (v: number) => `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} %`;
const num = (v: number, d = 2) => v.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d > 0 ? 1 : 0 });

export function hoursLabel(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h} h ${String(m).padStart(2, "0")}`;
}

/** Régime dominant (en capacité) pour interpréter la rotation et les durées. */
export function dominantRegime(spots: Spot[]): "gratuit" | "payant_rotatif" | "payant_mixte" | "zone_bleue" | "autre" {
  const cap = new Map<string, number>();
  for (const s of spots) {
    const k =
      s.regulation === "payant_rotatif" || s.regulation === "payant_longue_duree"
        ? "payant_rotatif"
        : s.regulation === "payant_mixte_residentiel"
          ? "payant_mixte"
          : s.regulation === "zone_bleue" || s.regulation === "zone_matin_apres_midi"
            ? "zone_bleue"
            : s.regulation === "gratuit"
              ? "gratuit"
              : "autre";
    cap.set(k, (cap.get(k) ?? 0) + spotCapacity(s));
  }
  let best: [string, number] = ["autre", -1];
  for (const e of cap) if (e[1] > best[1]) best = e;
  return best[0] as ReturnType<typeof dominantRegime>;
}

export function ratios(a: Analysis, opts: { densite?: string | null; areaHa?: number | null; window?: [string, string] } = {}): Ratio[] {
  const out: Ratio[] = [];
  const surveyed = a.stats.filter((s) => s.surveyed && !s.pass.night);
  const legalSpots = a.spots.filter((s) => isPublicLegal(s.regulation));
  const regime = dominantRegime(a.spots);
  if (!surveyed.length) return out;

  // Occupation moyenne et de pointe
  const occ = surveyed.reduce((s, x) => s + x.occupied, 0) / Math.max(1, surveyed.reduce((s, x) => s + x.capacity, 0));
  out.push({
    id: "occupation",
    label: "Taux d'occupation moyen",
    value: occ,
    display: pct(occ),
    formula: "Σ véhicules garés / Σ capacité offerte, sur les passages relevés",
    level: occ >= 0.95 ? "critical" : occ >= 0.9 ? "warning" : "good",
    diagnostic: occ >= 0.95 ? "Stationnement difficile (≥ 95 %)" : occ >= 0.9 ? "Satisfaisant mais tendu (90–95 %)" : occ >= 0.8 ? "Stationnement satisfaisant (80–90 %)" : "Stationnement facile (< 80 %)",
  });
  const peak = surveyed.reduce((m, x) => (x.pct > m.pct ? x : m), surveyed[0]);
  out.push({
    id: "pointe",
    label: "Occupation de pointe",
    value: peak.pct,
    display: `${pct(peak.pct)} à ${peak.pass.hour}`,
    formula: "max(véhicules garés / capacité) sur les passages",
    level: peak.pct >= 0.95 ? "critical" : peak.pct >= 0.9 ? "warning" : "good",
    diagnostic: peak.pct >= 0.95 ? "Saturation à l'heure de pointe" : "Réserve de capacité à la pointe",
  });
  out.push({
    id: "vacance",
    label: "Taux de vacance moyen",
    value: 1 - occ,
    display: pct(1 - occ),
    formula: "1 − taux d'occupation",
    level: 1 - occ < 0.05 ? "critical" : 1 - occ < 0.1 ? "warning" : "good",
    diagnostic: 1 - occ < 0.05 ? "Moins d'une place libre sur 20 : recherche de place longue" : "Vacance suffisante pour trouver une place",
  });

  // Congestion (licites + hors case) / capacité
  const cong = surveyed.reduce((s, x) => s + x.occupied + x.offSpot, 0) / Math.max(1, surveyed.reduce((s, x) => s + x.capacity, 0));
  out.push({
    id: "congestion",
    label: "Taux de congestion",
    value: cong,
    display: num(cong),
    formula: "(véhicules sur places + hors case) / capacité",
    level: cong >= 1.1 ? "critical" : cong >= 1 ? "serious" : cong >= 0.9 ? "warning" : "good",
    diagnostic: cong >= 1.3 ? "Congestion extrême (≥ 1,3, valeur locale maximale observée)" : cong >= 1.1 ? "Très difficile (≈ 1,1)" : cong >= 1 ? "Saturation : le stationnement illicite compense le manque" : "Pas de congestion (< 1)",
  });

  // Rotation sur la fenêtre 9h–19h (ou toute la période relevée)
  const [w0, w1] = opts.window ?? ["09:00", "19:00"];
  const inWindow = (n: number) => {
    const p = a.passes.find((x) => x.number === n);
    return !!p && !p.night && hm2min(p.hour) >= hm2min(w0) && hm2min(p.hour) <= hm2min(w1);
  };
  const windowPasses = surveyed.filter((s) => inWindow(s.pass.number));
  const useWindow = windowPasses.length >= 2;
  const onSpot = a.match.sessions.filter((s) => s.kind !== "hors_case");
  const sessIn = onSpot.filter((s) => (useWindow ? s.passes.some(inWindow) : true));
  const cap = a.totalCapacity || 1;
  const rot = sessIn.length / cap;
  const expected =
    regime === "payant_rotatif" ? [4, 6] : regime === "payant_mixte" ? [2.5, 3] : regime === "zone_bleue" ? [3, 5] : [1.5, 2.5];
  const commercial = opts.densite === "D" || opts.densite === "E";
  const rotLevel: Level = rot < expected[0] * 0.75 ? "critical" : rot < expected[0] ? "warning" : "good";
  out.push({
    id: "rotation",
    label: `Taux de rotation${useWindow ? ` ${w0.slice(0, 2)} h – ${w1.slice(0, 2)} h` : " (période relevée)"}`,
    value: rot,
    display: num(rot, 1),
    formula: "nombre de véhicules différents garés / nombre de places",
    level: rotLevel,
    diagnostic:
      rot < expected[0]
        ? `Sous-rotation${rotLevel === "critical" ? " critique" : ""}${commercial ? " pour une rue commerçante" : ""} (repère ${expected[0]}–${expected[1]} en ${regimeLabel(regime)})`
        : rot > expected[1]
          ? `Forte rotation (> ${expected[1]}) : usage visiteurs dominant`
          : `Rotation conforme au régime ${regimeLabel(regime)} (${expected[0]}–${expected[1]})`,
  });

  // Durée moyenne
  const withDur = onSpot.filter((s) => !s.excludeFromDurations);
  const avg = withDur.reduce((s, x) => s + x.durationMin, 0) / Math.max(1, withDur.length);
  const durOk = regime === "payant_rotatif" ? avg >= 90 && avg <= 150 : true;
  out.push({
    id: "duree",
    label: "Durée moyenne de stationnement",
    value: avg,
    display: hoursLabel(avg),
    formula: "Σ durées (k passages × pas) / nombre de véhicules (ILLISIBLE isolés exclus)",
    level: regime === "payant_rotatif" ? (durOk ? "good" : "warning") : avg > 300 ? "warning" : "neutral",
    diagnostic:
      regime === "payant_rotatif"
        ? durOk
          ? "Conforme au payant rotatif (1 h 30 – 2 h 30)"
          : "Écart au repère du payant rotatif (1 h 30 – 2 h 30)"
        : avg > 300
          ? "Durées de type résidentiel (5–9 h)"
          : "Durées de type visiteurs",
  });

  // Part des résidents : n'a de sens que si l'enquête couvre la journée (CERTU : 1er passage 6 h 30–7 h 30, dernier 20 h 30–21 h 30)
  const firstHour = surveyed[0].pass.hour;
  const lastHour = surveyed[surveyed.length - 1].pass.hour;
  const hasNight = a.passes.some((p) => p.night) && a.stats.some((s) => s.pass.night && s.surveyed);
  const fullDay = hasNight || (hm2min(firstHour) <= hm2min("07:30") && hm2min(lastHour) >= hm2min("19:00"));
  const res = onSpot.filter((s) => s.resident).length / Math.max(1, onSpot.length);
  const resRef = regime === "payant_rotatif" ? [0.05, 0.3] : regime === "payant_mixte" ? [0.3, 0.45] : [0, 0.6];
  out.push({
    id: "residents",
    label: "Part des résidents",
    value: fullDay ? res : null,
    display: fullDay ? pct(res) : "—",
    formula: "véhicules vus au premier ou au dernier passage (ou de nuit) / véhicules",
    level: !fullDay ? "neutral" : res > resRef[1] ? "warning" : "good",
    diagnostic: !fullDay
      ? `Non calculable : passages de ${firstHour} à ${lastHour} (il faut un 1er passage avant 7 h 30 et un dernier après 19 h, ou un passage de nuit)`
      : res > resRef[1]
        ? `Au-dessus du repère ${regimeLabel(regime)} (≤ ${pct(resRef[1])})`
        : `Dans le repère ${regimeLabel(regime)} (${pct(resRef[0])}–${pct(resRef[1])})`,
  });

  // Visiteurs courte / longue durée
  const visitors = onSpot.filter((s) => !s.resident && !s.excludeFromDurations);
  const shortV = visitors.filter((s) => s.durationMin <= 120).length;
  out.push({
    id: "visiteurs",
    label: "Visiteurs courte durée (≤ 2 h)",
    value: visitors.length ? shortV / visitors.length : null,
    display: visitors.length ? `${pct(shortV / visitors.length)} (${shortV}/${visitors.length})` : "—",
    formula: "visiteurs vus au plus 2 passages / visiteurs",
    level: "neutral",
    diagnostic: `${visitors.length - shortV} visiteur(s) de longue durée (> 2 h)`,
  });

  // Places × heures
  out.push({
    id: "places_heures",
    label: "Places × heures occupées",
    value: a.placeHours,
    display: `${num(a.placeHours, 1)} pl.h`,
    formula: "Σ véhicules garés × pas (h) — k passages à pas horaire = k places×heures",
    level: "neutral",
    diagnostic: `Offre : ${num(cap * surveyed.length * (a.stepMin / 60), 0)} pl.h sur la période relevée`,
  });

  if (opts.areaHa && opts.areaHa > 0) {
    const dens = legalSpots.reduce((s, x) => s + spotCapacity(x), 0) / opts.areaHa;
    out.push({
      id: "densite",
      label: "Densité de places autorisées",
      value: dens,
      display: `${num(dens, 1)} pl./ha`,
      formula: "places licites / surface du périmètre (ha)",
      level: dens < 20 ? "warning" : "good",
      diagnostic: dens < 20 ? "Sous le repère CERTU (20–50 pl./ha)" : dens > 50 ? "Au-dessus du repère (20–50 pl./ha)" : "Dans le repère CERTU (20–50 pl./ha)",
    });
  }
  return out;
}

function regimeLabel(r: string) {
  return r === "payant_rotatif" ? "payant rotatif" : r === "payant_mixte" ? "payant mixte résidentiel" : r === "zone_bleue" ? "zone bleue" : "gratuit";
}

/* =================== Occupation–respect (US-44) =================== */

export function respectRatios(obs: Observation[]): Ratio[] {
  const n: Record<string, number> = {};
  for (const o of obs) if (o.respect && !o.deleted) n[o.respect] = (n[o.respect] ?? 0) + 1;
  const g = (...k: string[]) => k.reduce((s, x) => s + (n[x] ?? 0), 0);
  const r = (num: number, den: number) => (den ? num / den : null);
  const mk = (id: string, label: string, v: number | null, formula: string, levels: (v: number) => [Level, string]): Ratio => {
    const [level, diagnostic] = v == null ? (["neutral", "Pas de donnée"] as [Level, string]) : levels(v);
    return { id, label, value: v, display: v == null ? "—" : pct(v), formula, level, diagnostic };
  };
  return [
    mk("occ", "Occupation des places payantes", r(g("b", "c", "d", "e", "f", "g"), g("a", "b", "c", "d", "e", "f", "g")), "(b+…+g) / (a+…+g)", (v) =>
      v >= 0.95 ? ["critical", "Difficile (≥ 95 %)"] : v >= 0.9 ? ["warning", "Satisfaisant (90 %)"] : ["good", "Facile (≤ 80–90 %)"]),
    mk("respect", "Taux de respect (au sens large)", r(g("b", "c"), g("b", "c", "d", "e", "f", "g")), "(b+c) / (b+…+g)", (v) =>
      v >= 0.7 ? ["good", "Très bon respect (≥ 0,70)"] : v >= 0.6 ? ["warning", "Respect moyen (0,60)"] : v >= 0.35 ? ["serious", "Respect faible (0,50)"] : ["critical", "Dérive (< 0,35)"]),
    mk("repression", "Répression apparente (places payantes)", r(g("f", "g"), g("d", "e", "f", "g")), "(f+g) / (d+e+f+g)", (v) =>
      v >= 0.3 ? ["good", "Bonne (≥ 0,30)"] : v >= 0.2 ? ["warning", "Satisfaisante (0,20)"] : v >= 0.1 ? ["serious", "Faible"] : ["critical", "Insuffisante (< 0,10)"]),
    mk("illicite", "Taux d'illicites", r(g("k", "l", "m", "n"), g("b", "c", "d", "e", "f", "g", "k", "l", "m", "n")), "(k+l+m+n) / (b+…+g+k+l+m+n)", (v) =>
      v > 0.1 ? ["warning", "Stationnement illicite significatif"] : ["good", "Illicite marginal"]),
    mk("repr_illicites", "Répression des illicites", r(g("m", "n"), g("k", "l", "m", "n")), "(m+n) / (k+l+m+n)", (v) =>
      v >= 0.3 ? ["good", "Bonne"] : v >= 0.1 ? ["warning", "Faible"] : ["critical", "Insuffisante"]),
    mk("speciaux", "Part des cas particuliers", r(g("o", "p", "q"), g("a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "o", "p", "q")), "(o+p+q) / (a+…+j+o+p+q)", () => ["neutral", "Places spéciales"]),
    mk("livraison", "Usage légitime des aires de livraison", r(g("h"), g("h", "i", "j")), "h / (h+i+j)", (v) =>
      v >= 0.6 ? ["good", "Usage majoritairement légitime"] : ["warning", "Détournement d'usage des aires"]),
  ];
}

/* =================== Sessions → frises (US-49, US-58) =================== */

export type Profile = "resident_pendulaire" | "resident_ventouse" | "actif_pendulaire" | "visiteur";

export function profileOf(cls: DurationClass): Profile {
  if (cls === "ventouse") return "resident_ventouse";
  if (cls === "sortie" || cls === "entree") return "resident_pendulaire";
  if (cls === "tres_longue" || cls === "longue") return "actif_pendulaire";
  return "visiteur";
}

export const PROFILE_LABELS: Record<Profile, string> = {
  resident_pendulaire: "Résident pendulaire (part le matin / rentre le soir)",
  resident_ventouse: "Résident ventouse (immobile toute la journée)",
  actif_pendulaire: "Actif pendulaire (4 à 13 h en journée)",
  visiteur: "Visiteur (moins de 4 h)",
};

export function sessionsForSpot(a: Analysis, spotId: ID): Session[] {
  return a.match.sessions.filter((s) => s.spot_id === spotId && s.kind !== "hors_case");
}

/** Minute d'un passage (pour les frises). */
export const passMinute = (passes: PassDef[], n: number) => hm2min(passes.find((p) => p.number === n)?.hour ?? "00:00");
