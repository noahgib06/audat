import proj4 from "proj4";
import type { CampaignBundle, LineString, LngLat, Observation, Polygon, Spot } from "../types";
import { centroid, ll2lnglat } from "./geo";
import { obsIdentifier } from "./matching";

/** Exports / imports géographiques (US-15, US-53). EPSG:4326 par défaut, Lambert-93 (EPSG:2154) en option. */
proj4.defs(
  "EPSG:2154",
  "+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs",
);

export type Crs = "EPSG:4326" | "EPSG:2154";

export interface Feature<G = Polygon | LineString | { type: "Point"; coordinates: LngLat }> {
  type: "Feature";
  id?: string;
  geometry: G;
  properties: Record<string, unknown>;
}
export interface FeatureCollection {
  type: "FeatureCollection";
  name?: string;
  crs?: { type: "name"; properties: { name: string } };
  features: Feature[];
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

function reprojectCoord(c: LngLat, crs: Crs): LngLat {
  if (crs === "EPSG:4326") return [round(c[0], 7), round(c[1], 7)];
  const [x, y] = proj4("EPSG:4326", "EPSG:2154", [c[0], c[1]]);
  return [round(x, 2), round(y, 2)];
}

function reprojectGeom(g: any, crs: Crs): any {
  if (g.type === "Point") return { type: "Point", coordinates: reprojectCoord(g.coordinates, crs) };
  if (g.type === "LineString") return { type: "LineString", coordinates: g.coordinates.map((c: LngLat) => reprojectCoord(c, crs)) };
  if (g.type === "Polygon") return { type: "Polygon", coordinates: g.coordinates.map((r: LngLat[]) => r.map((c) => reprojectCoord(c, crs))) };
  return g;
}

function fc(name: string, features: Feature[], crs: Crs): FeatureCollection {
  return {
    type: "FeatureCollection",
    name,
    crs: { type: "name", properties: { name: crs === "EPSG:4326" ? "urn:ogc:def:crs:OGC:1.3:CRS84" : "urn:ogc:def:crs:EPSG::2154" } },
    features: features.map((f) => ({ ...f, geometry: reprojectGeom(f.geometry, crs) })),
  };
}

export function spotProperties(s: Spot, b: CampaignBundle) {
  const tr = b.troncons.find((t) => t.id === s.troncon_id);
  const circuit = b.circuits.find((c) => c.spot_ids.includes(s.id));
  return {
    id: s.code,
    type: s.kind,
    capacite_theorique: s.capacity,
    capacite_retenue: s.capacity_override ?? s.capacity,
    reglementation: s.regulation,
    orientation: s.orientation,
    longueur_m: round(s.length_m, 2),
    largeur_m: round(s.width_m, 2),
    troncon: tr?.code ?? null,
    rue: s.street ?? tr?.street ?? null,
    cote: s.side ?? tr?.side ?? null,
    circuit: circuit?.code ?? null,
    ordre_circuit: circuit ? circuit.spot_ids.indexOf(s.id) + 1 : null,
    verification: s.verification,
    source: s.source,
    confiance_ia: s.confidence ?? null,
    occultation: !!s.occluded,
    azimut_deg: round(s.heading, 1),
    equip_bateau: !!s.equipment?.bateau,
    equip_potelets: !!s.equipment?.potelets,
    equip_irve: !!s.equipment?.irve,
    equip_arceaux: !!s.equipment?.arceaux_velo,
    equip_horodateur: !!s.equipment?.horodateur,
    cote_obstacles: s.equipment?.note || null,
    notes: s.notes || null,
    uuid: s.id,
  };
}

export function spotsGeoJSON(b: CampaignBundle, crs: Crs = "EPSG:4326"): FeatureCollection {
  const feats: Feature[] = b.spots
    .filter((s) => !s.deleted)
    .sort((a, c) => a.code.localeCompare(c.code, "fr", { numeric: true }))
    .map((s) => ({ type: "Feature", id: s.code, geometry: s.geom, properties: spotProperties(s, b) }));
  return fc("places_sections", feats, crs);
}

export function tronconsGeoJSON(b: CampaignBundle, crs: Crs = "EPSG:4326"): FeatureCollection {
  return fc(
    "troncons",
    b.troncons
      .filter((t) => !t.deleted)
      .map((t) => ({ type: "Feature", id: t.code, geometry: t.geom, properties: {
          id: t.code,
          rue: t.street,
          cote: t.side,
          secteur: b.sectors.find((s) => s.id === t.sector_id)?.code ?? null,
          densite_commerciale: t.densite_commerciale ?? null,
          masque_aerien: t.masque ?? null,
          statut: (() => {
            const ts = b.spots.filter((s) => !s.deleted && s.troncon_id === t.id);
            return ts.length && ts.every((s) => s.verification === "verifie_terrain") ? "verifie_terrain" : "pre_inventaire_aerien";
          })(),
        },
      })),
    crs,
  );
}

export function circuitsGeoJSON(b: CampaignBundle, crs: Crs = "EPSG:4326"): FeatureCollection {
  const byId = new Map(b.spots.map((s) => [s.id, s] as const));
  return fc(
    "circuits",
    b.circuits
      .filter((c) => !c.deleted && c.spot_ids.length > 1)
      .map((c) => ({
        type: "Feature",
        id: c.code,
        geometry: { type: "LineString", coordinates: c.spot_ids.map((id) => byId.get(id)).filter(Boolean).map((s) => ll2lnglat(centroid(s!.geom))) } as LineString,
        properties: { id: c.code, nom: c.name, mode: c.mode, nb_places: c.spot_ids.length, enqueteur: c.surveyor ?? null },
      })),
    crs,
  );
}

export function observationsGeoJSON(b: CampaignBundle, obs: Observation[], crs: Crs = "EPSG:4326"): FeatureCollection {
  const byId = new Map(b.spots.map((s) => [s.id, s] as const));
  const circuits = new Map(b.circuits.map((c) => [c.id, c.code] as const));
  const feats: Feature[] = [];
  for (const o of obs) {
    if (o.deleted) continue;
    const spot = o.spot_id ? byId.get(o.spot_id) : o.section_id ? byId.get(o.section_id) : undefined;
    const ll = o.lat != null && o.lng != null ? [o.lat, o.lng] : spot ? centroid(spot.geom) : null;
    if (!ll) continue;
    feats.push({
      type: "Feature",
      id: o.id,
      geometry: { type: "Point", coordinates: [ll[1], ll[0]] },
      properties: {
        circuit: circuits.get(o.circuit_id) ?? null,
        passage: o.pass_number,
        heure_passage: o.pass_hour,
        horodatage: o.observed_at,
        id_place_ou_section: spot?.code ?? null,
        etat: o.status,
        identifiant_vehicule: o.status === "occupee" || o.status === "hors_case" ? obsIdentifier(o) : null,
        hors_case: o.status === "hors_case" || !!o.is_off_spot,
        type_infraction: o.infraction ?? null,
        precision_m: o.accuracy ?? null,
        position_source: o.lat != null ? "gps" : "place",
      },
    });
  }
  return fc("observations", feats, crs);
}

/* ---------------- Import ---------------- */

export interface ImportMapping {
  code?: string; // champ portant l'identifiant (id, code, num…)
  capacity?: string;
  regulation?: string;
  sourceCrs: Crs;
}

export function guessMapping(props: string[]): ImportMapping {
  const find = (...names: string[]) => props.find((p) => names.includes(p.toLowerCase()));
  return {
    code: find("id", "code", "place_code", "num", "numero", "identifiant"),
    capacity: find("capacite", "capacite_theorique", "capacity", "nb_places", "places"),
    regulation: find("reglementation", "regulation", "regime", "type_regl"),
    sourceCrs: "EPSG:4326",
  };
}

export function detectCrs(fcol: any): Crs {
  const name: string = fcol?.crs?.properties?.name ?? "";
  if (name.includes("2154")) return "EPSG:2154";
  const c = firstCoord(fcol?.features?.[0]?.geometry);
  if (c && (Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90)) return "EPSG:2154";
  return "EPSG:4326";
}

function firstCoord(g: any): number[] | null {
  if (!g) return null;
  let c = g.coordinates;
  while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
  return Array.isArray(c) ? c : null;
}

export function toWgs84Geom(g: any, crs: Crs): any {
  if (crs === "EPSG:4326") return g;
  const f = (c: number[]) => proj4("EPSG:2154", "EPSG:4326", [c[0], c[1]]) as LngLat;
  if (g.type === "Point") return { type: "Point", coordinates: f(g.coordinates) };
  if (g.type === "LineString") return { type: "LineString", coordinates: g.coordinates.map(f) };
  if (g.type === "Polygon") return { type: "Polygon", coordinates: g.coordinates.map((r: number[][]) => r.map(f)) };
  if (g.type === "MultiPolygon") return { type: "Polygon", coordinates: g.coordinates[0].map((r: number[][]) => r.map(f)) };
  if (g.type === "MultiLineString") return { type: "LineString", coordinates: g.coordinates[0].map(f) };
  return g;
}

export const lambert93 = (lat: number, lng: number) => proj4("EPSG:4326", "EPSG:2154", [lng, lat]) as [number, number];
export const fromLambert93 = (x: number, y: number) => {
  const [lng, lat] = proj4("EPSG:2154", "EPSG:4326", [x, y]);
  return [lat, lng] as [number, number];
};
