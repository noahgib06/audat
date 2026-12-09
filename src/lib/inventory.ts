import { bearing, centroid, destination, distance, fromLocal, lineLength, ll2lnglat, lnglat2ll, nearestOnLine, rectangle, sectionCapacity, toLocal, type LatLng } from "./geo";
import { REGULATIONS } from "./labels";
import type { ID, LineString, LngLat, NumberingConfig, Orientation, Polygon, Regulation, Spot, Troncon } from "../types";

/**
 * Opérations d'édition de l'inventaire (EPIC 2) : création de places et de sections, déplacement, rotation,
 * numérotation sans collision (US-14), ordre le long de la rue, conversion des entités importées (US-15).
 */

export const DEFAULT_NUMBERING: NumberingConfig = { placePrefix: "P", sectionPrefix: "S", start: 1, step: 1, digits: 2, parity: "none" };

/** Dimensions usuelles d'une place (m) : grand côté × largeur, selon l'implantation. */
export const DIMENSIONS: Record<Orientation, { length: number; width: number }> = {
  creneau: { length: 5.0, width: 2.2 },
  bataille: { length: 5.0, width: 2.5 },
  epi45: { length: 5.0, width: 2.5 },
  "epi-45": { length: 5.0, width: 2.5 },
};

export const isSection = (s: Pick<Spot, "kind">) => s.kind === "section_non_materialisee";

/* ---------------- Création ---------------- */

export function makePlace(o: {
  id: ID;
  campaign_id: ID;
  code: string;
  center: LatLng;
  heading: number;
  orientation: Orientation;
  regulation: Regulation;
  source?: Spot["source"];
  length?: number;
  width?: number;
  extra?: Partial<Spot>;
}): Spot {
  const d = DIMENSIONS[o.orientation];
  const length = o.length ?? d.length;
  const width = o.width ?? d.width;
  const heading = norm(o.heading);
  return {
    id: o.id,
    campaign_id: o.campaign_id,
    updated_at: new Date().toISOString(),
    code: o.code,
    kind: "place",
    geom: rectangle(o.center, heading, length, width),
    center: o.center,
    heading,
    orientation: o.orientation,
    length_m: length,
    width_m: width,
    capacity: 1,
    regulation: o.regulation,
    verification: "a_verifier",
    source: o.source ?? "manuel",
    ...o.extra,
  };
}

export function makeSection(o: { id: ID; campaign_id: ID; code: string; points: LatLng[]; regulation: Regulation; capacityOverride?: number | null; extra?: Partial<Spot> }): Spot {
  const geom: LineString = { type: "LineString", coordinates: o.points.map(ll2lnglat) };
  const len = lineLength(geom);
  return {
    id: o.id,
    campaign_id: o.campaign_id,
    updated_at: new Date().toISOString(),
    code: o.code,
    kind: "section_non_materialisee",
    geom,
    center: centroid(geom),
    heading: o.points.length > 1 ? bearing(o.points[0], o.points[o.points.length - 1]) : 0,
    orientation: "creneau",
    length_m: Math.round(len * 100) / 100,
    width_m: 2.2,
    capacity: sectionCapacity(len),
    capacity_override: o.capacityOverride ?? null,
    regulation: o.regulation,
    verification: "a_verifier",
    source: "manuel",
    ...o.extra,
  };
}

/** Recalcule la géométrie d'une section après modification de son tracé (longueur, capacité théorique). */
export function withSectionGeom(s: Spot, coords: LngLat[]): Spot {
  const geom: LineString = { type: "LineString", coordinates: coords };
  const len = lineLength(geom);
  return { ...s, geom, center: centroid(geom), length_m: Math.round(len * 100) / 100, capacity: sectionCapacity(len) };
}

/* ---------------- Transformations ---------------- */

const norm = (h: number) => ((h % 360) + 360) % 360;

