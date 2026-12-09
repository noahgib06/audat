import { useEffect, useState } from "react";
import type { BaseRecord, CampaignBundle, TableName } from "../types";
import { REPLICATED_TABLES } from "../types";
import { db, getMeta, setMeta, tableOf } from "./local";
import { deviceId, getSession, importBundle, setSession, type UserSession } from "./store";

/**
 * Synchronisation (US-22, US-65) : file d'attente locale poussée au serveur dès que le réseau revient,
 * récupération des changements par numéro de séquence, notifications temps réel par WebSocket.
 * `observed_at` (horodatage de capture) n'est jamais modifié ; le serveur renseigne `synced_at`.
 */

export interface SyncState {
  online: boolean; // navigator.onLine
  server: boolean; // serveur joignable
  pending: number;
  lastSync: string | null;
  error: string | null;
  lanUrls: string[];
  auth: boolean;
  vision: boolean;
  visionProvider: "gemini" | "claude" | null; // service de reconnaissance visuelle du serveur
}

let state: SyncState = { online: navigator.onLine, server: false, pending: 0, lastSync: null, error: null, lanUrls: [], auth: false, vision: false, visionProvider: null };
const subs = new Set<(s: SyncState) => void>();
const set = (p: Partial<SyncState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f(state));
};
export const getSyncState = () => state;

export function useSyncState(): SyncState {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    return () => {
      subs.delete(setS);
    };
  }, []);
  return s;
}

/** Messages temps réel reçus (présence des enquêteurs, etc.). */
type WsListener = (msg: any) => void;
const wsListeners = new Set<WsListener>();
export function onWs(l: WsListener) {
  wsListeners.add(l);
  return () => {
    wsListeners.delete(l);
  };
}

const apiBase = () => (localStorage.getItem("api_base") ?? "").replace(/\/$/, "");
export const apiUrl = (p: string) => `${apiBase()}${p}`;

export function authHeaders(): Record<string, string> {
  const s = getSession();
  const h: Record<string, string> = { "Content-Type": "application/json", "X-Device-Id": deviceId(), "X-User": encodeURIComponent(s.name) };
  if (s.token) h.Authorization = `Bearer ${s.token}`;
  return h;
}

async function fetchJson(path: string, init: RequestInit = {}, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(apiUrl(path), { ...init, headers: { ...authHeaders(), ...(init.headers ?? {}) }, signal: ctrl.signal });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(body.error ?? `HTTP ${r.status}`), { status: r.status });
    return body;
  } finally {
    clearTimeout(t);
  }
}

export async function checkServer(): Promise<boolean> {
  try {
    const h = await fetchJson("/api/health", {}, 3000);
    set({ server: true, lanUrls: h.lanUrls ?? [], auth: !!h.auth, vision: !!h.vision, visionProvider: h.vision_provider ?? null, error: null });
    return true;
  } catch {
    set({ server: false });
    return false;
  }
}

let pushing = false;
export async function push(): Promise<number> {
  if (pushing || !state.server) return 0;
  pushing = true;
  let sent = 0;
  try {
    for (;;) {
      const batch = await db.outbox.orderBy("seq").limit(300).toArray();
      if (!batch.length) break;
      // ne garder que la dernière version de chaque enregistrement du lot
      const last = new Map<string, (typeof batch)[number]>();
      for (const it of batch) last.set(`${it.table}|${it.id}`, it);
      const res = await fetchJson("/api/sync/push", {
        method: "POST",
        body: JSON.stringify({ device_id: deviceId(), changes: [...last.values()].map((i) => ({ table: i.table, record: i.record })) }),
      });
      await db.transaction("rw", [db.outbox, db.observations], async () => {
        await db.outbox.bulkDelete(batch.map((b) => b.seq!));
        for (const a of res.applied ?? []) {
          if (a.table === "observations" && a.synced_at) await db.observations.update(a.id, { synced_at: a.synced_at });
        }
      });
      if (res.rejected?.length) set({ error: `${res.rejected.length} modification(s) refusée(s) : ${res.rejected[0].reason}` });
      sent += batch.length;
    }
  } catch (e: any) {
    set({ error: e.message });
    if (e.status === 401) set({ error: "Session expirée : reconnectez-vous." });
  } finally {
    pushing = false;
    set({ pending: await db.outbox.count() });
  }
  return sent;
}

