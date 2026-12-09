import { detectCrs, toWgs84Geom } from "./geojson";

/**
 * Lecture d'un fichier géographique (US-01, US-15) : GeoJSON (EPSG:4326 ou Lambert-93, reprojeté)
 * ou Shapefile zippé (.zip contenant .shp/.dbf/.prj, reprojeté par shpjs).
 */
export async function readGeoFile(file: File): Promise<{ features: any[]; crs: string }> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".zip") || name.endsWith(".shp")) {
    const { default: shp } = await import("shpjs");
    const out = await shp(await file.arrayBuffer());
    const fcs = Array.isArray(out) ? out : [out];
    return { features: fcs.flatMap((f: any) => f.features ?? []), crs: "Shapefile (reprojeté en EPSG:4326)" };
  }
  if (name.endsWith(".gpkg")) throw new Error("GeoPackage : exportez la couche en GeoJSON ou en Shapefile zippé depuis QGIS.");
  const json = JSON.parse(await file.text());
  const fc = json.type === "FeatureCollection" ? json : json.type === "Feature" ? { type: "FeatureCollection", features: [json] } : { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: json }] };
  const crs = detectCrs(fc);
  return { features: fc.features.map((f: any) => ({ ...f, geometry: f.geometry ? toWgs84Geom(f.geometry, crs) : null })), crs };
}
