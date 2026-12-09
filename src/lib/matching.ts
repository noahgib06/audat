import type { Campaign, ID, MatchDecision, Observation, PassDef, Spot, VehicleSig } from "../types";
import { distance } from "./geo";
import { colorLabel, typeLabel, VEHICLE_COLORS, VEHICLE_TYPES } from "./labels";
import { fragmentKey, ILLEGIBLE } from "./plate";
import { dayPasses, hm2min, stepOf } from "./schedule";

/**
 * Rapprochement des observations entre passages (US-47) → sessions de stationnement (parking_session_id).
 *  Règle 1 : « = » explicite → lien certain (100 %).
 *  Règle 2 : fragments de plaque identiques (hors ILLISIBLE) → lien certain ; fragments différents → jamais liés.
 *  Règle 3 : score d'empreinte = 0,45·catégorie + 0,35·couleur + 0,20·modèle ; fusion si score ≥ 0,80.
 *            Garde-fou : deux modèles connus et différents plafonnent le score à 0,79 (renvoi à la console US-48).
 *  Règle 4 : un ILLISIBLE encadré par le même véhicule en t−1 et t+1 est continu ; sinon session d'un pas,
 *            comptée dans l'occupation mais exclue des durées (US-37).
 *  Les décisions humaines (Fusionner / Séparer) priment sur les règles.
 */

export const MERGE_THRESHOLD = 0.8;
export const AMBIGUOUS_MIN = 0.6;

export type LinkRule = "egal" | "plaque" | "empreinte" | "illisible" | "decision";

export interface Link {
  from: ID;
  to: ID;
  rule: LinkRule;
  score: number;
}

export interface Session {
  id: ID; // parking_session_id (id de la première observation)
  key: string; // position : place[:slot], section, ou hc:<rattachement>
  kind: "place" | "section" | "hors_case";
  spot_id: ID | null;
  obs: Observation[]; // triées par passage
  passes: number[];
  first: number;
  last: number;
  label: string; // identifiant affiché (fragment, empreinte ou ILLISIBLE)
  sig: VehicleSig | null;
  fragment: string | null;
  illegibleOnly: boolean;
  excludeFromDurations: boolean;
  durationMin: number;
  resident: boolean; // vu au premier ou au dernier passage (ou de nuit)
  links: Link[];
}

export interface Ambiguity {
  a: Observation;
  b: Observation;
  score: number;
  key: string;
}

export interface MatchResult {
  sessions: Session[];
  byObs: Map<ID, Session>;
  ambiguities: Ambiguity[];
  links: Link[];
}

/** Observation porteuse d'un véhicule en stationnement (l'arrêt/manœuvre n'est pas du stationnement). */
export const isVehicle = (o: Observation) => o.status === "occupee" || o.status === "hors_case";

export function sigLabel(sig?: VehicleSig | null): string {
  if (!sig || (!sig.type && !sig.couleur)) return "";
  const t = VEHICLE_TYPES.find((v) => v.id === sig.type)?.abbr ?? "?";
  const c = VEHICLE_COLORS.find((v) => v.id === sig.couleur)?.abbr ?? "?";
  return `${t}-${c}`;
}

export function sigLongLabel(sig?: VehicleSig | null): string {
  if (!sig) return "";
  return [typeLabel(sig.type), colorLabel(sig.couleur)].filter(Boolean).join(" ") + (sig.modele ? ` (${sig.modele})` : "");
}

/** Identifiant affiché d'une observation (grille, CSV). */
export function obsIdentifier(o: Observation): string {
  if (o.illegible) return ILLEGIBLE;
  if (o.plate_fragment) return o.plate_fragment;
  return sigLabel(o.vehicle_sig) || "";
}

function modelSimilarity(a?: string | null, b?: string | null): { sim: number; conflict: boolean } {
  const na = (a ?? "").toLowerCase().trim();
  const nb = (b ?? "").toLowerCase().trim();
  if (!na || !nb) return { sim: 0, conflict: false };
  if (na === nb) return { sim: 1, conflict: false };
  const ta = new Set(na.split(/[\s/,;()-]+/).filter((t) => t.length > 1));
  const tb = new Set(nb.split(/[\s/,;()-]+/).filter((t) => t.length > 1));
  const inter = [...ta].filter((t) => tb.has(t)).length;
  if (inter > 0) return { sim: 0.5, conflict: false };
  return { sim: 0, conflict: true };
}

