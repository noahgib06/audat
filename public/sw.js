/* Service worker de l'Atelier Stationnement — fonctionnement hors ligne (US-22).
 *
 * - Installation : met en cache l'application construite (liste écrite par Vite dans precache-manifest.json).
 * - Navigation : réseau d'abord (3 s), repli sur la page en cache : l'application s'ouvre sans réseau.
 * - Fichiers de l'application : cache d'abord (noms de fichiers versionnés).
 * - Tuiles IGN et OSM : cache d'abord, conservées pour le terrain (préchargement depuis la supervision), plafonnées.
 * - API et WebSocket : jamais mis en cache ; le hors-ligne des données passe par la file d'envoi IndexedDB.
 */
const META = "meta";
const TILES = "tuiles-v1";
const TILE_MAX = 6000;
const TILE_HOSTS = ["data.geopf.fr", "tile.openstreetmap.org"];

const scoped = (p) => new URL(p, self.registration.scope).href;

async function currentAppCache() {
  const meta = await caches.open(META);
  const r = await meta.match("version");
  return r ? `app-${await r.text()}` : null;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const res = await fetch(scoped("./precache-manifest.json"), { cache: "no-store" });
      const m = await res.json();
      const cache = await caches.open(`app-${m.version}`);
      await cache.addAll(m.files.map(scoped));
      await (await caches.open(META)).put("version", new Response(m.version));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = await currentAppCache();
      for (const k of await caches.keys()) if (k.startsWith("app-") && k !== keep) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("délai dépassé")), ms));
}

async function navigation(req) {
  try {
    const res = await Promise.race([fetch(req), timeout(3000)]);
    if (res.ok) return res;
    throw new Error(String(res.status));
  } catch {
    const name = await currentAppCache();
    const cache = name ? await caches.open(name) : null;
    return (cache && ((await cache.match(scoped("./"))) || (await cache.match(scoped("./index.html"))))) || new Response("Hors ligne : ouvrez l'application une première fois avec le réseau.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

async function appFile(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    const name = await currentAppCache();
    if (name) (await caches.open(name)).put(req, res.clone());
  }
  return res;
}

let puts = 0;
async function trimTiles(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - TILE_MAX; i++) await cache.delete(keys[i]); // les plus anciennes d'abord
}

async function tile(req, event) {
  const cache = await caches.open(TILES);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    // seules les réponses CORS lisibles sont gardées (les réponses opaques gonflent le quota et cassent la capture d'orthophoto)
    if (res.ok && res.type !== "opaque") {
      event.waitUntil(
        cache.put(req, res.clone()).then(() => {
          if (++puts % 200 === 0) return trimTiles(cache);
        }),
      );
    }
    return res;
  } catch {
    return new Response("", { status: 504 });
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (TILE_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) return event.respondWith(tile(req, event));
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes("/api/") || url.pathname.endsWith("/ws")) return;
  if (req.mode === "navigate") return event.respondWith(navigation(req));
  event.respondWith(appFile(req));
});

self.addEventListener("message", (event) => {
  if (event.data === "skipWaiting") self.skipWaiting();
});
