import type {
  Campaign,
  CampaignBundle,
  Circuit,
  ID,
  LineString,
  Observation,
  PaperSheet,
  PassRun,
  RespectIndex,
  Polygon,
  Sector,
  Spot,
  Troncon,
  VehicleColor,
  VehicleSig,
  VehicleType,
} from "../types";
import { bearing, destination, distance, ll2lnglat, polygonAreaHa, rectangle, type LatLng } from "./geo";
import { CIRCUIT_COLORS, regulationOf } from "./labels";
import { generatePasses, hm2min } from "./schedule";

/**
 * Scénario « Démo jury » (US-74) — Toulon centre, contre-allée des Allées Amiral Courbet (≈ 43,1240 / 5,9275),
 * calé sur l'orthophoto IGN : rangée en épi côté nord-est (circuit A) et stationnement en créneau côté sud-ouest
 * (circuit B, avec une section non matérialisée sous les arbres). Toutes les plaques sont fictives.
 */
export const DEMO_JURY_ID = "demo-jury";
export const DEMO_DAY_ID = "demo-journee";
export const DEMO_DAY_T1_ID = "demo-journee-t1";

type V = { frag: string; type: VehicleType; couleur: VehicleColor; modele?: string };

const v = (frag: string, type: VehicleType, couleur: VehicleColor, modele?: string): V => ({ frag, type, couleur, modele });

/** Véhicules par place et par passage (null = libre). Sections : liste. Fragments fictifs. */
export const JURY_TRUTH: Record<string, (V | null | V[])[]> = {
  // Circuit A — aucune rotation entre 07 h et 08 h (« voitures-ventouses »), changement en P01 à 09 h
  P01: [v("AB-123", "citadine", "gris_argent", "Renault Clio / Peugeot 208"), v("AB-123", "citadine", "gris_argent", "Renault Clio / Peugeot 208"), v("EF-456", "berline_break", "blanc")],
  P02: [null, null, null],
  P03: [v("CD-287", "berline_break", "noir"), v("CD-287", "berline_break", "noir"), v("CD-287", "berline_break", "noir")],
  P04: [v("GH-512", "suv_4x4", "blanc"), v("GH-512", "suv_4x4", "blanc"), v("GH-512", "suv_4x4", "blanc")],
  P05: [v("JK-034", "citadine", "rouge"), v("JK-034", "citadine", "rouge"), v("JK-034", "citadine", "rouge")],
  P06: [null, null, null],
  P07: [v("LM-778", "utilitaire_fourgon", "blanc"), v("LM-778", "utilitaire_fourgon", "blanc"), v("LM-778", "utilitaire_fourgon", "blanc")],
  P08: [v("NP-219", "monospace_ludospace", "bleu"), v("NP-219", "monospace_ludospace", "bleu"), v("NP-219", "monospace_ludospace", "bleu")],
  P09: [v("QR-645", "citadine", "blanc"), v("QR-645", "citadine", "blanc"), v("QR-645", "citadine", "blanc")],
  P10: [v("ST-903", "berline_break", "gris_argent"), v("ST-903", "berline_break", "gris_argent"), v("ST-903", "berline_break", "gris_argent")],
  // Circuit B — 6 véhicules renouvelés entre 07 h et 08 h, occupation inchangée
  P11: [v("UV-311", "citadine", "noir"), v("MN-415", "berline_break", "blanc"), v("MN-415", "berline_break", "blanc")],
  P12: [v("WX-450", "suv_4x4", "gris_argent"), v("WX-450", "suv_4x4", "gris_argent"), v("KL-208", "suv_4x4", "rouge")],
  P13: [null, null, null],
  P14: [v("YZ-127", "citadine", "blanc"), v("PQ-382", "suv_4x4", "noir"), v("PQ-382", "suv_4x4", "noir")],
  P15: [v("BC-864", "berline_break", "bleu"), v("RS-529", "citadine", "rouge"), v("RS-529", "citadine", "rouge")],
  P16: [v("DF-592", "utilitaire_fourgon", "blanc"), v("TV-640", "citadine", "gris_argent"), v("TV-640", "citadine", "gris_argent")],
  S01: [
    [v("GJ-238", "citadine", "vert"), v("HK-706", "monospace_ludospace", "gris_argent")],
    [v("XY-153", "utilitaire_fourgon", "jaune_orange"), v("ZA-971", "citadine", "bleu")],
    [v("XY-153", "utilitaire_fourgon", "jaune_orange"), v("BD-317", "citadine", "blanc")],
  ],
};