/** Score d'empreinte (règle 3). */
export function sigScore(a?: VehicleSig | null, b?: VehicleSig | null): number | null {
  if (!a || !b) return null;
  if (!a.type && !a.couleur) return null;
  if (!b.type && !b.couleur) return null;
  const cat = a.type && b.type && a.type === b.type ? 1 : 0;
  const col = a.couleur && b.couleur && a.couleur === b.couleur ? 1 : 0;
  const m = modelSimilarity(a.modele, b.modele);
  let s = 0.45 * cat + 0.35 * col + 0.2 * m.sim;
  const confident = (a.confiance ?? 1) >= 0.6 && (b.confiance ?? 1) >= 0.6;
  if (m.conflict && confident) s = Math.min(s, MERGE_THRESHOLD - 0.01);
  return Math.round(s * 100) / 100;
}

export interface PairScore {
  score: number;
  rule: LinkRule | null;
}

/** Score de lien entre une observation au passage t−1 (a) et une au passage t (b). */
export function pairScore(a: Observation, b: Observation, decisions: Map<string, MatchDecision>, singleSlot: boolean): PairScore {
  const d = decisions.get(`${a.id}|${b.id}`);
  if (d) return d.decision === "fusionner" ? { score: 1, rule: "decision" } : { score: 0, rule: null };
  if (b.is_same_vehicle && (b.same_as_obs_id ? b.same_as_obs_id === a.id : singleSlot)) return { score: 1, rule: "egal" };
  if (a.illegible || b.illegible) return { score: 0, rule: null }; // traité par la règle 4
  const fa = fragmentKey(a.plate_fragment);
  const fb = fragmentKey(b.plate_fragment);
  if (fa && fb) return fa === fb ? { score: 1, rule: "plaque" } : { score: 0, rule: null };
  // hors-case : deux points GPS éloignés ne sont pas le même véhicule
  if (a.lat != null && b.lat != null && a.lng != null && b.lng != null && a.is_off_spot && b.is_off_spot) {
    if (distance([a.lat, a.lng], [b.lat, b.lng]) > 25) return { score: 0, rule: null };
  }
  const s = sigScore(a.vehicle_sig, b.vehicle_sig);
  if (s == null) return { score: 0, rule: null };
  return { score: s, rule: "empreinte" };
}

function positionKey(o: Observation, spotKind: Map<ID, Spot["kind"]>): { key: string; kind: Session["kind"] } {
  if (o.status === "hors_case" || o.is_off_spot) return { key: `hc:${o.section_id ?? o.spot_id ?? "libre"}`, kind: "hors_case" };
  const sid = o.spot_id ?? "";
  if (spotKind.get(sid) === "section_non_materialisee") return { key: sid, kind: "section" };
  return { key: `${sid}:${o.slot ?? "A"}`, kind: "place" };
}