/** Translation d'une place ou d'une section (décalage en degrés, valable à l'échelle de la rue). */
export function translateSpot(s: Spot, dLat: number, dLng: number): Spot {
  const mv = ([x, y]: LngLat): LngLat => [x + dLng, y + dLat];
  const center: LatLng = [s.center[0] + dLat, s.center[1] + dLng];
  if (s.geom.type === "Polygon") return { ...s, center, geom: { type: "Polygon", coordinates: s.geom.coordinates.map((r) => r.map(mv)) } };
  return { ...s, center, geom: { type: "LineString", coordinates: s.geom.coordinates.map(mv) } };
}

/** Décalage métrique (nord, est). */
export function nudgeSpot(s: Spot, north: number, east: number): Spot {
  const p = fromLocal([east, north], s.center);
  return translateSpot(s, p[0] - s.center[0], p[1] - s.center[1]);
}

/** Rotation autour d'un pivot (par défaut le centre de l'objet), sens horaire en degrés. */
export function rotateSpot(s: Spot, delta: number, pivot: LatLng = s.center): Spot {
  const rot = (p: LatLng): LatLng => {
    const [x, y] = toLocal(p, pivot);
    const t = (delta * Math.PI) / 180;
    return fromLocal([x * Math.cos(t) + y * Math.sin(t), -x * Math.sin(t) + y * Math.cos(t)], pivot);
  };
  const center = rot(s.center);
  const heading = norm(s.heading + delta);
  if (s.geom.type === "Polygon") return { ...s, center, heading, geom: rectangle(center, heading, s.length_m, s.width_m) };
  return withSectionGeom({ ...s, heading }, s.geom.coordinates.map((c) => ll2lnglat(rot(lnglat2ll(c)))));
}

export function setHeading(s: Spot, heading: number): Spot {
  return rotateSpot(s, norm(heading) - s.heading);
}

/** Cotes relevées (US-12) : la géométrie de la place suit la longueur et la largeur saisies. */
export function resizePlace(s: Spot, length: number, width: number): Spot {
  if (s.geom.type !== "Polygon" || !(length > 0) || !(width > 0)) return { ...s, length_m: length, width_m: width };
  return { ...s, length_m: length, width_m: width, geom: rectangle(s.center, s.heading, length, width) };
}

/** Copies en série d'une place le long de sa rangée (US-10 « dupliquer en série »). */
export function seriesAxis(s: Spot): number {
  const angle = s.orientation === "bataille" ? 90 : s.orientation === "epi45" ? 45 : s.orientation === "epi-45" ? -45 : 0;
  return norm(s.heading - angle);
}

export function duplicateSeries(s: Spot, n: number, pitch: number, nextIds: () => { id: ID; code: string }): Spot[] {
  const axis = seriesAxis(s);
  const out: Spot[] = [];
  for (let i = 1; i <= n; i++) {
    const c = destination(s.center, axis, i * pitch);
    const { id, code } = nextIds();
    out.push({ ...translateSpot(s, c[0] - s.center[0], c[1] - s.center[1]), id, code, verification: "a_verifier", source: "manuel", confidence: null, row_id: s.row_id ?? null });
  }
  return out;
}

/* ---------------- Numérotation (US-14) ---------------- */

export const formatCode = (prefix: string, n: number, digits: number) => `${prefix}${String(n).padStart(Math.max(1, digits), "0")}`;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Plus grand numéro déjà attribué pour un préfixe. */
export function maxNumber(codes: Iterable<string>, prefix: string): number {
  const re = new RegExp(`^${esc(prefix)}(\\d+)$`);
  let m = 0;
  for (const c of codes) {
    const r = re.exec(c);
    if (r) m = Math.max(m, Number(r[1]));
  }
  return m;
}

/** Générateur de codes libres à la suite des existants : aucune collision possible dans la campagne. */
export function codeAllocator(existing: Iterable<string>, cfg: NumberingConfig) {
  const used = new Set(existing);
  const counters = new Map<string, number>();
  return (kind: Spot["kind"]) => {
    const prefix = kind === "section_non_materialisee" ? cfg.sectionPrefix : cfg.placePrefix;
    let n = counters.get(prefix) ?? Math.max(cfg.start - 1, maxNumber(used, prefix));
    let code: string;
    do {
      n += 1;
      code = formatCode(prefix, n, cfg.digits);
    } while (used.has(code));
    counters.set(prefix, n);
    used.add(code);
    return code;
  };
}

