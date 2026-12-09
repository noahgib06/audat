import L from "leaflet";
import { ignUrl } from "../components/MapView";
import { bearing, destination, distance, lnglat2ll, type LatLng } from "./geo";
import type { Orientation, Spot } from "../types";

/**
 * Capture de l'orthophoto IGN à sa résolution native (niveau 19, ≈ 0,22 m/pixel à Toulon) sur l'emprise affichée,
 * pour le repérage automatique des masques (US-09, calcul local) et la détection IA des places (US-08, serveur).
 */
export interface OrthoCapture {
  canvas: HTMLCanvasElement;
  zoom: number;
  metersPerPixel: number;
  bounds: L.LatLngBounds;
  toPixel: (p: LatLng) => [number, number];
  toLatLng: (x: number, y: number) => LatLng;
}

const loadImg = (url: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = url;
  });

export async function captureOrtho(map: L.Map, opts: { zoom?: number; maxSide?: number } = {}): Promise<OrthoCapture> {
  const z = opts.zoom ?? 19;
  if (map.getZoom() < 16) throw new Error("Zoomez sur la rue à analyser (niveau 16 au moins).");
  const max = opts.maxSide ?? 2048;
  const b = map.getBounds();
  const c = map.project(map.getCenter(), z);
  let x0 = Math.floor(map.project(b.getNorthWest(), z).x);
  let y0 = Math.floor(map.project(b.getNorthWest(), z).y);
  let x1 = Math.ceil(map.project(b.getSouthEast(), z).x);
  let y1 = Math.ceil(map.project(b.getSouthEast(), z).y);
  if (x1 - x0 > max) [x0, x1] = [Math.round(c.x - max / 2), Math.round(c.x + max / 2)];
  if (y1 - y0 > max) [y0, y1] = [Math.round(c.y - max / 2), Math.round(c.y + max / 2)];
  const w = x1 - x0;
  const h = y1 - y0;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, w, h);
  const tpl = ignUrl("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg");
  const jobs: Promise<boolean>[] = [];
  for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x1 - 1) / 256); tx++)
    for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y1 - 1) / 256); ty++) {
      const url = tpl.replace("{z}", String(z)).replace("{x}", String(tx)).replace("{y}", String(ty));
      jobs.push(
        loadImg(url).then((img) => {
          if (!img) return false;
          ctx.drawImage(img, tx * 256 - x0, ty * 256 - y0);
          return true;
        }),
      );
    }
  const ok = await Promise.all(jobs);
  if (!ok.some(Boolean)) throw new Error("Orthophoto indisponible (hors connexion ou service IGN injoignable).");
  try {
    ctx.getImageData(0, 0, 1, 1);
  } catch {
    throw new Error("Le navigateur interdit la lecture des tuiles (CORS).");
  }
  const nw = map.unproject(L.point(x0, y0), z);
  const se = map.unproject(L.point(x1, y1), z);
  const mpp = (156543.03392 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / 2 ** z;
  return {
    canvas,
    zoom: z,
    metersPerPixel: mpp,
    bounds: L.latLngBounds(nw, se),
    toPixel: (p) => {
      const q = map.project(L.latLng(p[0], p[1]), z);
      return [q.x - x0, q.y - y0];
    },
    toLatLng: (x, y) => {
      const ll = map.unproject(L.point(x0 + x, y0 + y), z);
      return [ll.lat, ll.lng];
    },
  };
}

/* ---------------- US-09 : canopée et ombres portées ---------------- */

export interface MaskHit {
  id: string;
  share: number;
  nature: "canopee" | "ombre";
}