class UnionFind {
  parent = new Map<ID, ID>();
  find(x: ID): ID {
    let p = this.parent.get(x) ?? x;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }
  union(a: ID, b: ID) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

/** Dédoublonne : une seule observation par (place, créneau, passage) — la plus récente. */
export function latestObservations(obs: Observation[], spots: Spot[]): Observation[] {
  const kind = new Map(spots.map((s) => [s.id, s.kind] as const));
  const keep = new Map<string, Observation>();
  const multi: Observation[] = [];
  for (const o of obs) {
    if (o.deleted) continue;
    const isSection = o.spot_id && kind.get(o.spot_id) === "section_non_materialisee";
    if (o.status === "hors_case" || o.is_off_spot || isSection) {
      multi.push(o);
      continue;
    }
    const k = `${o.circuit_id}|${o.spot_id}|${o.slot ?? "A"}|${o.pass_number}`;
    const prev = keep.get(k);
    if (!prev || prev.updated_at < o.updated_at) keep.set(k, o);
  }
  return [...keep.values(), ...multi];
}

export function matchObservations(
  campaign: Pick<Campaign, "passes">,
  spots: Spot[],
  observations: Observation[],
  decisionsList: MatchDecision[] = [],
): MatchResult {
  const passes = campaign.passes;
  const passIndex = new Map(passes.map((p, i) => [p.number, i] as const));
  const spotKind = new Map(spots.map((s) => [s.id, s.kind] as const));
  const decisions = new Map(decisionsList.filter((d) => !d.deleted).map((d) => [`${d.obs_a}|${d.obs_b}`, d] as const));
  const obs = latestObservations(observations, spots).filter((o) => passIndex.has(o.pass_number));

  // positions → passage → observations
  const groups = new Map<string, { kind: Session["kind"]; byPass: Map<number, Observation[]> }>();
  for (const o of obs) {
    const { key, kind } = positionKey(o, spotKind);
    if (!groups.has(key)) groups.set(key, { kind, byPass: new Map() });
    const g = groups.get(key)!;
    if (!g.byPass.has(o.pass_number)) g.byPass.set(o.pass_number, []);
    g.byPass.get(o.pass_number)!.push(o);
  }

  const uf = new UnionFind();
  const links: Link[] = [];
  const ambiguities: Ambiguity[] = [];
  const vehicleObs: Observation[] = [];

  for (const [key, g] of groups) {
    const singleSlot = g.kind === "place";
    const nums = [...g.byPass.keys()].sort((x, y) => passIndex.get(x)! - passIndex.get(y)!);
    for (const n of nums) {
      const list = g.byPass.get(n)!.filter(isVehicle);
      list.sort((x, y) => (x.order_in_section ?? 0) - (y.order_in_section ?? 0));
      vehicleObs.push(...list);
    }
    for (let k = 1; k < nums.length; k++) {
      const prevN = nums[k - 1];
      const curN = nums[k];
      if (passIndex.get(curN)! - passIndex.get(prevN)! !== 1) continue; // passage manquant : pas de continuité
      const prev = g.byPass.get(prevN)!.filter(isVehicle);
      const cur = g.byPass.get(curN)!.filter(isVehicle);
      if (!prev.length || !cur.length) continue;
      const cands: { a: Observation; b: Observation; s: PairScore; ord: number }[] = [];
      for (const a of prev)
        for (const b of cur) {
          const s = pairScore(a, b, decisions, singleSlot && prev.length === 1);
          cands.push({ a, b, s, ord: Math.abs((a.order_in_section ?? 0) - (b.order_in_section ?? 0)) });
        }
      cands.sort((x, y) => y.s.score - x.s.score || x.ord - y.ord);
      const usedA = new Set<ID>();
      const usedB = new Set<ID>();
      for (const c of cands) {
        if (c.s.score < MERGE_THRESHOLD || !c.s.rule) continue;
        if (usedA.has(c.a.id) || usedB.has(c.b.id)) continue;
        usedA.add(c.a.id);
        usedB.add(c.b.id);
        uf.union(c.a.id, c.b.id);
        links.push({ from: c.a.id, to: c.b.id, rule: c.s.rule, score: c.s.score });
      }
      for (const c of cands) {
        if (c.s.score >= AMBIGUOUS_MIN && c.s.score < MERGE_THRESHOLD && !usedA.has(c.a.id) && !usedB.has(c.b.id)) {
          ambiguities.push({ a: c.a, b: c.b, score: c.s.score, key });
        }
      }
    }

    // Règle 4 — ILLISIBLE encadré par le même véhicule (positions à un seul véhicule)
    if (singleSlot) {
      for (let k = 1; k < nums.length - 1; k++) {
        const [pN, cN, nN] = [nums[k - 1], nums[k], nums[k + 1]];
        if (passIndex.get(cN)! - passIndex.get(pN)! !== 1 || passIndex.get(nN)! - passIndex.get(cN)! !== 1) continue;
        const p = g.byPass.get(pN)!.find(isVehicle);
        const c = g.byPass.get(cN)!.find(isVehicle);
        const nx = g.byPass.get(nN)!.find(isVehicle);
        if (!p || !c || !nx || !c.illegible || p.illegible) continue;
        if (decisions.get(`${p.id}|${c.id}`)?.decision === "separer") continue;
        // le véhicule vu en t+1 est-il le même que celui vu en t−1 (preuve par fragment ou empreinte) ?
        const direct = pairScore(p, { ...nx, is_same_vehicle: false }, decisions, false);
        if (direct.score >= MERGE_THRESHOLD && direct.rule) {
          if (uf.find(p.id) !== uf.find(c.id)) {
            uf.union(p.id, c.id);
            links.push({ from: p.id, to: c.id, rule: "illisible", score: direct.score });
          }
          if (uf.find(c.id) !== uf.find(nx.id)) {
            uf.union(c.id, nx.id);
            links.push({ from: c.id, to: nx.id, rule: "illisible", score: direct.score });
          }
        }
      }
    }
  }

  // Sessions
  const day = dayPasses(passes);
  const firstDay = day[0]?.number;
  const lastDay = day[day.length - 1]?.number;
  const step = stepOf(passes);
  const hourOf = new Map(passes.map((p) => [p.number, p.hour] as const));
  const nightNums = new Set(passes.filter((p) => p.night).map((p) => p.number));

  const bySession = new Map<ID, Observation[]>();
  for (const o of vehicleObs) {
    const r = uf.find(o.id);
    if (!bySession.has(r)) bySession.set(r, []);
    bySession.get(r)!.push(o);
  }
  const linkByTo = new Map<ID, Link[]>();
  for (const l of links) {
    const r = uf.find(l.to);
    if (!linkByTo.has(r)) linkByTo.set(r, []);
    linkByTo.get(r)!.push(l);
  }

  const sessions: Session[] = [];
  const byObs = new Map<ID, Session>();
  for (const [root, list] of bySession) {
    list.sort((x, y) => passIndex.get(x.pass_number)! - passIndex.get(y.pass_number)!);
    const first = list[0];
    const { key, kind } = positionKey(first, spotKind);
    const nums = list.map((o) => o.pass_number);
    const dayNums = nums.filter((n) => !nightNums.has(n));
    const withFrag = list.find((o) => !o.illegible && o.plate_fragment);
    const withSig = list.find((o) => !o.illegible && o.vehicle_sig && (o.vehicle_sig.type || o.vehicle_sig.couleur));
    const illegibleOnly = list.every((o) => o.illegible);
    const label = withFrag?.plate_fragment ?? (withSig ? sigLabel(withSig.vehicle_sig) : illegibleOnly ? ILLEGIBLE : "?");
    const fd = dayNums.length ? hm2min(hourOf.get(dayNums[0])!) : 0;
    const ld = dayNums.length ? hm2min(hourOf.get(dayNums[dayNums.length - 1])!) : 0;
    const s: Session = {
      id: first.id,
      key,
      kind,
      spot_id: kind === "hors_case" ? (first.section_id ?? first.spot_id ?? null) : first.spot_id,
      obs: list,
      passes: nums,
      first: nums[0],
      last: nums[nums.length - 1],
      label,
      sig: withSig?.vehicle_sig ?? null,
      fragment: withFrag?.plate_fragment ?? null,
      illegibleOnly,
      excludeFromDurations: illegibleOnly && list.length === 1,
      durationMin: dayNums.length ? ld - fd + step : 0,
      resident: nums.some((n) => nightNums.has(n) || n === firstDay || n === lastDay),
      links: linkByTo.get(root) ?? [],
    };
    sessions.push(s);
    for (const o of list) byObs.set(o.id, s);
  }
  sessions.sort((a, b) => a.key.localeCompare(b.key) || passIndex.get(a.first)! - passIndex.get(b.first)!);

  // ambiguïtés non résolues uniquement (les deux observations ne sont pas déjà dans la même session)
  const pending = ambiguities.filter((x) => byObs.get(x.a.id) !== byObs.get(x.b.id));
  return { sessions, byObs, ambiguities: pending, links };
}

export const passHourMap = (passes: PassDef[]) => new Map(passes.map((p) => [p.number, p.hour] as const));
