import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import type { BaseRecord, Campaign, CampaignBundle, ID, TableName } from "../types";
import { REPLICATED_TABLES } from "../types";
import { db, getMeta, loadBundle, setMeta, tableOf } from "./local";

/* ---------------- Identité locale (US-69) ---------------- */

export type Role = "admin" | "charge_etudes" | "geomaticien" | "enqueteur" | "elu";

export const ROLES: { id: Role; label: string; hint: string }[] = [
  { id: "admin", label: "Administrateur", hint: "Tous droits, gestion des comptes et des organisations" },
  { id: "charge_etudes", label: "Chargé d'études", hint: "Campagnes, analyses, validation et verrouillage" },
  { id: "geomaticien", label: "Géomaticien", hint: "Inventaire, tronçons, circuits, imports / exports" },
  { id: "enqueteur", label: "Enquêteur", hint: "Saisie terrain sur ses circuits uniquement" },
  { id: "elu", label: "Élu (lecture seule)", hint: "Tableaux de bord agrégés, sans fragments de plaque" },
];

export interface UserSession {
  name: string;
  role: Role;
  token?: string | null;
  tenant_id?: string;
  scope?: { campaign_id: ID; circuit_id: ID } | null;
}

let session: UserSession = { name: "Poste local", role: "charge_etudes" };
const listeners = new Set<() => void>();