let pulling = false;
export async function pull(): Promise<number> {
  if (pulling || !state.server) return 0;
  pulling = true;
  let got = 0;
  try {
    for (;;) {
      const since = await getMeta<number>(`seq:${apiBase()}`, 0);
      const res = await fetchJson(`/api/sync/pull?since=${since}`);
      const changes: { table: TableName; record: BaseRecord; seq: number }[] = res.changes ?? [];
      if (changes.length) {
        const pendingKeys = new Set((await db.outbox.toArray()).map((o) => `${o.table}|${o.id}`));
        await db.transaction("rw", REPLICATED_TABLES.map(tableOf), async () => {
          for (const c of changes) {
            if (!REPLICATED_TABLES.includes(c.table)) continue;
            if (pendingKeys.has(`${c.table}|${c.record.id}`)) continue; // la version locale non poussée prime
            const t = tableOf(c.table);
            const local = await t.get(c.record.id);
            if (!local || local.updated_at <= c.record.updated_at) await t.put(c.record);
          }
        });
        got += changes.length;
      }
      await setMeta(`seq:${apiBase()}`, res.max_seq ?? since);
      if (!res.more) break;
    }
    set({ lastSync: new Date().toISOString(), error: null });
  } catch (e: any) {
    set({ error: e.message });
  } finally {
    pulling = false;
  }
  return got;
}

export async function syncNow() {
  if (!(await checkServer())) return;
  // serveur avec comptes et pas de session : rien à échanger avant la connexion (les saisies restent dans la file locale)
  if (state.auth && !getSession().token) return set({ error: "Connexion requise pour synchroniser (Administration)" });
  await push();
  await pull();
}

/* ---------------- WebSocket ---------------- */

let ws: WebSocket | null = null;
let wsRetry = 1000;
function connectWs() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  const base = apiBase() || location.origin;
  const url = base.replace(/^http/, "ws") + "/ws";
  try {
    ws = new WebSocket(url);
  } catch {
    return;
  }
  ws.onopen = () => {
    wsRetry = 1000;
    set({ server: true });
    syncNow();
  };
  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === "changes" && (!state.auth || getSession().token)) pull();
      wsListeners.forEach((l) => l(msg));
    } catch {
      /* message ignoré */
    }
  };
  ws.onclose = () => {
    ws = null;
    setTimeout(connectWs, wsRetry);
    wsRetry = Math.min(30000, wsRetry * 2);
  };
  ws.onerror = () => ws?.close();
}

export function sendWs(msg: unknown) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

let started = false;
export function startSync() {
  if (started) return;
  started = true;
  window.addEventListener("online", () => {
    set({ online: true });
    syncNow();
  });
  window.addEventListener("offline", () => set({ online: false, server: false }));
  db.outbox.count().then((n) => set({ pending: n }));
  db.outbox.hook("creating", () => {
    setTimeout(async () => {
      set({ pending: await db.outbox.count() });
      if (state.server && (!state.auth || getSession().token)) push();
    }, 50);
  });
  syncNow().then(connectWs);
  setInterval(() => {
    if (navigator.onLine) syncNow();
  }, 15000);
}

/* ---------------- Jonction d'un circuit par QR code (US-21) ---------------- */

export async function joinWithToken(token: string): Promise<{ campaign_id: string; circuit_id: string }> {
  const res = await fetchJson(`/api/v1/join/${encodeURIComponent(token)}`, {}, 10000);
  const b: CampaignBundle = res.bundle;
  await importBundle(b, { enqueue: false });
  const s: UserSession = { name: res.surveyor ?? "Enquêteur", role: "enqueteur", token: res.token, scope: { campaign_id: b.campaign.id, circuit_id: res.circuit_id } };
  await setSession(s);
  await setMeta(`seq:${apiBase()}`, 0);
  return { campaign_id: b.campaign.id, circuit_id: res.circuit_id };
}

export async function login(name: string, pin: string): Promise<UserSession> {
  const res = await fetchJson("/api/auth/login", { method: "POST", body: JSON.stringify({ name, pin }) });
  const s: UserSession = { name: res.user.name, role: res.user.role, token: res.token, tenant_id: res.user.tenant_id };
  await setSession(s);
  await setMeta(`seq:${apiBase()}`, 0); // nouvelle identité : relecture complète de ce qu'elle a le droit de voir
  void syncNow();
  return s;
}

export async function logout() {
  await setSession({ name: "Poste local", role: "charge_etudes", token: null, tenant_id: undefined, scope: null });
  await setMeta(`seq:${apiBase()}`, 0);
}

export async function apiGet(path: string) {
  return fetchJson(path);
}
export async function apiPost(path: string, body: unknown, timeoutMs = 15000) {
  return fetchJson(path, { method: "POST", body: JSON.stringify(body) }, timeoutMs);
}
