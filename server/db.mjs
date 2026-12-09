import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Stockage serveur (SQLite intégré à Node) : un enregistrement JSON par ligne, numéro de séquence global
 * pour la synchronisation incrémentale, journal d'audit (US-67), comptes et rôles (US-69), organisations (US-68).
 */
export const TABLES = ["campaigns", "sectors", "troncons", "spots", "circuits", "passruns", "observations", "decisions", "papers", "surveys"];

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "atelier.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS records (
      tbl TEXT NOT NULL, id TEXT NOT NULL, campaign_id TEXT NOT NULL,
      data TEXT NOT NULL, updated_at TEXT NOT NULL, seq INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (tbl, id)
    );
    CREATE INDEX IF NOT EXISTS records_seq ON records(seq);
    CREATE INDEX IF NOT EXISTS records_campaign ON records(tbl, campaign_id);
    CREATE TABLE IF NOT EXISTS audit (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, role TEXT, device TEXT,
      tbl TEXT, record_id TEXT, campaign_id TEXT, action TEXT, before TEXT, after TEXT
    );
    CREATE INDEX IF NOT EXISTS audit_campaign ON audit(campaign_id, seq);
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT UNIQUE, role TEXT, pin_hash TEXT, tenant_id TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS tenants (id TEXT PRIMARY KEY, name TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  `);
  const getMeta = db.prepare("SELECT value FROM meta WHERE key = ?");
  const setMeta = db.prepare("INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  if (!getMeta.get("seq")) setMeta.run("seq", "0");
  if (!db.prepare("SELECT 1 FROM tenants WHERE id = 'default'").get()) db.prepare("INSERT INTO tenants VALUES('default', 'Organisation par défaut', ?)").run(new Date().toISOString());

  const stmt = {
    get: db.prepare("SELECT data, updated_at, seq FROM records WHERE tbl = ? AND id = ?"),
    upsert: db.prepare(`INSERT INTO records(tbl, id, campaign_id, data, updated_at, seq, deleted) VALUES(?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(tbl, id) DO UPDATE SET campaign_id = excluded.campaign_id, data = excluded.data, updated_at = excluded.updated_at, seq = excluded.seq, deleted = excluded.deleted`),
    since: db.prepare("SELECT tbl, data, seq FROM records WHERE seq > ? ORDER BY seq LIMIT ?"),
    byCampaign: db.prepare("SELECT data FROM records WHERE tbl = ? AND campaign_id = ? AND deleted = 0"),
    allOf: db.prepare("SELECT data FROM records WHERE tbl = ? AND deleted = 0"),
    audit: db.prepare("INSERT INTO audit(at, user, role, device, tbl, record_id, campaign_id, action, before, after) VALUES(?,?,?,?,?,?,?,?,?,?)"),
    auditOf: db.prepare("SELECT * FROM audit WHERE campaign_id = ? ORDER BY seq DESC LIMIT ?"),
  };

  const nextSeq = () => {
    const n = Number(getMeta.get("seq").value) + 1;
    setMeta.run("seq", String(n));
    return n;
  };

  return {
    raw: db,
    maxSeq: () => Number(getMeta.get("seq").value),
    getRecord(tbl, id) {
      const r = stmt.get.get(tbl, id);
      return r ? JSON.parse(r.data) : null;
    },
    putRecord(tbl, rec) {
      const seq = nextSeq();
      stmt.upsert.run(tbl, rec.id, rec.campaign_id, JSON.stringify(rec), rec.updated_at, seq, rec.deleted ? 1 : 0);
      return seq;
    },
    since(seq, limit = 2000) {
      return stmt.since.all(seq, limit).map((r) => ({ table: r.tbl, record: JSON.parse(r.data), seq: r.seq }));
    },
    list(tbl, campaignId) {
      const rows = campaignId ? stmt.byCampaign.all(tbl, campaignId) : stmt.allOf.all(tbl);
      return rows.map((r) => JSON.parse(r.data));
    },
    bundle(campaignId) {
      const campaign = this.getRecord("campaigns", campaignId);
      if (!campaign || campaign.deleted) return null;
      const b = { campaign };
      for (const t of TABLES) if (t !== "campaigns") b[t] = this.list(t, campaignId);
      return b;
    },
    audit(entry) {
      const slim = (r) => {
        if (!r) return null;
        const { geom, perimeter, passes, ...rest } = r;
        return JSON.stringify(rest);
      };
      stmt.audit.run(entry.at, entry.user, entry.role, entry.device ?? null, entry.tbl, entry.record_id, entry.campaign_id, entry.action, slim(entry.before), slim(entry.after));
    },
    auditOf(campaignId, limit = 500) {
      return stmt.auditOf.all(campaignId, limit).map((r) => ({ ...r, before: r.before ? JSON.parse(r.before) : null, after: r.after ? JSON.parse(r.after) : null }));
    },
    tx(fn) {
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    meta: { get: (k) => getMeta.get(k)?.value ?? null, set: (k, v) => setMeta.run(k, v) },
  };
}

/* ---------------- Comptes et jetons ---------------- */

export function hashPin(pin, salt = crypto.randomBytes(16).toString("hex")) {
  const h = crypto.scryptSync(String(pin), salt, 32).toString("hex");
  return `${salt}:${h}`;
}
export function checkPin(pin, stored) {
  const [salt, h] = String(stored).split(":");
  const test = crypto.scryptSync(String(pin), salt, 32).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(h, "hex"), Buffer.from(test, "hex"));
}

export function tokenSigner(secret) {
  const b64 = (s) => Buffer.from(s).toString("base64url");
  return {
    sign(payload, ttlSec) {
      const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }));
      const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
      return `${body}.${sig}`;
    },
    verify(token) {
      const [body, sig] = String(token).split(".");
      if (!body || !sig) return null;
      const exp = crypto.createHmac("sha256", secret).update(body).digest("base64url");
      if (sig.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) return null;
      const p = JSON.parse(Buffer.from(body, "base64url").toString());
      if (p.exp < Date.now() / 1000) return null;
      return p;
    },
  };
}