export async function initSession() {
  session = await getMeta<UserSession>("session", session);
  return session;
}
export const getSession = () => session;
export async function setSession(s: UserSession) {
  session = s;
  await setMeta("session", s);
  listeners.forEach((l) => l());
}
export function onSession(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Droits d'écriture par rôle et par table (miroir des contrôles serveur). */
export function canWrite(table: TableName, role: Role = session.role): boolean {
  if (role === "admin" || role === "charge_etudes") return true;
  if (role === "elu") return false;
  if (role === "geomaticien") return ["spots", "troncons", "sectors", "circuits", "campaigns"].includes(table);
  if (role === "enqueteur") return ["observations", "passruns", "papers", "surveys"].includes(table); // enquêtes : recherche et cordon
  return false;
}

export function deviceId(): string {
  let id = localStorage.getItem("device_id");
  if (!id) {
    id = "dev-" + uid().slice(0, 8);
    localStorage.setItem("device_id", id);
  }
  return id;
}

/** UUID v4 ; `crypto.randomUUID` n'existe qu'en contexte sécurisé (HTTPS), d'où le repli pour un téléphone en HTTP local. */
export function uid(): string {
  if (typeof crypto.randomUUID === "function" && globalThis.isSecureContext !== false) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export const nowIso = () => new Date().toISOString();

/* ---------------- Écritures (outbox + journal) ---------------- */

export class LockedError extends Error {
  constructor() {
    super("Campagne verrouillée : les données certifiées ne peuvent plus être modifiées.");
  }
}

async function assertUnlocked(table: TableName, rec: BaseRecord) {
  const c = await db.campaigns.get(rec.campaign_id);
  if (!c?.locked) return;
  if (table === "campaigns" && session.role === "admin") return; // seul l'administrateur peut déverrouiller
  throw new LockedError();
}

export async function put<T extends BaseRecord>(table: TableName, rec: T, opts: { audit?: boolean; keepTimestamp?: boolean } = {}): Promise<T> {
  const t = tableOf(table);
  const r = { ...rec, updated_at: opts.keepTimestamp && rec.updated_at ? rec.updated_at : nowIso() } as T;
  await assertUnlocked(table, r);
  await db.transaction("rw", [t, db.outbox, db.audit], async () => {
    const before = await t.get(r.id);
    await t.put(r);
    await db.outbox.add({ table, id: r.id, campaign_id: r.campaign_id, record: r, queued_at: r.updated_at });
    if (opts.audit !== false) {
      await db.audit.add({
        at: r.updated_at,
        user: session.name,
        role: session.role,
        table,
        record_id: r.id,
        campaign_id: r.campaign_id,
        action: r.deleted ? "delete" : before ? "update" : "create",
        before: before ? slim(before) : undefined,
        after: slim(r),
      });
    }
  });
  return r;
}

export async function putMany<T extends BaseRecord>(table: TableName, recs: T[]): Promise<void> {
  if (!recs.length) return;
  const t = tableOf(table);
  const ts = nowIso();
  const rs = recs.map((r) => ({ ...r, updated_at: ts }));
  await assertUnlocked(table, rs[0]);
  await db.transaction("rw", [t, db.outbox, db.audit], async () => {
    await t.bulkPut(rs);
    await db.outbox.bulkAdd(rs.map((r) => ({ table, id: r.id, campaign_id: r.campaign_id, record: r, queued_at: ts })));
    await db.audit.add({ at: ts, user: session.name, role: session.role, table, record_id: `${rs.length} enregistrements`, campaign_id: rs[0].campaign_id, action: "update" });
  });
}

export async function softDelete(table: TableName, id: ID) {
  const r = await tableOf(table).get(id);
  if (r) await put(table, { ...r, deleted: true });
}

/** Retire les géométries volumineuses du journal d'audit. */
function slim(r: any) {
  if (!r || typeof r !== "object") return r;
  const { geom, perimeter, passes, ...rest } = r;
  return { ...rest, ...(geom ? { geom: "…" } : {}), ...(perimeter ? { perimeter: "…" } : {}) };
}

/** Import d'un lot complet (démo, jonction par QR code, synchronisation). */
export async function importBundle(b: CampaignBundle, opts: { enqueue: boolean }) {
  await db.transaction("rw", [...REPLICATED_TABLES.map(tableOf), db.outbox], async () => {
    const map: [TableName, BaseRecord[]][] = [
      ["campaigns", [b.campaign]],
      ["sectors", b.sectors],
      ["troncons", b.troncons],
      ["spots", b.spots],
      ["circuits", b.circuits],
      ["passruns", b.passruns],
      ["observations", b.observations],
      ["decisions", b.decisions],
      ["papers", b.papers],
      ["surveys", b.surveys],
    ];
    for (const [table, recs] of map) {
      if (!recs.length) continue;
      await tableOf(table).bulkPut(recs);
      if (opts.enqueue) await db.outbox.bulkAdd(recs.map((r) => ({ table, id: r.id, campaign_id: r.campaign_id, record: r, queued_at: r.updated_at })));
    }
  });
}

/** Efface localement toutes les données d'une campagne (sans propager). */
export async function purgeLocalCampaign(id: ID) {
  await db.transaction("rw", [...REPLICATED_TABLES.map(tableOf), db.outbox], async () => {
    for (const t of REPLICATED_TABLES) {
      if (t === "campaigns") await db.campaigns.delete(id);
      else await tableOf(t).where("campaign_id").equals(id).delete();
    }
    await db.outbox.where("campaign_id").equals(id).delete();
  });
}

/* ---------------- Lectures réactives ---------------- */

/** Cloisonnement côté interface (US-68), miroir du filtrage serveur : un compte d'organisation ne voit que ses campagnes, l'administrateur de l'agence voit tout. */
export function visibleCampaign(c: Campaign, s: UserSession = session): boolean {
  if (s.scope) return c.id === s.scope.campaign_id;
  if (!s.token || s.role === "admin") return true;
  return (c.tenant_id ?? "default") === (s.tenant_id ?? "default");
}

export function useSession(): UserSession {
  const [s, setS] = useState(session);
  useEffect(() => onSession(() => setS(session)), []);
  return s;
}

export function useCampaigns(): Campaign[] | undefined {
  const s = useSession();
  return useLiveQuery(async () => (await db.campaigns.toArray()).filter((c) => !c.deleted && visibleCampaign(c, s)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)), [s]);
}

export function useBundle(campaignId: ID | undefined): CampaignBundle | null | undefined {
  return useLiveQuery(async () => (campaignId ? await loadBundle(campaignId) : null), [campaignId]);
}

export function usePendingCount(): number {
  return useLiveQuery(() => db.outbox.count(), []) ?? 0;
}
