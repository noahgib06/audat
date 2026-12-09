import type { LineString, LngLat, Orientation, Polygon } from "../types";
import { ORIENTATIONS } from "./labels";

/** Outils géométriques à l'échelle de la rue (projection locale équirectangulaire, erreur < 0,1 % sur quelques km). */
export const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export type LatLng = [number, number];

export function distance(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Azimut en degrés (0 = nord, sens horaire). */
export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function destination(p: LatLng, bearingDeg: number, dist: number): LatLng {
  const d = dist / R;
  const b = rad(bearingDeg);
  const lat1 = rad(p[0]);
  const lng1 = rad(p[1]);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lng2 = lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return [deg(lat2), ((deg(lng2) + 540) % 360) - 180];
}

/** Projection locale en mètres (x = est, y = nord) autour d'une origine. */
export function toLocal(p: LatLng, o: LatLng): [number, number] {
  const x = rad(p[1] - o[1]) * R * Math.cos(rad(o[0]));
  const y = rad(p[0] - o[0]) * R;
  return [x, y];
}
export function fromLocal(xy: [number, number], o: LatLng): LatLng {
  return [o[0] + deg(xy[1] / R), o[1] + deg(xy[0] / (R * Math.cos(rad(o[0]))))];
}

export const ll2lnglat = (p: LatLng): LngLat => [p[1], p[0]];
export const lnglat2ll = (p: LngLat): LatLng => [p[1], p[0]];

/** Rectangle d'une place : centre, azimut du grand côté, longueur × largeur. */
export function rectangle(center: LatLng, heading: number, length: number, width: number): Polygon {
  const hl = length / 2;
  const hw = width / 2;
  const corners: LatLng[] = [
    destination(destination(center, heading, hl), heading + 90, hw),
    destination(destination(center, heading, hl), heading - 90, hw),
    destination(destination(center, heading + 180, hl), heading - 90, hw),
    destination(destination(center, heading + 180, hl), heading + 90, hw),
  ];
  const ring = corners.map(ll2lnglat);
  ring.push(ring[0]);
  return { type: "Polygon", coordinates: [ring] };
}

export function lineLength(line: LineString): number {
  let s = 0;
  for (let i = 1; i < line.coordinates.length; i++) s += distance(lnglat2ll(line.coordinates[i - 1]), lnglat2ll(line.coordinates[i]));
  return s;
}

export function polygonAreaM2(poly: Polygon): number {
  const ring = poly.coordinates[0];
  if (!ring || ring.length < 4) return 0;
  const o = lnglat2ll(ring[0]);
  const pts = ring.map((c) => toLocal(lnglat2ll(c), o));
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  return Math.abs(a) / 2;
}

export const polygonAreaHa = (poly: Polygon) => Math.round((polygonAreaM2(poly) / 10000) * 100) / 100;

export function pointInPolygon(p: LatLng, poly: Polygon): boolean {
  const ring = poly.coordinates[0];
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[0] !== yj > p[0] && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance d'un point à une polyligne + abscisse curviligne du projeté (m). */
export function nearestOnLine(p: LatLng, coords: LngLat[]): { dist: number; along: number; point: LatLng; segBearing: number } {
  const o = p;
  const P: [number, number] = [0, 0];
  let best = { dist: Infinity, along: 0, point: p as LatLng, segBearing: 0 };
  let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = toLocal(lnglat2ll(coords[i - 1]), o);
    const b = toLocal(lnglat2ll(coords[i]), o);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / len2));
    const q: [number, number] = [a[0] + t * dx, a[1] + t * dy];
    const d = Math.hypot(q[0] - P[0], q[1] - P[1]);
    const segLen = Math.sqrt(len2);
    if (d < best.dist) {
      best = {
        dist: d,
        along: acc + t * segLen,
        point: fromLocal(q, o),
        segBearing: bearing(lnglat2ll(coords[i - 1]), lnglat2ll(coords[i])),
      };
    }
    acc += segLen;
  }
  return best;
}

/** Distance d'un point à une géométrie de place (0 si à l'intérieur) ou de section. */
export function distanceToGeom(p: LatLng, g: Polygon | LineString): number {
  if (g.type === "Polygon") {
    if (pointInPolygon(p, g)) return 0;
    return nearestOnLine(p, g.coordinates[0]).dist;
  }
  return nearestOnLine(p, g.coordinates).dist;
}

export function centroid(g: Polygon | LineString): LatLng {
  const pts = g.type === "Polygon" ? g.coordinates[0].slice(0, -1) : g.coordinates;
  if (g.type === "LineString") {
    // milieu curviligne
    const total = lineLength(g);
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = lnglat2ll(pts[i - 1]);
      const b = lnglat2ll(pts[i]);
      const d = distance(a, b);
      if (acc + d >= total / 2) return destination(a, bearing(a, b), total / 2 - acc);
      acc += d;
    }
  }
  const s = pts.reduce((m, c) => [m[0] + c[1], m[1] + c[0]], [0, 0]);
  return [s[0] / pts.length, s[1] / pts.length];
}

export interface RowSlot {
  center: LatLng;
  heading: number;
}

/**
 * Génère les places d'une rangée (US-10) : deux clics définissent l'axe des centres de places.
 * Soit un nombre de places, soit un pas (m) — par défaut l'emprise de l'orientation (5,00 m en créneau).
 */
export function rowSlots(start: LatLng, end: LatLng, orientation: Orientation, opts: { count?: number; pitch?: number }): RowSlot[] {
  const axis = bearing(start, end);
  const len = distance(start, end);
  const o = ORIENTATIONS.find((x) => x.id === orientation) ?? ORIENTATIONS[0];
  const heading = (axis + o.angle + 360) % 360;
  let n: number;
  let step: number;
  if (opts.count && opts.count > 0) {
    n = Math.round(opts.count);
    step = n > 1 ? len / (n - 1) : 0;
  } else {
    step = opts.pitch && opts.pitch > 0 ? opts.pitch : o.pitch;
    n = Math.max(1, Math.floor(len / step + 1e-6) + 1);
  }
  const out: RowSlot[] = [];
  for (let i = 0; i < n; i++) out.push({ center: destination(start, axis, i * step), heading });
  return out;
}

/** Capacité théorique d'une section non matérialisée (US-11) : floor(longueur / 5,00 m). */
export const sectionCapacity = (lengthM: number, unit = 5.0) => Math.max(0, Math.floor(lengthM / unit + 1e-9));

export function bbox(points: LatLng[]): [[number, number], [number, number]] | null {
  if (!points.length) return null;
  let s = 90, w = 180, n = -90, e = -180;
  for (const [la, ln] of points) {
    s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, ln); e = Math.max(e, ln);
  }
  return [[s, w], [n, e]];
}

/** Décale une polygonale d'une distance (m) vers l'extérieur — zone tampon approchée (US-60). */
export function bufferPolygon(poly: Polygon, meters: number): Polygon {
  const ring = poly.coordinates[0].slice(0, -1).map(lnglat2ll);
  const c = ring.reduce((m, p) => [m[0] + p[0] / ring.length, m[1] + p[1] / ring.length], [0, 0]) as LatLng;
  const out = ring.map((p) => destination(p, bearing(c, p), meters)).map(ll2lnglat);
  out.push(out[0]);
  return { type: "Polygon", coordinates: [out] };
}

export const fmtM = (m: number) => (m < 1000 ? `${m.toFixed(m < 10 ? 2 : 0)} m` : `${(m / 1000).toFixed(2)} km`);
