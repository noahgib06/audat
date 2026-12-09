import express from "express";
import { createServer as createHttp } from "node:http";
import { createServer as createHttps } from "node:https";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import selfsigned from "selfsigned";
import { checkPin, hashPin, openDb, TABLES, tokenSigner } from "./db.mjs";
import { docsHtml, openapi } from "./openapi.mjs";
import { describeVehicle, detectSpots, visionEnabled, visionProvider } from "./vision.mjs";

/**
 * Serveur de l'Atelier Stationnement : synchronisation hors-ligne / temps réel, API REST, jonction par QR code,
 * contrôle d'accès par rôle, journal d'audit, service des fichiers de l'application (HTTP + HTTPS local pour les téléphones).
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const DATA = process.env.DATA_DIR ?? path.join(root, "data");
const PORT = Number(process.env.PORT ?? 8787);
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 8443);
const AUTH = (process.env.AUTH ?? "off").toLowerCase() === "on";

const db = openDb(DATA);
let secret = db.meta.get("secret");
if (!secret) {
  secret = crypto.randomBytes(32).toString("hex");
  db.meta.set("secret", secret);
}
const tokens = tokenSigner(secret);

if (AUTH && !db.raw.prepare("SELECT 1 FROM users LIMIT 1").get()) {
  const pin = process.env.ADMIN_PIN ?? String(crypto.randomInt(100000, 999999));
  db.raw.prepare("INSERT INTO users VALUES(?,?,?,?,?,?)").run(crypto.randomUUID(), "admin", "admin", hashPin(pin), "default", new Date().toISOString());
  console.log(`[auth] compte « admin » créé — code PIN : ${pin}`);
}

/* Fonctions métier partagées (compilées par `npm run build:lib`) */
let lib = null;
try {
  lib = await import("./gen/server-entry.js");
} catch {
  console.warn("[api] bibliothèque métier non compilée : lancer `npm run build:lib` pour activer /ratios et /grid.");
}

const lanAddresses = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address);

/* ---------------- Authentification et droits (US-69, US-68) ---------------- */

function identify(req) {
  const h = req.headers.authorization ?? "";
  const tok = h.startsWith("Bearer ") ? tokens.verify(h.slice(7)) : null;
  if (tok) return { name: tok.name, role: tok.role, tenant: tok.tenant ?? "default", scope: tok.scope ?? null, device: req.headers["x-device-id"] ?? null };
  if (AUTH) return null;
  let name = "Poste local";
  try {
    name = decodeURIComponent(String(req.headers["x-user"] ?? name)).slice(0, 80);
  } catch {
    /* nom par défaut */
  }
  return { name, role: "admin", tenant: "default", scope: null, device: req.headers["x-device-id"] ?? null };
}

function requireUser(req, res, next) {
  const u = identify(req);
  if (!u) return res.status(401).json({ error: "Authentification requise" });
  req.user = u;
  next();
}

const tenantOf = (campaignId) => db.getRecord("campaigns", campaignId)?.tenant_id ?? "default";

function canRead(user, campaignId) {
  if (user.scope) return user.scope.campaign_id === campaignId;
  return user.role === "admin" || tenantOf(campaignId) === user.tenant;
}

function canWrite(user, table, rec) {
  if (user.role === "elu") return false;
  if (user.scope && rec.campaign_id !== user.scope.campaign_id) return false;
  if (user.role !== "admin" && tenantOf(rec.campaign_id) !== user.tenant && db.getRecord("campaigns", rec.campaign_id)) return false;
  switch (user.role) {
    case "admin":
    case "charge_etudes":
      return true;
    case "geomaticien":
      return ["campaigns", "spots", "troncons", "sectors", "circuits"].includes(table);
    case "enqueteur":
      if (table === "surveys") return ["recherche", "cordon"].includes(rec.kind); // temps de recherche et interviews (US-63, US-64)
      return ["observations", "passruns", "papers"].includes(table) && (!user.scope || !rec.circuit_id || rec.circuit_id === user.scope.circuit_id);
    default:
      return false;
  }
}