/** Suite de numéros selon le pas et la parité (côté pair / impair de la chaussée). */
export function numberSequence(cfg: NumberingConfig, count: number): number[] {
  let n = Math.max(0, Math.floor(cfg.start));
  let step = Math.max(1, Math.floor(cfg.step));
  if (cfg.parity !== "none") {
    const want = cfg.parity === "pair" ? 0 : 1;
    if (n % 2 !== want) n += 1;
    if (step % 2) step += 1;
  }
  return Array.from({ length: count }, (_, i) => n + i * step);
}

/**
 * Renumérote des objets ordonnés. Les codes des objets non concernés sont réservés : un numéro déjà pris
 * est sauté, ce qui garantit l'unicité de `place_code` dans la campagne.
 */
export function renumber(ordered: Spot[], others: Spot[], cfg: NumberingConfig): { codes: Map<ID, string>; skipped: number } {
  const reserved = new Set(others.map((s) => s.code));
  const codes = new Map<ID, string>();
  let skipped = 0;
  for (const kind of ["place", "section_non_materialisee"] as const) {
    const list = ordered.filter((s) => s.kind === kind);
    const prefix = kind === "place" ? cfg.placePrefix : cfg.sectionPrefix;
    const seq = numberSequence(cfg, list.length * 3 + 10);
    let k = 0;
    for (const s of list) {
      let code = formatCode(prefix, seq[k++], cfg.digits);
      while (reserved.has(code) && k < seq.length) {
        skipped++;
        code = formatCode(prefix, seq[k++], cfg.digits);
      }
      reserved.add(code);
      codes.set(s.id, code);
    }
  }
  return { codes, skipped };
}

/** Ordonne des places le long de leur axe principal (projection sur la droite des extrêmes). */
export function orderAlong(spots: Spot[]): Spot[] {
  if (spots.length < 3) return [...spots].sort((a, b) => (a.sort_key ?? 0) - (b.sort_key ?? 0) || a.code.localeCompare(b.code, "fr", { numeric: true }));
  let best: [Spot, Spot] = [spots[0], spots[1]];
  let bd = -1;
  for (const a of spots)
    for (const c of spots) {
      const d = distance(a.center, c.center);
      if (d > bd) {
        bd = d;
        best = [a, c];
      }
    }
  const line: LngLat[] = [ll2lnglat(best[0].center), ll2lnglat(best[1].center)];
  return [...spots].sort((a, b) => nearestOnLine(a.center, line).along - nearestOnLine(b.center, line).along);
}

/** Ordre de numérotation : par tronçon (ordre des codes), puis par projection sur l'axe du tronçon dans son sens de tracé. */
export function orderForNumbering(spots: Spot[], troncons: Troncon[]): Spot[] {
  const byT = new Map<string, Spot[]>();
  for (const s of spots) {
    const k = s.troncon_id ?? "";
    byT.set(k, [...(byT.get(k) ?? []), s]);
  }
  const ts = [...troncons].sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }));
  const out: Spot[] = [];
  for (const t of ts) {
    const list = byT.get(t.id);
    if (!list) continue;
    out.push(...[...list].sort((a, b) => nearestOnLine(a.center, t.geom.coordinates).along - nearestOnLine(b.center, t.geom.coordinates).along));
    byT.delete(t.id);
  }
  for (const list of byT.values()) out.push(...orderAlong(list));
  return out;
}

/* ---------------- Import SIG (US-15) ---------------- */

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Rapproche un libellé de réglementation quelconque de la nomenclature interne. */
export function mapRegulation(raw: unknown): Regulation | null {
  if (raw == null || raw === "") return null;
  const v = fold(String(raw));
  const exact = REGULATIONS.find((r) => r.id === v || fold(r.code) === v || fold(r.label) === v);
  if (exact) return exact.id;
  const rules: [RegExp, Regulation][] = [
    [/livr|\bzl\b/, "livraison"],
    [/taxi/, "taxi"],
    [/pmr|gig|gic|handi/, "pmr"],
    [/irve|recharge|electr/, "irve"],
    [/autopart|partage/, "autopartage"],
    [/2rm|moto|deux.?roues/, "deux_roues"],
    [/police|admin|service/, "police"],
    [/bus/, "interdit_arret_bus"],
    [/pieton/, "interdit_passage_pieton"],
    [/bateau|charreti/, "interdit_bateau"],
    [/trottoir/, "interdit_trottoir"],
    [/matin|apres.?midi/, "zone_matin_apres_midi"],
    [/bleu|disque/, "zone_bleue"],
    [/resid/, "payant_mixte_residentiel"],
    [/longue/, "payant_longue_duree"],
    [/payant|horodat|rotat|courte/, "payant_rotatif"],
    [/gratuit|libre/, "gratuit"],
  ];
  return rules.find(([re]) => re.test(v))?.[1] ?? null;
}