/** Hors-case à ajouter au passage joué en direct (double file devant P05). */
export const JURY_OFFSPOT = { near: "P05", frag: "FG-660", type: "utilitaire_fourgon" as VehicleType, couleur: "blanc" as VehicleColor, infraction: "df" as const };

const ROW1_START: LatLng = [43.1240937, 5.9274204]; // centre de P01
const ROW1_END: LatLng = [43.123964, 5.9277188]; // centre de P10
const ROW2_START: LatLng = [43.1239983, 5.9274137]; // centre de P11
const ROW2_DIR = bearing([43.1239983, 5.9274137], [43.1238989, 5.9276448]);

function stamp(base: string, hm: string, sec: number): string {
  const [y, m, d] = base.split("-").map(Number);
  const t = new Date(y, m - 1, d, 0, 0, 0);
  t.setSeconds(hm2min(hm) * 60 + sec);
  return t.toISOString();
}

function today(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Petit générateur pseudo-aléatoire déterministe (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function baseCampaign(id: string, now: string, patch: Partial<Campaign>): Campaign {
  const c: Campaign = {
    id,
    campaign_id: id,
    updated_at: now,
    created_at: now,
    study_id: id.toUpperCase(),
    name: "",
    commune: "Toulon",
    insee: "83137",
    client: "Démonstration (fictif)",
    operator: "Équipe hackathon",
    date_start: today(),
    date_end: today(),
    status: "terrain",
    protocols: ["occupation_rotation", "inventaire"],
    perimeter: null,
    area_ha: null,
    buffer_m: 250,
    schedule: { start: "07:00", end: "09:00", stepMin: 60, night: false, lunchBreak: false, maxLoopMin: 60 },
    passes: [],
    id_mode: "HYBRID",
    fragment_rule: "first5",
    fiche: { position: "IH", densiteCommerciale: "D", activites: ["M"], generateurs: ["Gare"], population: 180000, notes: "Centre ancien, commerces de proximité" },
    events: [],
    center: [43.124, 5.9277],
    zoom: 19,
    numbering: { placePrefix: "P", sectionPrefix: "S", start: 1, step: 1, digits: 2, parity: "none" },
    ...patch,
  };
  c.passes = generatePasses(c.schedule);
  return c;
}

function makePlace(cid: ID, code: string, center: LatLng, heading: number, orientation: Spot["orientation"], now: string, extra: Partial<Spot>): Spot {
  return {
    id: `${cid}:spot:${code}`,
    campaign_id: cid,
    updated_at: now,
    code,
    kind: "place",
    geom: rectangle(center, heading, 5.0, 2.3),
    center,
    heading,
    orientation,
    length_m: 5.0,
    width_m: 2.3,
    capacity: 1,
    regulation: "payant_rotatif",
    verification: "valide",
    source: "demo",
    ...extra,
  };
}

export function buildJuryDemo(nowIso = new Date().toISOString()): CampaignBundle {
  const cid = DEMO_JURY_ID;
  const day = today();
  const axis1 = bearing(ROW1_START, ROW1_END);
  const len1 = distance(ROW1_START, ROW1_END);
  const spots: Spot[] = [];
  for (let i = 0; i < 10; i++) {
    const code = `P${String(i + 1).padStart(2, "0")}`;
    const c = destination(ROW1_START, axis1, (len1 / 9) * i);
    spots.push(
      makePlace(cid, code, c, (axis1 + 45) % 360, "epi45", nowIso, {
        troncon_id: `${cid}:tr:T01`,
        sector_id: `${cid}:sec:S1`,
        side: "pair",
        street: "Allées Amiral Courbet (contre-allée)",
        sort_key: i,
        occluded: i >= 8,
        verification: i >= 8 ? "a_verifier" : "verifie_terrain",
        confidence: i >= 8 ? 0.62 : 0.93,
        row_id: `${cid}:row:1`,
      }),
    );
  }
  for (let i = 0; i < 6; i++) {
    const code = `P${String(i + 11).padStart(2, "0")}`;
    const c = destination(ROW2_START, ROW2_DIR, 5.0 * i);
    spots.push(
      makePlace(cid, code, c, ROW2_DIR, "creneau", nowIso, {
        troncon_id: `${cid}:tr:T02`,
        sector_id: `${cid}:sec:S1`,
        side: "impair",
        street: "Allées Amiral Courbet (contre-allée)",
        sort_key: 10 + i,
        width_m: 2.2,
        geom: rectangle(c, ROW2_DIR, 5.0, 2.2),
        row_id: `${cid}:row:2`,
      }),
    );
  }
  const s0 = destination(ROW2_START, ROW2_DIR, 28.0);
  const s1 = destination(ROW2_START, ROW2_DIR, 48.0);
  const sMid = destination(ROW2_START, ROW2_DIR, 38.0);
  spots.push({
    id: `${cid}:spot:S01`,
    campaign_id: cid,
    updated_at: nowIso,
    code: "S01",
    kind: "section_non_materialisee",
    geom: { type: "LineString", coordinates: [ll2lnglat(s0), ll2lnglat(s1)] },
    center: sMid,
    heading: ROW2_DIR,
    orientation: "creneau",
    length_m: 20,
    width_m: 2.2,
    capacity: 4,
    regulation: "gratuit",
    verification: "verifie_terrain",
    source: "demo",
    occluded: true,
    troncon_id: `${cid}:tr:T02`,
    sector_id: `${cid}:sec:S1`,
    side: "impair",
    street: "Allées Amiral Courbet (contre-allée)",
    sort_key: 16,
    notes: "Section sans marquage sous les platanes — capacité estimée floor(20 m / 5,00 m) = 4",
  });

  const sectors: Sector[] = [{ id: `${cid}:sec:S1`, campaign_id: cid, updated_at: nowIso, code: "S1", name: "Centre ancien — Courbet" }];
  const troncons: Troncon[] = [
    {
      id: `${cid}:tr:T01`,
      campaign_id: cid,
      updated_at: nowIso,
      code: "T01",
      street: "Allées Amiral Courbet (contre-allée)",
      side: "pair",
      sector_id: `${cid}:sec:S1`,
      densite_commerciale: "D",
      geom: { type: "LineString", coordinates: [ll2lnglat(destination(ROW1_START, axis1 + 180, 3)), ll2lnglat(destination(ROW1_END, axis1, 3))] },
    },
    {
      id: `${cid}:tr:T02`,
      campaign_id: cid,
      updated_at: nowIso,
      code: "T02",
      street: "Allées Amiral Courbet (contre-allée)",
      side: "impair",
      sector_id: `${cid}:sec:S1`,
      densite_commerciale: "D",
      geom: { type: "LineString", coordinates: [ll2lnglat(destination(ROW2_START, ROW2_DIR + 180, 3)), ll2lnglat(s1)] },
    },
  ];
  const A: Circuit = {
    id: `${cid}:circ:A`,
    campaign_id: cid,
    updated_at: nowIso,
    code: "A",
    name: "Circuit A",
    color: CIRCUIT_COLORS[0],
    mode: "pied",
    spot_ids: spots.slice(0, 10).map((s) => s.id),
    surveyor: "Enquêteur 1",
  };
  const B: Circuit = {
    id: `${cid}:circ:B`,
    campaign_id: cid,
    updated_at: nowIso,
    code: "B",
    name: "Circuit B",
    color: CIRCUIT_COLORS[1],
    mode: "pied",
    spot_ids: spots.slice(10).map((s) => s.id),
    surveyor: "Enquêteur 2",
  };

  // Périmètre : enveloppe de la contre-allée avec marge
  const ring: LatLng[] = [
    destination(destination(ROW1_START, axis1 + 180, 25), axis1 - 90, 20),
    destination(destination(s1, ROW2_DIR, 25), axis1 - 90, 32),
    destination(destination(s1, ROW2_DIR, 25), axis1 + 90, 18),
    destination(destination(ROW2_START, axis1 + 180, 25), axis1 + 90, 18),
  ];
  const perimeter: Polygon = { type: "Polygon", coordinates: [[...ring.map(ll2lnglat), ll2lnglat(ring[0])]] };
  const campaign = baseCampaign(cid, nowIso, {
    name: "Démo jury — Toulon centre, contre-allée Courbet",
    study_id: "DEMO-TLN-JURY",
    perimeter,
    area_ha: polygonAreaHa(perimeter),
    center: [43.12397, 5.92762],
    demo: "jury",
  });

  // Observations des passages 1 (07 h) et 2 (08 h) ; le passage 3 (09 h) est joué en direct
  const observations: Observation[] = [];
  const passruns: PassRun[] = [];
  const startSec: Record<string, number[]> = { A: [3 * 60 + 30, 40], B: [2 * 60 + 5, 75] };
  const jitter = rng(7);
  for (const circuit of [A, B]) {
    for (const passIdx of [0, 1]) {
      const pass = campaign.passes[passIdx];
      let t = startSec[circuit.code][passIdx];
      const t0 = t;
      circuit.spot_ids.forEach((sid) => {
        const spot = spots.find((s) => s.id === sid)!;
        const truth = JURY_TRUTH[spot.code][passIdx];
        const prevTruth = passIdx > 0 ? JURY_TRUTH[spot.code][passIdx - 1] : null;
        const lane = spot.code <= "P10" ? (axis1 + 270) % 360 : (axis1 + 90) % 360;
        const gps = destination(destination(spot.center, (lane + 180) % 360, 4), jitter() * 360, jitter() * 1.5);
        const list = Array.isArray(truth) ? truth : truth ? [truth] : [];
        const prevList = Array.isArray(prevTruth) ? prevTruth : prevTruth ? [prevTruth] : [];
        if (!list.length) {
          t += 7;
          const o = obsRecord(cid, circuit.id, pass.number, pass.hour, stamp(day, pass.hour, t), spot.id, "libre", null, gps, nowIso);
          o.id = `${cid}:obs:${circuit.code}:${pass.number}:${spot.code}:L`;
          if (spot.kind === "section_non_materialisee") o.order_in_section = 0;
          observations.push(o);
          return;
        }
        list.forEach((veh, k) => {
          t += spot.kind === "section_non_materialisee" ? 6 : 9 + Math.round(jitter() * 4);
          const same = prevList.find((p) => p.frag === veh.frag);
          const o = obsRecord(cid, circuit.id, pass.number, pass.hour, stamp(day, pass.hour, t), spot.id, "occupee", veh, gps, nowIso);
          if (same) {
            o.is_same_vehicle = true;
            o.same_as_obs_id = `${cid}:obs:${circuit.code}:${pass.number - 1}:${spot.code}:${prevList.indexOf(same)}`;
            o.vehicle_sig = { ...o.vehicle_sig, source: "report" };
          }
          if (spot.kind === "section_non_materialisee") o.order_in_section = k + 1;
          o.id = `${cid}:obs:${circuit.code}:${pass.number}:${spot.code}:${k}`;
          observations.push(o);
        });
      });
      passruns.push({
        id: `${circuit.id}:${pass.number}`,
        campaign_id: cid,
        updated_at: nowIso,
        circuit_id: circuit.id,
        pass_number: pass.number,
        pass_hour: pass.hour,
        status: "termine",
        started_at: stamp(day, pass.hour, t0),
        ended_at: stamp(day, pass.hour, t + 6),
        current_index: circuit.spot_ids.length,
        surveyor: circuit.surveyor,
        duration_s: t + 6 - t0,
        device_id: "demo",
      });
    }
  }

  // Relevé papier d'exemple (US-76) : passage 2 du circuit A, avec une erreur de localisation et une de rapprochement
  const papers: PaperSheet[] = [
    {
      id: `${cid}:paper:A:2`,
      campaign_id: cid,
      updated_at: nowIso,
      circuit_id: A.id,
      pass_number: 2,
      field_seconds: 6 * 60 + 30,
      entry_seconds: 15 * 60,
      surveyor: "Relevé papier (exemple)",
      cells: {
        [`${cid}:spot:P01`]: "=",
        [`${cid}:spot:P02`]: "X",
        [`${cid}:spot:P03`]: "X",
        [`${cid}:spot:P04`]: "CD-28",
        [`${cid}:spot:P05`]: "=",
        [`${cid}:spot:P06`]: "X",
        [`${cid}:spot:P07`]: "LM-71",
        [`${cid}:spot:P08`]: "=",
        [`${cid}:spot:P09`]: "=",
        [`${cid}:spot:P10`]: "=",
      },
    },
  ];

  return { campaign, spots, troncons, sectors, circuits: [A, B], passruns, observations, decisions: [], papers, surveys: [] };
}

function obsRecord(cid: ID, circuitId: ID, pass: number, hour: string, at: string, spotId: ID, status: Observation["status"], veh: V | null, gps: LatLng, now: string): Observation {
  const sig: VehicleSig | null = veh ? { type: veh.type, couleur: veh.couleur, modele: veh.modele ?? null, confiance: 0.9, source: "manuel" } : null;
  return {
    id: `${cid}:obs:${circuitId}:${pass}:${spotId}:${status}`,
    campaign_id: cid,
    updated_at: now,
    circuit_id: circuitId,
    pass_number: pass,
    pass_hour: hour,
    observed_at: at,
    synced_at: now,
    spot_id: spotId,
    status,
    vehicle_sig: sig,
    plate_fragment: veh?.frag ?? null,
    lat: Math.round(gps[0] * 1e7) / 1e7,
    lng: Math.round(gps[1] * 1e7) / 1e7,
    accuracy: 5,
    input: "demo",
    surveyor: "démo",
  };
}

/* ======================================================================
 * Journée complète simulée (06 h – 20 h) pour le graphique des durées.
 * ====================================================================== */

interface StreetDef {
  code: string;
  street: string;
  start: LatLng;
  end: LatLng;
  side: "pair" | "impair";
  regulation: Spot["regulation"];
  densite: "A" | "B" | "C" | "D" | "E";
  sector: "S1" | "S2";
}

const DAY_STREETS: StreetDef[] = [
  { code: "T01", street: "Rue Jean Jaurès", start: [43.1245648, 5.9281007], end: [43.1248525, 5.9263752], side: "pair", regulation: "payant_rotatif", densite: "E", sector: "S1" },
  { code: "T02", street: "Rue Jean Jaurès", start: [43.1244839, 5.9286197], end: [43.1241731, 5.9305226], side: "impair", regulation: "payant_rotatif", densite: "E", sector: "S1" },
  { code: "T03", street: "Avenue Jean Moulin", start: [43.1245648, 5.9281007], end: [43.1256303, 5.9284739], side: "pair", regulation: "payant_mixte_residentiel", densite: "C", sector: "S2" },
  { code: "T04", street: "Rue Adolphe Guiol", start: [43.1243564, 5.9293725], end: [43.125452, 5.9297057], side: "impair", regulation: "gratuit", densite: "B", sector: "S2" },
  { code: "T05", street: "Rue Dugommier", start: [43.1255259, 5.9289904], end: [43.1244839, 5.9286197], side: "pair", regulation: "zone_bleue", densite: "D", sector: "S2" },
];

/** Rues dont la réglementation change entre T0 et T1 (démo avant / après, US-60). */
const T1_CORE = new Set(["T03", "T05"]);

/**
 * Journée type simulée. Variante « t1 » : relevé après passage de Jean Moulin et Dugommier en payant rotatif ;
 * les ventouses chassées du cœur se reportent sur les rues voisines (couronne).
 */
/** `weeksBack` : date la journée N semaines plus tôt (même jour de semaine, condition de comparabilité CERTU) — sert au T0 du scénario avant / après et à l'observatoire. */
export function buildDayDemo(nowIso = new Date().toISOString(), variant: "t0" | "t1" = "t0", opts: { weeksBack?: number } = {}): CampaignBundle {
  const t1 = variant === "t1";
  const cid = t1 ? DEMO_DAY_T1_ID : DEMO_DAY_ID;
  const day = today(-7 * (opts.weeksBack ?? 0));
  const rand = rng(t1 ? 2027 : 2026);
  const campaign = baseCampaign(cid, nowIso, {
    name: t1 ? "Démo — après passage en payant rotatif (T1, données simulées)" : "Démo — journée type 06 h–20 h (données simulées)",
    study_id: t1 ? "DEMO-TLN-JOURNEE-T1" : "DEMO-TLN-JOURNEE",
    parent_study_id: t1 ? "DEMO-TLN-JOURNEE" : null,
    date_start: day,
    date_end: day,
    schedule: { start: "06:00", end: "20:00", stepMin: 60, night: false, lunchBreak: false, maxLoopMin: 60 },
    center: [43.1248, 5.9284],
    zoom: 18,
    id_mode: "RGPD_VISUAL_ONLY",
    fragment_rule: "first4",
    protocols: ["occupation_rotation", "inventaire", "occupation_respect"],
    demo: "journee",
  });
  const passes = campaign.passes;
  const spots: Spot[] = [];
  const troncons: Troncon[] = [];
  let n = 1;
  for (const st of DAY_STREETS) {
    const axis = bearing(st.start, st.end);
    const len = distance(st.start, st.end);
    const off = st.side === "pair" ? axis - 90 : axis + 90;
    const a = destination(st.start, off, 4.5);
    const geom: LineString = { type: "LineString", coordinates: [ll2lnglat(a), ll2lnglat(destination(a, axis, len))] };
    troncons.push({ id: `${cid}:tr:${st.code}`, campaign_id: cid, updated_at: nowIso, code: st.code, street: st.street, side: st.side, geom, densite_commerciale: st.densite, sector_id: `${cid}:sec:${st.sector}` });
    const count = Math.floor((len - 10) / 5.0);
    for (let i = 0; i < count; i++) {
      const c = destination(a, axis, 5 + 5.0 * i + 2.5);
      const code = `P${String(n).padStart(3, "0")}`;
      spots.push(
        makePlace(cid, code, c, axis, "creneau", nowIso, {
          regulation: t1 && T1_CORE.has(st.code) ? "payant_rotatif" : st.regulation,
          troncon_id: `${cid}:tr:${st.code}`,
          street: st.street,
          side: st.side,
          sort_key: n,
          width_m: 2.2,
          geom: rectangle(c, axis, 5.0, 2.2),
        }),
      );
      n++;
    }
  }
  const circuits: Circuit[] = [];
  const chunk = Math.ceil(spots.length / 2);
  ["A", "B"].forEach((code, i) => {
    circuits.push({
      id: `${cid}:circ:${code}`,
      campaign_id: cid,
      updated_at: nowIso,
      code,
      name: `Circuit ${code}`,
      color: CIRCUIT_COLORS[i],
      mode: "pied",
      spot_ids: spots.slice(i * chunk, (i + 1) * chunk).map((s) => s.id),
    });
  });
  const circuitOf = new Map<ID, Circuit>();
  for (const c of circuits) for (const s of c.spot_ids) circuitOf.set(s, c);

  // Modèle de génération : profils d'usagers (résidents, actifs « ventouses », visiteurs) par régime
  const types: VehicleType[] = ["citadine", "citadine", "citadine", "berline_break", "suv_4x4", "utilitaire_fourgon", "monospace_ludospace"];
  const colors: VehicleColor[] = ["blanc", "noir", "gris_argent", "gris_argent", "bleu", "rouge", "vert", "jaune_orange", "marron_beige"];
  const P = passes.length; // 15
  const occupancy: (VehicleSig | null)[][] = spots.map(() => Array(P).fill(null));
  const sameAsPrev: boolean[][] = spots.map(() => Array(P).fill(false));
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  spots.forEach((spot, si) => {
    const reg = spot.regulation;
    const rotary = reg === "payant_rotatif";
    let t = 0;
    // résident de nuit présent au 1er passage ?
    const ringReport = t1 && !T1_CORE.has(spot.troncon_id?.split(":").pop() ?? "");
    const pResident = (rotary ? 0.35 : reg === "gratuit" ? 0.75 : 0.6) + (ringReport ? 0.1 : 0);
    const pVentouse = (rotary ? 0.03 : reg === "gratuit" ? 0.12 : 0.06) * (ringReport ? 3 : 1) + (ringReport ? 0.04 : 0);
    const put = (from: number, to: number) => {
      const sig: VehicleSig = { type: pick(types), couleur: pick(colors), confiance: 0.9, source: "manuel" };
      for (let k = from; k <= to && k < P; k++) {
        occupancy[si][k] = sig;
        sameAsPrev[si][k] = k > from;
      }
    };
    if (rand() < pVentouse) {
      put(0, P - 1);
      return;
    }
    if (rand() < pResident) {
      const leave = 1 + Math.floor(rand() * (rotary ? 3 : 5)); // départ entre 07 h et 11 h
      put(0, leave - 1);
      t = leave + (rand() < 0.5 ? 0 : 1);
    }
    while (t < P) {
      const hour = 6 + t;
      // probabilité d'arrivée selon l'heure (pointe 9–12 h, 14–18 h) et retour des résidents le soir
      const evening = hour >= 17;
      const pArr = evening ? 0.55 : hour < 8 ? 0.25 : 0.62;
      if (rand() < pArr) {
        let dur: number;
        if (evening && rand() < 0.65) dur = P - t; // résident qui rentre : reste jusqu'au dernier passage
        else {
          const r = rand();
          if (rotary) dur = r < 0.45 ? 1 : r < 0.75 ? 2 : r < 0.92 ? 3 + Math.floor(rand() * 2) : 5 + Math.floor(rand() * 4);
          else dur = r < 0.25 ? 1 : r < 0.45 ? 2 : r < 0.65 ? 3 + Math.floor(rand() * 2) : r < 0.88 ? 5 + Math.floor(rand() * 4) : 9 + Math.floor(rand() * 4);
        }
        put(t, Math.min(P - 1, t + dur - 1));
        t += dur + (rand() < 0.35 ? 1 : 0);
      } else t++;
    }
  });

  const observations: Observation[] = [];
  const passruns: PassRun[] = [];
  // Relevé occupation–respect sur les places payantes (US-44) : tirage séparé pour ne pas modifier le reste de la journée.
  // Après la réforme (T1), contrôle renforcé : davantage de véhicules en règle.
  const rr = rng(t1 ? 7 : 6);
  const RESPECT_P: [RespectIndex, number][] = t1
    ? [["b", 0.66], ["c", 0.08], ["d", 0.07], ["e", 0.09], ["f", 0.04], ["g", 0.06]]
    : [["b", 0.5], ["c", 0.08], ["d", 0.13], ["e", 0.21], ["f", 0.03], ["g", 0.05]];
  const respectOf = (s: Spot, occupied: boolean): RespectIndex | null => {
    if (regulationOf(s.regulation).family !== "payant") return null;
    if (!occupied) return "a";
    let r = rr();
    for (const [id, p] of RESPECT_P) if ((r -= p) < 0) return id;
    return "b";
  };
  for (const c of circuits) {
    passes.forEach((p, k) => {
      let sec = 60;
      c.spot_ids.forEach((sid) => {
        const si = spots.findIndex((s) => s.id === sid);
        const sig = occupancy[si][k];
        sec += 8 + Math.floor(rand() * 6);
        observations.push({
          id: `${cid}:obs:${c.code}:${p.number}:${spots[si].code}`,
          campaign_id: cid,
          updated_at: nowIso,
          circuit_id: c.id,
          pass_number: p.number,
          pass_hour: p.hour,
          observed_at: stamp(day, p.hour, sec),
          synced_at: nowIso,
          spot_id: sid,
          status: sig ? "occupee" : "libre",
          vehicle_sig: sig,
          is_same_vehicle: sig ? sameAsPrev[si][k] : false,
          respect: respectOf(spots[si], !!sig),
          input: "demo",
        });
      });
      passruns.push({
        id: `${c.id}:${p.number}`,
        campaign_id: cid,
        updated_at: nowIso,
        circuit_id: c.id,
        pass_number: p.number,
        pass_hour: p.hour,
        status: "termine",
        started_at: stamp(day, p.hour, 60),
        ended_at: stamp(day, p.hour, sec + 30),
        current_index: c.spot_ids.length,
        duration_s: sec - 30,
      });
    });
  }
  // un peu de stationnement illicite (hors case) aux heures de pointe
  passes.forEach((p, k) => {
    const nb = [9, 10, 11, 12, 16, 17, 18].includes(6 + k) ? 1 + Math.floor(rand() * 3) : Math.floor(rand() * 2);
    for (let i = 0; i < nb; i++) {
      const spot = spots[Math.floor(rand() * spots.length)];
      const g = destination(spot.center, spot.heading + 90, 2.5);
      observations.push({
        id: `${cid}:obs:HC:${p.number}:${i}`,
        campaign_id: cid,
        updated_at: nowIso,
        circuit_id: circuitOf.get(spot.id)!.id,
        pass_number: p.number,
        pass_hour: p.hour,
        observed_at: stamp(day, p.hour, 600 + i * 20),
        spot_id: null,
        section_id: spot.id,
        status: "hors_case",
        is_off_spot: true,
        infraction: pick(["df", "t", "ct", "pp", "zl"] as const),
        vehicle_sig: { type: pick(types), couleur: pick(colors), source: "manuel" },
        lat: g[0],
        lng: g[1],
        accuracy: 6,
        input: "demo",
      });
    }
  });
  const sectors: Sector[] = [
    { id: `${cid}:sec:S1`, campaign_id: cid, updated_at: nowIso, code: "S1", name: "Hypercentre" },
    { id: `${cid}:sec:S2`, campaign_id: cid, updated_at: nowIso, code: "S2", name: "Faubourg" },
  ];
  const ring: LatLng[] = [
    [43.1238, 5.9258],
    [43.1262, 5.9262],
    [43.1259, 5.9312],
    [43.1236, 5.9310],
  ];
  campaign.perimeter = { type: "Polygon", coordinates: [[...ring.map(ll2lnglat), ll2lnglat(ring[0])]] };
  // surface du périmètre relevé (densités) ; en T1, `perimeter` devient la zone d'intervention de la comparaison avant / après
  campaign.area_ha = polygonAreaHa(campaign.perimeter);
  if (t1) {
    // périmètre d'intervention = emprise des rues modifiées (marge 4 m) ; le reste forme la couronne tampon
    const core = spots.filter((sp) => T1_CORE.has(sp.troncon_id?.split(":").pop() ?? ""));
    const m = 0.00004;
    const la = core.map((sp) => sp.center[0]);
    const lo = core.map((sp) => sp.center[1]);
    const box: LatLng[] = [
      [Math.min(...la) - m, Math.min(...lo) - m],
      [Math.max(...la) + m, Math.min(...lo) - m],
      [Math.max(...la) + m, Math.max(...lo) + m],
      [Math.min(...la) - m, Math.max(...lo) + m],
    ];
    campaign.perimeter = { type: "Polygon", coordinates: [[...box.map(ll2lnglat), ll2lnglat(box[0])]] };
    campaign.buffer_m = 250;
    campaign.events = [{ id: `${cid}:ev:1`, at: stamp(day, "06:00", 0), kind: "evenement", code: "autre", text: "Jean Moulin et Dugommier passés en payant rotatif depuis T0" }];
  }
  return { campaign, spots, troncons, sectors, circuits, passruns, observations, decisions: [], papers: [], surveys: [] };
}