/** Minimisation : les élus ne voient jamais les fragments de plaque. */
function redact(user, table, rec) {
  if (user.role === "elu" && table === "observations" && (rec.plate_fragment || rec.field_value?.plate_fragment))
    return { ...rec, plate_fragment: null, field_value: rec.field_value ? { ...rec.field_value, plate_fragment: null } : rec.field_value };
  return rec;
}

/* ---------------- Application ---------------- */

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "25mb" }));
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Device-Id, X-User");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.get("/api/health", (req, res) => {
  const ips = lanAddresses();
  res.json({
    ok: true,
    name: "atelier-stationnement",
    time: new Date().toISOString(),
    auth: AUTH,
    vision: visionEnabled(),
    vision_provider: visionProvider(),
    lib: !!lib,
    seq: db.maxSeq(),
    lanUrls: [...(process.env.HTTPS !== "off" ? ips.map((ip) => `https://${ip}:${HTTPS_PORT}`) : []), ...ips.map((ip) => `http://${ip}:${PORT}`)],
  });
});

app.post("/api/auth/login", (req, res) => {
  const { name, pin } = req.body ?? {};
  const u = db.raw.prepare("SELECT * FROM users WHERE name = ?").get(String(name ?? ""));
  if (!u || !checkPin(pin ?? "", u.pin_hash)) return res.status(401).json({ error: "Identifiant ou code PIN incorrect" });
  const token = tokens.sign({ sub: u.id, name: u.name, role: u.role, tenant: u.tenant_id }, 12 * 3600);
  res.json({ token, user: { name: u.name, role: u.role, tenant_id: u.tenant_id } });
});

app.get("/api/auth/me", requireUser, (req, res) => res.json({ user: req.user, auth: AUTH }));

/* Comptes (administrateur) */
app.get("/api/admin/users", requireUser, (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Réservé à l'administrateur" });
  res.json({ users: db.raw.prepare("SELECT id, name, role, tenant_id, created_at FROM users ORDER BY name").all(), tenants: db.raw.prepare("SELECT * FROM tenants").all() });
});
app.post("/api/admin/users", requireUser, (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Réservé à l'administrateur" });
  const { name, role, pin, tenant_id } = req.body ?? {};
  if (!name || !pin || !["admin", "charge_etudes", "geomaticien", "enqueteur", "elu"].includes(role)) return res.status(400).json({ error: "Nom, rôle et PIN requis" });
  const tenant = tenant_id || "default";
  if (!db.raw.prepare("SELECT 1 FROM tenants WHERE id = ?").get(tenant)) db.raw.prepare("INSERT INTO tenants VALUES(?,?,?)").run(tenant, tenant, new Date().toISOString());
  db.raw
    .prepare("INSERT INTO users VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET role = excluded.role, pin_hash = excluded.pin_hash, tenant_id = excluded.tenant_id")
    .run(crypto.randomUUID(), String(name), role, hashPin(pin), tenant, new Date().toISOString());
  res.json({ ok: true });
});

app.post("/api/admin/users/remove", requireUser, (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Réservé à l'administrateur" });
  const u = db.raw.prepare("SELECT name FROM users WHERE id = ?").get(String(req.body?.id ?? ""));
  if (!u) return res.status(404).json({ error: "Compte introuvable" });
  if (u.name === req.user.name) return res.status(400).json({ error: "Impossible de supprimer son propre compte" });
  db.raw.prepare("DELETE FROM users WHERE id = ?").run(String(req.body.id));
  res.json({ ok: true });
});

