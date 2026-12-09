import Dexie, { type Table } from "dexie";
import type {
  Campaign,
  CampaignBundle,
  Circuit,
  ID,
  MatchDecision,
  Observation,
  PaperSheet,
  PassRun,
  Sector,
  Spot,
  SurveyRecord,
  TableName,
  Troncon,
} from "../types";

/** Stockage local IndexedDB (US-22) : la saisie terrain fonctionne intégralement hors connexion. */
export interface OutboxItem {
  seq?: number;
  table: TableName;
  id: ID;
  campaign_id: ID;
  record: unknown;
  queued_at: string;
}

export interface LocalAudit {
  seq?: number;
  at: string;
  user: string;
  role: string;
  table: TableName;
  record_id: ID;
  campaign_id: ID;
  action: "create" | "update" | "delete";
  before?: unknown;
  after?: unknown;
}

class LocalDB extends Dexie {
  campaigns!: Table<Campaign, string>;
  sectors!: Table<Sector, string>;
  troncons!: Table<Troncon, string>;
  spots!: Table<Spot, string>;
  circuits!: Table<Circuit, string>;
  passruns!: Table<PassRun, string>;
  observations!: Table<Observation, string>;
  decisions!: Table<MatchDecision, string>;
  papers!: Table<PaperSheet, string>;
  surveys!: Table<SurveyRecord, string>;
  outbox!: Table<OutboxItem, number>;
  audit!: Table<LocalAudit, number>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super("atelier-stationnement");
    this.version(1).stores({
      campaigns: "id, updated_at",
      sectors: "id, campaign_id",
      troncons: "id, campaign_id",
      spots: "id, campaign_id",
      circuits: "id, campaign_id",
      passruns: "id, campaign_id, circuit_id",
      observations: "id, campaign_id, circuit_id, [campaign_id+pass_number]",
      decisions: "id, campaign_id",
      papers: "id, campaign_id",
      surveys: "id, campaign_id",
      outbox: "++seq, table, id, campaign_id",
      audit: "++seq, campaign_id, at",
      meta: "key",
    });
  }
}

export const db = new LocalDB();

export const tableOf = (t: TableName) => (db as unknown as Record<TableName, Table<any, string>>)[t];

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const r = await db.meta.get(key);
  return (r?.value as T) ?? fallback;
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });

export async function loadBundle(campaignId: ID): Promise<CampaignBundle | null> {
  const campaign = await db.campaigns.get(campaignId);
  if (!campaign || campaign.deleted) return null;
  const by = <T extends { deleted?: boolean }>(t: Table<T, string>) =>
    t
      .where("campaign_id")
      .equals(campaignId)
      .toArray()
      .then((x) => x.filter((r) => !r.deleted));
  const [spots, troncons, sectors, circuits, passruns, observations, decisions, papers, surveys] = await Promise.all([
    by(db.spots),
    by(db.troncons),
    by(db.sectors),
    by(db.circuits),
    by(db.passruns),
    by(db.observations),
    by(db.decisions),
    by(db.papers),
    by(db.surveys),
  ]);
  circuits.sort((a, b) => a.code.localeCompare(b.code));
  return { campaign, spots, troncons, sectors, circuits, passruns, observations, decisions, papers, surveys };
}