/** Points d'échantillonnage : emprise de la place élargie de 1,5 m (un véhicule garé n'en couvre qu'environ 20 %). */
function samplePoints(s: Spot): LatLng[] {
  const pts: LatLng[] = [];
  if (s.geom.type === "Polygon") {
    const L2 = (s.length_m + 3) / 2;
    const W2 = (s.width_m + 3) / 2;
    for (let i = -L2; i <= L2; i += 0.4) {
      const a = destination(s.center, s.heading, i);
      for (let j = -W2; j <= W2; j += 0.4) pts.push(destination(a, s.heading + 90, j));
    }
    return pts;
  }
  const c = s.geom.coordinates;
  for (let k = 1; k < c.length; k++) {
    const a = lnglat2ll(c[k - 1]);
    const b = lnglat2ll(c[k]);
    const d = distance(a, b);
    const br = bearing(a, b);
    for (let t = 0; t <= d; t += 0.5) {
      const m = destination(a, br, t);
      for (let j = -2.5; j <= 2.5; j += 0.5) pts.push(destination(m, br + 90, j));
    }
  }
  return pts;
}

/**
 * Part de pixels « végétation » (vert dominant) ou « ombre » (luminance très faible) sur l'emprise de chaque place :
 * au-delà de 45 %, le marquage est jugé masqué sur la vue aérienne et la place passe « à vérifier sur place ».
 */
export function scanMasks(cap: OrthoCapture, spots: Spot[], threshold = 0.45): MaskHit[] {
  const { width: w, height: h } = cap.canvas;
  const data = cap.canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const out: MaskHit[] = [];
  for (const s of spots) {
    if (!cap.bounds.contains(L.latLng(s.center[0], s.center[1]))) continue;
    let veg = 0;
    let dark = 0;
    let n = 0;
    for (const p of samplePoints(s)) {
      const [x, y] = cap.toPixel(p);
      const xi = Math.round(x);
      const yi = Math.round(y);
      if (xi < 0 || yi < 0 || xi >= w || yi >= h) continue;
      const i = (yi * w + xi) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      n++;
      if (lum < 60) dark++;
      else if (g > r + 8 && g > b + 4 && lum < 175) veg++;
    }
    if (n < 12) continue;
    const share = (veg + dark) / n;
    if (share >= threshold) out.push({ id: s.id, share, nature: veg >= dark ? "canopee" : "ombre" });
  }
  return out;
}

/* ---------------- US-08 : image envoyée au serveur de détection ---------------- */

export interface VisionImage {
  base64: string;
  scale: number;
  width: number;
  height: number;
  mpp: number;
}

/** Vignette ≤ 1,15 Mpx et ≤ 1 536 px de côté (au-delà le service la réduirait et les coordonnées seraient faussées). */
export function visionImage(cap: OrthoCapture): VisionImage {
  const { width: w, height: h } = cap.canvas;
  const s = Math.min(2, Math.sqrt(1_150_000 / (w * h)), 1536 / Math.max(w, h));
  const W = Math.round(w * s);
  const H = Math.round(h * s);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  x.imageSmoothingQuality = "high";
  x.drawImage(cap.canvas, 0, 0, W, H);
  const base64 = c.toDataURL("image/jpeg", 0.85).split(",")[1];
  c.width = 0;
  return { base64, scale: s, width: W, height: H, mpp: cap.metersPerPixel / s };
}

export interface Detection {
  x: number;
  y: number;
  longueur_px: number;
  largeur_px: number;
  azimut_deg: number;
  implantation: "creneau" | "bataille" | "epi";
  confiance: number;
}

export interface DetectedSpot {
  center: LatLng;
  heading: number;
  length: number;
  width: number;
  orientation: Orientation;
  confidence: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function detectionsToSpots(dets: Detection[], cap: OrthoCapture, img: VisionImage): DetectedSpot[] {
  return dets.map((d) => ({
    center: cap.toLatLng(d.x / img.scale, d.y / img.scale),
    heading: ((d.azimut_deg % 360) + 360) % 360,
    length: Math.round(clamp(d.longueur_px * img.mpp, 4, 6.5) * 100) / 100,
    width: Math.round(clamp(d.largeur_px * img.mpp, 1.8, 3.2) * 100) / 100,
    orientation: d.implantation === "bataille" ? "bataille" : d.implantation === "epi" ? "epi45" : "creneau",
    confidence: d.confiance,
  }));
}