/* Organisations (US-68) : une commune ou une intercommunalité par organisation, l'agence voit tout. */
app.post("/api/admin/tenants", requireUser, (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Réservé à l'administrateur" });
  const id = String(req.body?.id ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const name = String(req.body?.name ?? "").trim().slice(0, 120);
  if (!id || !name) return res.status(400).json({ error: "Identifiant et nom requis" });
  db.raw.prepare("INSERT INTO tenants VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name = excluded.name").run(id, name, new Date().toISOString());
  res.json({ ok: true, id });
});

/* ---------------- Synchronisation ---------------- */

app.post("/api/sync/push", requireUser, (req, res) => {
  const changes = Array.isArray(req.body?.changes) ? req.body.changes : [];
  const applied = [];
  const rejected = [];
  const touched = new Set();
  const now = new Date().toISOString();
  db.tx(() => {
    for (const ch of changes) {
      const table = ch?.table;
      const rec = ch?.record;
      if (!TABLES.includes(table) || !rec?.id || !rec?.campaign_id || !rec?.updated_at) {
        rejected.push({ table, id: rec?.id, reason: "Enregistrement invalide" });
        continue;
      }
      if (!canWrite(req.user, table, rec)) {
        rejected.push({ table, id: rec.id, reason: "Droits insuffisants" });
        continue;
      }
      const campaign = table === "campaigns" ? db.getRecord("campaigns", rec.id) : db.getRecord("campaigns", rec.campaign_id);
      if (campaign?.locked && !(table === "campaigns" && req.user.role === "admin")) {
        rejected.push({ table, id: rec.id, reason: "Campagne verrouillée (données certifiées)" });
        continue;
      }
      const before = db.getRecord(table, rec.id);
      if (before && before.updated_at > rec.updated_at) {
        applied.push({ table, id: rec.id, stale: true });
        continue;
      }
      const toStore = { ...rec };
      // Cloisonnement (US-68) : seul l'administrateur rattache une campagne à une autre organisation.
      if (table === "campaigns") toStore.tenant_id = req.user.role === "admin" && rec.tenant_id ? rec.tenant_id : (before?.tenant_id ?? req.user.tenant);
      if (table === "observations") toStore.synced_at = before?.synced_at ?? now;
      const seq = db.putRecord(table, toStore);
      db.audit({
        at: now,
        user: req.user.name,
        role: req.user.role,
        device: req.user.device,
        tbl: table,
        record_id: rec.id,
        campaign_id: rec.campaign_id,
        action: rec.deleted ? "delete" : before ? "update" : "create",
        before: before && table !== "observations" ? before : before ? pickObs(before) : null,
        after: table === "observations" ? pickObs(toStore) : toStore,
      });
      applied.push({ table, id: rec.id, seq, synced_at: toStore.synced_at ?? null });
      touched.add(rec.campaign_id);
    }
  });
  if (touched.size) broadcast({ type: "changes", seq: db.maxSeq(), campaigns: [...touched] });
  res.json({ applied, rejected, max_seq: db.maxSeq() });
});

/* Réinitialisation d'une campagne (rechargement de la démo) : suppression logique propagée à tous les appareils */
app.post("/api/sync/reset", requireUser, (req, res) => {
  if (!["admin", "charge_etudes"].includes(req.user.role)) return res.status(403).json({ error: "Droits insuffisants" });
  const cid = String(req.body?.campaign_id ?? "");
  if (!cid) return res.status(400).json({ error: "campaign_id requis" });
  const now = new Date().toISOString();
  let n = 0;
  db.tx(() => {
    for (const t of TABLES) {
      const list = t === "campaigns" ? [db.getRecord("campaigns", cid)].filter(Boolean) : db.list(t, cid);
      for (const r of list) {
        if (r.deleted) continue;
        db.putRecord(t, { ...r, deleted: true, updated_at: now });
        n++;
      }
    }
    db.audit({ at: now, user: req.user.name, role: req.user.role, device: req.user.device, tbl: "campaigns", record_id: cid, campaign_id: cid, action: "delete", before: null, after: { reset: n } });
  });
  broadcast({ type: "changes", seq: db.maxSeq(), campaigns: [cid] });
  res.json({ ok: true, deleted: n, time: now });
});

const pickObs = (o) => ({
  id: o.id,
  pass_number: o.pass_number,
  spot_id: o.spot_id,
  status: o.status,
  plate_fragment: o.plate_fragment ?? null,
  vehicle_sig: o.vehicle_sig ?? null,
  observed_at: o.observed_at,
  was_corrected: !!o.was_corrected,
  correction_reason: o.correction_reason ?? null,
  corrected_by: o.corrected_by ?? null,
  deleted: !!o.deleted,
});

app.get("/api/sync/pull", requireUser, (req, res) => {
  const since = Number(req.query.since ?? 0) || 0;
  const LIMIT = 2000;
  const rows = db.since(since, LIMIT);
  const allowed = new Map();
  const changes = [];
  for (const r of rows) {
    const cid = r.record.campaign_id;
    if (!allowed.has(cid)) allowed.set(cid, canRead(req.user, cid));
    if (!allowed.get(cid)) continue;
    changes.push({ ...r, record: redact(req.user, r.table, r.record) });
  }
  const last = rows.length ? rows[rows.length - 1].seq : since;
  res.json({ changes, max_seq: rows.length === LIMIT ? last : Math.max(last, db.maxSeq()), more: rows.length === LIMIT });
});

/* ---------------- Jonction d'un circuit par QR code (US-21) ---------------- */

app.get("/api/v1/join/:token", (req, res) => {
  const token = String(req.params.token);
  const circuit = db.list("circuits").find((c) => c.token === token);
  if (!circuit) return res.status(404).json({ error: "Lien inconnu ou révoqué" });
  if (circuit.token_expires && circuit.token_expires < new Date().toISOString()) return res.status(404).json({ error: "Lien expiré : demandez un nouveau QR code" });
  const b = db.bundle(circuit.campaign_id);
  if (!b) return res.status(404).json({ error: "Campagne introuvable" });
  b.passruns = b.passruns.filter((p) => p.circuit_id === circuit.id);
  b.observations = b.observations.filter((o) => o.circuit_id === circuit.id);
  b.papers = [];
  b.decisions = [];
  const surveyor = circuit.surveyor || `Enquêteur ${circuit.code}`;
  const scoped = tokens.sign({ name: surveyor, role: "enqueteur", tenant: b.campaign.tenant_id ?? "default", scope: { campaign_id: b.campaign.id, circuit_id: circuit.id } }, 3 * 24 * 3600);
  res.json({ bundle: b, circuit_id: circuit.id, token: scoped, surveyor });
});

/* ---------------- Reconnaissance visuelle (US-34) ---------------- */

app.post("/api/vision", requireUser, async (req, res) => {
  try {
    const r = await describeVehicle(req.body?.image);
    res.status(r.status).json(r.body);
  } catch (e) {
    console.error("[vision]", e?.message);
    res.status(500).json({ error: "Erreur interne de reconnaissance" });
  }
});

app.post("/api/vision/places", requireUser, async (req, res) => {
  if (!["admin", "charge_etudes", "geomaticien"].includes(req.user.role)) return res.status(403).json({ error: "Réservé à la préparation de l'inventaire" });
  try {
    const r = await detectSpots(req.body?.image, req.body?.meta);
    res.status(r.status).json(r.body);
  } catch (e) {
    console.error("[vision/places]", e?.message);
    res.status(500).json({ error: "Erreur interne de détection" });
  }
});

/* ---------------- API publique v1 (US-73) ---------------- */

app.get("/api/v1/openapi.json", (req, res) => res.json(openapi));
app.get("/api/docs", (req, res) => res.type("html").send(docsHtml));

app.get("/api/v1/campaigns", requireUser, (req, res) => {
  res.json(
    db
      .list("campaigns")
      .filter((c) => canRead(req.user, c.id))
      .map((c) => ({ id: c.id, study_id: c.study_id, name: c.name, commune: c.commune, insee: c.insee, status: c.status, date_start: c.date_start, date_end: c.date_end, locked: !!c.locked })),
  );
});

/** Observation publiable : statut, horodatage, position, catégorie et couleur ; ni fragment, ni modèle, ni appareil, ni auteur. */
function anonymise(o) {
  const { plate_fragment, device_id, user, created_by, surveyor, corrected_by, field_value, ...rest } = o;
  return {
    ...rest,
    plate_fragment: null,
    vehicle_sig: o.vehicle_sig ? { type: o.vehicle_sig.type ?? null, couleur: o.vehicle_sig.couleur ?? null } : null,
    lat: o.lat != null ? Math.round(o.lat * 1e5) / 1e5 : null,
    lng: o.lng != null ? Math.round(o.lng * 1e5) / 1e5 : null,
  };
}

function withBundle(handler) {
  return (req, res) => {
    if (!canRead(req.user, req.params.id)) return res.status(403).json({ error: "Accès refusé" });
    const b = db.bundle(req.params.id);
    if (!b) return res.status(404).json({ error: "Campagne inconnue" });
    if (req.user.role === "elu") b.observations = b.observations.map((o) => redact(req.user, "observations", o));
    handler(req, res, b);
  };
}

app.get("/api/v1/campaigns/:id", requireUser, withBundle((req, res, b) => res.json(b.campaign)));

app.get(
  "/api/v1/campaigns/:id/spots",
  requireUser,
  withBundle((req, res, b) => {
    if (!lib) return res.status(503).json({ error: "Bibliothèque non compilée" });
    res.type("application/geo+json").send(JSON.stringify(lib.spotsGeoJSON(b, req.query.crs === "2154" ? "EPSG:2154" : "EPSG:4326")));
  }),
);

app.get(
  "/api/v1/campaigns/:id/observations",
  requireUser,
  withBundle((req, res, b) => {
    if (req.query.pass) b.observations = b.observations.filter((o) => String(o.pass_number) === String(req.query.pass));
    // Open data (US-73) : aucune trace d'identification de véhicule, d'appareil ou d'enquêteur
    if (req.query.anonymise === "1" || req.query.anonymise === "true") b.observations = b.observations.map(anonymise);
    if (req.query.format === "csv") {
      if (!lib) return res.status(503).json({ error: "Bibliothèque non compilée" });
      res.setHeader("Content-Disposition", `attachment; filename="observations_${b.campaign.study_id}.csv"`);
      return res.type("text/csv; charset=utf-8").send(lib.observationsToCsv(b));
    }
    if (req.query.format === "geojson") {
      if (!lib) return res.status(503).json({ error: "Bibliothèque non compilée" });
      return res.type("application/geo+json").send(JSON.stringify(lib.observationsGeoJSON(b, b.observations)));
    }
    res.json(b.observations);
  }),
);

app.get(
  "/api/v1/campaigns/:id/ratios",
  requireUser,
  withBundle((req, res, b) => {
    if (!lib) return res.status(503).json({ error: "Bibliothèque non compilée" });
    const a = lib.analyse(b);
    res.json({
      campaign: b.campaign.study_id,
      capacity: a.totalCapacity,
      place_heures: a.placeHours,
      ratios: lib.ratios(a, { densite: b.campaign.fiche?.densiteCommerciale, areaHa: b.campaign.area_ha }),
      respect: lib.respectRatios(b.observations),
    });
  }),
);

app.get(
  "/api/v1/campaigns/:id/grid",
  requireUser,
  withBundle((req, res, b) => {
    if (!lib) return res.status(503).json({ error: "Bibliothèque non compilée" });
    const a = lib.analyse(b, { display: req.query.display === "egal" ? "egal" : "identifiant" });
    res.json({
      passes: a.passes,
      rows: a.rows.map((r) => ({ id: r.spot.code, reglementation: r.spot.regulation, cells: r.cells.map((c) => ({ text: c.text, kind: c.kind, changed: c.changed })) })),
      stats: a.stats.map((s) => ({ heure: s.pass.hour, releve: s.surveyed, occupees: s.occupied, capacite: s.capacity, taux: s.pct, hors_case: s.offSpot, entrees: s.arrivals, sorties: s.departures, classes: s.byClass })),
    });
  }),
);

app.get(
  "/api/v1/campaigns/:id/troncons",
  requireUser,
  withBundle((req, res, b) => {
    if (!lib) return res.status(503).json({ error: "Bibliothèque non compilée" });
    const rows = lib.tronconIndicators(b, lib.analyse(b));
    if (req.query.format === "csv") {
      res.setHeader("Content-Disposition", `attachment; filename="indicateurs_troncons_${b.campaign.study_id}.csv"`);
      return res.type("text/csv; charset=utf-8").send(lib.indicatorsCsv(rows));
    }
    res.json({ campaign: b.campaign.study_id, troncons: rows });
  }),
);

app.get(
  "/api/v1/campaigns/:id/audit",
  requireUser,
  withBundle((req, res, b) => res.json(db.auditOf(b.campaign.id, Number(req.query.limit ?? 500)))),
);

/* Présence des enquêteurs (cockpit US-65) */
const presence = new Map();
app.get("/api/presence", requireUser, (req, res) => res.json([...presence.values()]));

/* ---------------- Fichiers de l'application ---------------- */

const dist = path.join(root, "dist");
if (fs.existsSync(dist)) {
  app.use(
    express.static(dist, {
      setHeaders(res, file) {
        if (file.endsWith("sw.js") || file.endsWith("index.html") || file.endsWith("precache-manifest.json")) res.setHeader("Cache-Control", "no-cache");
        else if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }),
  );
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  app.get("/", (req, res) => res.type("text").send("Application non construite : lancez `npm run build` (ou `npm run dev` pour le développement)."));
}

/* ---------------- Serveurs HTTP, HTTPS et WebSocket ---------------- */

const sockets = new Set();
function broadcast(msg) {
  const s = JSON.stringify(msg);
  for (const ws of sockets) if (ws.readyState === 1) ws.send(s);
}

function attachWs(server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (ws) => {
    sockets.add(ws);
    ws.send(JSON.stringify({ type: "hello", seq: db.maxSeq(), presence: [...presence.values()] }));
    ws.on("message", (data) => {
      try {
        const msg = JSON.parse(String(data));
        if (msg.type === "presence" && msg.device_id) {
          presence.set(msg.device_id, { ...msg, at: new Date().toISOString() });
          broadcast({ type: "presence", presence: [...presence.values()] });
        }
      } catch {
        /* ignoré */
      }
    });
    ws.on("close", () => sockets.delete(ws));
  });
}

async function tlsOptions() {
  const dir = path.join(DATA, "tls");
  fs.mkdirSync(dir, { recursive: true });
  const ips = lanAddresses();
  const infoFile = path.join(dir, "info.json");
  const info = fs.existsSync(infoFile) ? JSON.parse(fs.readFileSync(infoFile, "utf8")) : null;
  if (!info || JSON.stringify(info.ips) !== JSON.stringify(ips) || !fs.existsSync(path.join(dir, "key.pem"))) {
    const pems = await selfsigned.generate([{ name: "commonName", value: "atelier-stationnement.local" }], {
      keySize: 2048,
      algorithm: "sha256",
      notAfterDate: new Date(Date.now() + 365 * 24 * 3600 * 1000),
      extensions: [
        { name: "basicConstraints", cA: false },
        { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
        { name: "subjectAltName", altNames: [{ type: 2, value: "localhost" }, { type: 7, ip: "127.0.0.1" }, ...ips.map((ip) => ({ type: 7, ip }))] },
      ],
    });
    fs.writeFileSync(path.join(dir, "key.pem"), pems.private);
    fs.writeFileSync(path.join(dir, "cert.pem"), pems.cert);
    fs.writeFileSync(infoFile, JSON.stringify({ ips }));
  }
  return { key: fs.readFileSync(path.join(dir, "key.pem")), cert: fs.readFileSync(path.join(dir, "cert.pem")) };
}

const http = createHttp(app);
attachWs(http);
http.listen(PORT, () => {
  console.log(`Atelier Stationnement — http://localhost:${PORT}  (authentification ${AUTH ? "activée" : "désactivée : mode atelier"})`);
});

if (process.env.HTTPS !== "off") {
  try {
    const https = createHttps(await tlsOptions(), app);
    attachWs(https);
    https.listen(HTTPS_PORT, () => {
      for (const ip of lanAddresses()) console.log(`Téléphones (même Wi-Fi) — https://${ip}:${HTTPS_PORT}  (certificat local à accepter une fois)`);
    });
  } catch (e) {
    console.warn("[https] désactivé :", e.message);
  }
}
