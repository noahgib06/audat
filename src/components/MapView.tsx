import L from "leaflet";
import { useEffect, useRef, useState } from "react";

/**
 * Fonds de plan (US-07) : Plan IGN, orthophotographie IGN 20 cm, hybride, OpenStreetMap.
 * Tuiles IGN servies par la Géoplateforme (WMTS, matrice PM) ; agrandissement au-delà du niveau 19
 * jusqu'au 1:200 environ (niveau 22).
 */
export type BaseId = "ortho" | "plan" | "hybride" | "osm";

export const BASES: { id: BaseId; label: string }[] = [
  { id: "ortho", label: "Orthophoto IGN" },
  { id: "hybride", label: "Hybride" },
  { id: "plan", label: "Plan IGN" },
  { id: "osm", label: "OpenStreetMap" },
];

const IGN_ATTR = '&copy; <a href="https://www.ign.fr/" target="_blank" rel="noreferrer">IGN</a> — Géoplateforme';
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">contributeurs OpenStreetMap</a>';

export const ignUrl = (layer: string, format: "image/jpeg" | "image/png") =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&FORMAT=${format}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;

export const MAX_ZOOM = 22;

export function baseLayers(id: BaseId): L.Layer[] {
  const common = { maxZoom: MAX_ZOOM, crossOrigin: true as const };
  switch (id) {
    case "ortho":
      return [L.tileLayer(ignUrl("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg"), { ...common, maxNativeZoom: 19, attribution: IGN_ATTR })];
    case "hybride":
      return [
        L.tileLayer(ignUrl("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg"), { ...common, maxNativeZoom: 19, attribution: IGN_ATTR }),
        L.tileLayer(ignUrl("TRANSPORTNETWORKS.ROADS", "image/png"), { ...common, maxNativeZoom: 18, opacity: 0.55 }),
        L.tileLayer(ignUrl("CADASTRALPARCELS.PARCELLAIRE_EXPRESS", "image/png"), { ...common, maxNativeZoom: 19, opacity: 0.6 }),
      ];
    case "plan":
      return [L.tileLayer(ignUrl("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "image/png"), { ...common, maxNativeZoom: 19, attribution: IGN_ATTR })];
    case "osm":
      return [L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { ...common, maxNativeZoom: 19, attribution: OSM_ATTR })];
  }
}

export function getBase(): BaseId {
  const b = localStorage.getItem("base_layer") as BaseId | null;
  return b && BASES.some((x) => x.id === b) ? b : "ortho";
}

interface Props {
  center: [number, number];
  zoom: number;
  base?: BaseId;
  onReady?: (map: L.Map) => void;
  showBaseSwitch?: boolean;
  interactive?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

/** Carte Leaflet : la page reçoit l'instance via onReady et gère ses propres couches. */
export function MapView({ center, zoom, base, onReady, showBaseSwitch = true, interactive = true, className = "map", style, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseRef = useRef<L.Layer[]>([]);
  const [cur, setCur] = useState<BaseId>(base ?? getBase());

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, {
      center,
      zoom,
      maxZoom: MAX_ZOOM,
      zoomControl: interactive,
      attributionControl: true,
      dragging: interactive,
      scrollWheelZoom: interactive,
      doubleClickZoom: interactive,
      touchZoom: interactive,
      boxZoom: false,
      keyboard: interactive,
      preferCanvas: false,
    });
    if (interactive) L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);
    mapRef.current = map;
    onReady?.(map);
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    baseRef.current.forEach((l) => map.removeLayer(l));
    baseRef.current = baseLayers(cur);
    baseRef.current.forEach((l) => {
      l.addTo(map);
      (l as L.TileLayer).bringToBack?.();
    });
    localStorage.setItem("base_layer", cur);
  }, [cur]);

  useEffect(() => {
    if (base && base !== cur) setCur(base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  return (
    <div className={className} style={style}>
      <div ref={ref} style={{ position: "absolute", inset: 0 }} />
      {showBaseSwitch && (
        <div style={{ position: "absolute", right: 10, top: 10, zIndex: 600 }}>
          <select aria-label="Fond de plan" value={cur} onChange={(e) => setCur(e.target.value as BaseId)} style={{ boxShadow: "var(--shadow)" }}>
            {BASES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {children}
    </div>
  );
}

/** Précharge les tuiles IGN d'une emprise pour un usage hors connexion (le service worker les conserve). */
export async function prefetchTiles(bounds: L.LatLngBounds, zooms = [16, 17, 18, 19], layer: BaseId = "ortho", onProgress?: (done: number, total: number) => void) {
  const urls: string[] = [];
  const tpl = layer === "plan" ? ignUrl("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "image/png") : ignUrl("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg");
  for (const z of zooms) {
    const n = 2 ** z;
    const x = (lng: number) => Math.floor(((lng + 180) / 360) * n);
    const y = (lat: number) => Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    const x0 = x(bounds.getWest()), x1 = x(bounds.getEast());
    const y0 = y(bounds.getNorth()), y1 = y(bounds.getSouth());
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) urls.push(tpl.replace("{z}", String(z)).replace("{x}", String(i)).replace("{y}", String(j)));
  }
  const capped = urls.slice(0, 600);
  let done = 0;
  const queue = [...capped];
  const worker = async () => {
    while (queue.length) {
      const u = queue.shift()!;
      try {
        await fetch(u, { mode: "cors" });
      } catch {
        /* tuile ignorée */
      }
      onProgress?.(++done, capped.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return capped.length;
}

/** Import d'une orthophoto drone géoréférencée (GeoTIFF RVB en EPSG:4326, 3857, 2154 ou UTM 31/32 N). */
export async function geotiffOverlay(file: File): Promise<{ url: string; bounds: L.LatLngBounds; epsg: number }> {
  const [{ fromArrayBuffer }, proj4mod] = await Promise.all([import("geotiff"), import("proj4")]);
  const proj4 = proj4mod.default;
  const tiff = await fromArrayBuffer(await file.arrayBuffer());
  const img = await tiff.getImage();
  const keys = img.getGeoKeys() ?? {};
  const epsg: number = keys.ProjectedCSTypeGeoKey ?? keys.GeographicTypeGeoKey ?? 4326;
  const defs: Record<number, string> = {
    2154: "+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs",
    3857: "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs",
    32631: "+proj=utm +zone=31 +datum=WGS84 +units=m +no_defs",
    32632: "+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs",
  };
  const [minX, minY, maxX, maxY] = img.getBoundingBox();
  const toLL = (x: number, y: number): [number, number] => {
    if (epsg === 4326) return [y, x];
    const def = defs[epsg];
    if (!def) throw new Error(`Projection EPSG:${epsg} non prise en charge (4326, 3857, 2154, 32631, 32632)`);
    const [lng, lat] = proj4(def, "EPSG:4326", [x, y]);
    return [lat, lng];
  };
  const sw = toLL(minX, minY);
  const ne = toLL(maxX, maxY);
  const width = img.getWidth();
  const height = img.getHeight();
  const scale = Math.min(1, 4096 / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const rgb = (await img.readRGB({ width: w, height: h, interleave: true })) as unknown as Uint8Array;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const data = ctx.createImageData(w, h);
  for (let i = 0, j = 0; i < w * h; i++, j += 3) {
    data.data[i * 4] = rgb[j];
    data.data[i * 4 + 1] = rgb[j + 1];
    data.data[i * 4 + 2] = rgb[j + 2];
    data.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return { url: canvas.toDataURL("image/jpeg", 0.85), bounds: L.latLngBounds(sw, ne), epsg };
}
