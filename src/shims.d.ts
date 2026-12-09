declare module "shpjs" {
  /** Lit un Shapefile zippé (ArrayBuffer) et le reprojette en WGS84 si un .prj est présent. */
  const shp: (input: ArrayBuffer | string) => Promise<any>;
  export default shp;
}