export interface ImportFields {
  code?: string;
  capacity?: string;
  regulation?: string;
  street?: string;
}

export function guessStreetField(props: string[]): string | undefined {
  return props.find((p) => ["nom_voie", "voie", "rue", "street", "adresse", "nom_rue", "libelle_voie"].includes(p.toLowerCase()));
}

/** Convertit une entité GeoJSON (WGS84) en place ou section ; renvoie null si la géométrie n'est pas exploitable. */
export function spotFromFeature(
  f: { geometry: any; properties?: Record<string, unknown> | null },
  fields: ImportFields,
  base: { id: ID; campaign_id: ID; code: string; regulation: Regulation },
): Spot | null {
  let g = f.geometry;
  if (!g) return null;
  if (g.type === "MultiPolygon") g = { type: "Polygon", coordinates: g.coordinates[0] };
  if (g.type === "MultiLineString") g = { type: "LineString", coordinates: g.coordinates[0] };
  if (g.type === "MultiPoint") g = { type: "Point", coordinates: g.coordinates[0] };
  const p = f.properties ?? {};
  const regulation = (fields.regulation && mapRegulation(p[fields.regulation])) || base.regulation;
  const street = fields.street && p[fields.street] != null ? String(p[fields.street]) : null;
  const capRaw = fields.capacity ? Number(p[fields.capacity]) : NaN;
  const extra: Partial<Spot> = { source: "import", verification: "valide", street };
  if (g.type === "Point") {
    return makePlace({ ...base, center: lnglat2ll(g.coordinates), heading: 0, orientation: "creneau", regulation, source: "import", extra });
  }
  if (g.type === "LineString" && g.coordinates.length >= 2) {
    const s = makeSection({ ...base, points: g.coordinates.map((c: LngLat) => lnglat2ll(c)), regulation, extra });
    if (Number.isFinite(capRaw) && capRaw > 0 && capRaw !== s.capacity) s.capacity_override = Math.round(capRaw);
    return s;
  }
  if (g.type === "Polygon" && g.coordinates[0]?.length >= 4) {
    const ring: LatLng[] = g.coordinates[0].map((c: LngLat) => lnglat2ll(c));
    const edges = ring.slice(0, -1).map((a, i) => ({ len: distance(a, ring[i + 1]), dir: bearing(a, ring[i + 1]) }));
    const longest = edges.reduce((m, e) => (e.len > m.len ? e : m), edges[0]);
    const shortest = edges.reduce((m, e) => (e.len < m.len ? e : m), edges[0]);
    const center = centroid({ type: "Polygon", coordinates: g.coordinates });
    // Grande emprise (> 2 places) : on la traite comme une section sans marquage le long de son grand côté.
    if (Number.isFinite(capRaw) && capRaw > 1) {
      const a = destination(center, longest.dir + 180, longest.len / 2);
      const b = destination(center, longest.dir, longest.len / 2);
      const s = makeSection({ ...base, points: [a, b], regulation, extra });
      s.capacity_override = Math.round(capRaw);
      return s;
    }
    const geom: Polygon = { type: "Polygon", coordinates: g.coordinates };
    return {
      ...makePlace({ ...base, center, heading: norm(longest.dir), orientation: "creneau", regulation, source: "import", length: round2(longest.len), width: round2(shortest.len), extra }),
      geom,
    };
  }
  return null;
}

const round2 = (v: number) => Math.round(v * 100) / 100;
