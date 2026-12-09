import L from "leaflet";
import { regulationOf, type RegFamily } from "../lib/labels";
import type { LineString, Polygon, Spot } from "../types";

/**
 * Couleurs cartographiques des familles de réglementation : 3 teintes catégorielles (vert, orange, bleu, dans l'ordre
 * de la palette validée) + un gris neutre en pointillés pour l'interdit. L'identité n'est jamais portée par la couleur
 * seule : le code court (G, PR, ZL…) est affiché en étiquette et dans les infobulles.
 */
export const FAMILY_COLOR: Record<RegFamily, string> = {
  gratuit: "#008a17",
  payant: "#257de0",
  reserve: "#f47230",
  interdit: "#8a908c",
};

export const toLatLngs = (g: Polygon | LineString): L.LatLngExpression[] =>
  (g.type === "Polygon" ? g.coordinates[0] : g.coordinates).map(([x, y]) => [y, x] as [number, number]);

/** Style d'une place selon sa réglementation ; contour pointillé = « à vérifier », plein = validée. */
export function regulationStyle(s: Spot, selected = false): L.PathOptions {
  const fam = regulationOf(s.regulation).family;
  const color = FAMILY_COLOR[fam];
  return {
    color: selected ? "#111111" : color,
    weight: selected ? 3 : 2,
    dashArray: fam === "interdit" ? "2 4" : s.verification === "a_verifier" ? "5 4" : undefined,
    fillColor: color,
    fillOpacity: fam === "interdit" ? 0.15 : s.occluded ? 0.18 : 0.38,
  };
}

/** Crée la forme Leaflet d'une place (polygone) ou d'une section (polyligne épaisse). */
export function spotShape(s: Spot, style: L.PathOptions): L.Path {
  if (s.geom.type === "Polygon") return L.polygon(toLatLngs(s.geom), style);
  return L.polyline(toLatLngs(s.geom), { ...style, weight: Math.max(6, (style.weight ?? 2) * 3), opacity: 0.85 });
}

export function spotTooltip(s: Spot): string {
  const r = regulationOf(s.regulation);
  const cap = s.kind === "section_non_materialisee" ? ` · ${s.capacity_override ?? s.capacity} pl.` : "";
  return `<strong>${s.code}</strong> · ${r.code} — ${r.label}${cap}${s.verification === "a_verifier" ? "<br>à vérifier" : ""}`;
}

/** Étiquette permanente (code de la place) lisible sur l'orthophoto. */
export function labelSpot(layer: L.Path, text: string) {
  layer.bindTooltip(text, { permanent: true, direction: "center", className: "spot-label" });
}

export function boundsOf(spots: Spot[]): L.LatLngBounds | null {
  const pts = spots.flatMap((s) => toLatLngs(s.geom));
  return pts.length ? L.latLngBounds(pts) : null;
}
