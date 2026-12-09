/**
 * Modèle de données de la plateforme (EPIC 1 à 12).
 * Géométries en GeoJSON WGS84 (EPSG:4326, ordre [lng, lat]).
 * Chaque enregistrement répliqué porte `id`, `campaign_id`, `updated_at` (ISO) et `deleted` éventuel.
 */
export type ID = string;
export type LngLat = [number, number];

export interface Polygon { type: "Polygon"; coordinates: LngLat[][] }
export interface LineString { type: "LineString"; coordinates: LngLat[] }
export interface Point { type: "Point"; coordinates: LngLat }

export interface BaseRecord {
  id: ID;
  campaign_id: ID;
  updated_at: string;
  deleted?: boolean;
}

/* ---------------- EPIC 1 — Campagne ---------------- */

export type CampaignStatus = "brouillon" | "preparation" | "terrain" | "cloturee";
export type Protocol = "occupation_rotation" | "inventaire" | "occupation_respect" | "livraison" | "temps_recherche";
export type IdMode = "RGPD_VISUAL_ONLY" | "PARTIAL_PLATE_FRAGMENT" | "HYBRID";

export interface ScheduleConfig {
  start: string; // "06:00"
  end: string; // "20:00"
  stepMin: number; // 60, 30, 20, 10, 180, 240
  night: boolean; // passages de nuit 00:30–05:30 (résidents)
  lunchBreak: boolean; // pause 12:00–14:00
  maxLoopMin: number; // durée max d'une boucle (60 min)
}

export interface PassDef {
  number: number; // 1..n
  hour: string; // "07:00"
  label: string; // "Passage 01 - 07:00"
  night?: boolean;
}

export interface Fiche {
  position?: "IH" | "TIH" | "TEH" | "EH" | "PR";
  densiteCommerciale?: "A" | "B" | "C" | "D" | "E";
  activites?: string[]; // B H E M S W
  generateurs?: string[]; // gare, hôpital, université, centre commercial, stade
  etages?: number; // nombre moyen d'étages du bâti
  population?: number;
  typologie?: "ville_centre" | "ville_moyenne" | "littoral_touristique" | "periurbain" | "bourg"; // groupes de communes comparables (US-68)
  emplois?: number;
  equipements?: string;
  transports?: string;
  notes?: string;
}

export interface CampaignEvent {
  id: ID;
  at: string; // ISO
  kind: "meteo" | "evenement" | "incident";
  code?: string; // N G PF PL C B
  text: string;
}

export interface Campaign extends BaseRecord {
  study_id: string;
  name: string;
  commune: string;
  insee: string;
  client: string; // maîtrise d'ouvrage
  operator: string; // prestataire
  contact?: string | null; // service mobilité / DPO affiché sur l'ordre de mission (US-38)
  retention?: string | null; // durée de conservation des observations brutes (notice art. 13)
  date_start: string; // YYYY-MM-DD
  date_end: string;
  status: CampaignStatus;
  protocols: Protocol[];
  perimeter?: Polygon | null;
  area_ha?: number | null;
  buffer_m?: number; // zone tampon avant/après (US-60)
  schedule: ScheduleConfig;
  passes: PassDef[];
  id_mode: IdMode;
  fragment_rule?: "first4" | "digits3" | "first5";
  fiche: Fiche;
  events: CampaignEvent[];
  parent_study_id?: string | null;
  center: [number, number]; // [lat, lng]
  zoom: number;
  locked?: boolean;
  locked_at?: string | null;
  locked_by?: string | null;
  lock_hash?: string | null; // empreinte SHA-256 du jeu de données certifié (US-67)
  tenant_id?: string;
  created_at: string;
  demo?: "jury" | "journee" | null;
  numbering?: NumberingConfig;
}

export interface NumberingConfig {
  placePrefix: string; // "P"
  sectionPrefix: string; // "S"
  start: number;
  step: number;
  digits: number;
  parity: "none" | "pair" | "impair";
}

/* ---------------- EPIC 2 — Inventaire ---------------- */

export type SpotKind = "place" | "section_non_materialisee";
export type Orientation = "creneau" | "bataille" | "epi45" | "epi-45";

export type Regulation =
  | "gratuit"
  | "payant_rotatif"
  | "payant_longue_duree"
  | "payant_mixte_residentiel"
  | "zone_bleue"
  | "zone_matin_apres_midi"
  | "livraison"
  | "taxi"
  | "pmr"
  | "irve"
  | "autopartage"
  | "deux_roues"
  | "police"
  | "interdit_arret_bus"
  | "interdit_passage_pieton"
  | "interdit_bateau"
  | "interdit_trottoir";

export type Verification = "a_verifier" | "valide" | "verifie_terrain";

export interface SpotEquipment {
  bateau?: boolean; // abaissé de trottoir
  potelets?: boolean;
  irve?: boolean;
  arceaux_velo?: boolean;
  horodateur?: boolean;
  note?: string;
}

export interface Spot extends BaseRecord {
  code: string; // P01 / S01 — clé de jointure CSV ↔ GeoJSON
  kind: SpotKind;
  geom: Polygon | LineString;
  center: [number, number]; // [lat, lng]
  heading: number; // degrés, azimut du grand côté de la place (0 = nord)
  orientation: Orientation;
  length_m: number; // 5.00
  width_m: number; // 2.20
  capacity: number; // 1 pour une place ; floor(longueur/5) pour une section
  capacity_override?: number | null;
  regulation: Regulation;
  verification: Verification;
  source: "manuel" | "ia" | "import" | "demo";
  confidence?: number | null; // détection IA
  occluded?: boolean; // canopée / ombre (US-09)
  row_id?: ID | null;
  troncon_id?: ID | null;
  sector_id?: ID | null;
  side?: "pair" | "impair" | "terre_plein" | null;
  street?: string | null;
  equipment?: SpotEquipment;
  notes?: string;
  sort_key?: number; // projection le long de la rue (US-14)
}

/* ---------------- EPIC 3 — Tronçons, secteurs, circuits ---------------- */

export interface Sector extends BaseRecord {
  code: string;
  name: string;
}

export interface Troncon extends BaseRecord {
  code: string; // T01
  street: string;
  side: "pair" | "impair" | "terre_plein" | "les_deux";
  sector_id?: ID | null;
  geom: LineString;
  densite_commerciale?: "A" | "B" | "C" | "D" | "E" | null;
  masque?: "canopee" | "ombre" | null; // US-09 : marquage masqué sur la vue aérienne → à vérifier sur place
}

export interface Checkpoint {
  spot_id: ID;
  offset_min: number; // minutes après le départ
}

export interface Circuit extends BaseRecord {
  code: string; // A, B…
  name: string; // Circuit A
  color: string;
  mode: "pied" | "velo";
  spot_ids: ID[]; // ordre de parcours (step_order)
  reversed_troncons?: ID[];
  checkpoints?: Checkpoint[];
  surveyor?: string | null;
  token?: string | null;
  token_expires?: string | null;
}

/* ---------------- EPIC 4 — Passages et observations ---------------- */

export type PassStatus = "a_faire" | "en_cours" | "termine";

export interface PassRun extends BaseRecord {
  // id = `${circuit_id}:${pass_number}`
  circuit_id: ID;
  pass_number: number;
  pass_hour: string;
  status: PassStatus;
  started_at?: string | null;
  ended_at?: string | null;
  paused_ms?: number; // temps de pause cumulé
  current_index: number; // reprise exacte (US-41)
  surveyor?: string | null;
  device_id?: string | null;
  duration_s?: number | null;
}

export type ObsStatus = "libre" | "occupee" | "hors_case" | "neutralisee" | "exempte" | "arret_manoeuvre";

export type VehicleType =
  | "citadine"
  | "berline_break"
  | "suv_4x4"
  | "utilitaire_fourgon"
  | "monospace_ludospace"
  | "deux_roues_autre";

export type VehicleColor =
  | "blanc"
  | "noir"
  | "gris_argent"
  | "bleu"
  | "rouge"
  | "vert"
  | "jaune_orange"
  | "marron_beige";

export type InfractionCode = "t" | "ct" | "df" | "pp" | "pc" | "ab" | "zl" | "au";

/** Indices CERTU du relevé occupation–respect (US-44). */
export type RespectIndex = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h" | "i" | "j" | "k" | "l" | "m" | "n" | "o" | "p" | "q";

export interface VehicleSig {
  type?: VehicleType | null;
  couleur?: VehicleColor | null;
  modele?: string | null;
  confiance?: number | null;
  source?: "manuel" | "vision" | "dictee" | "report";
}

export interface DeliveryObs {
  manutention: boolean;
  vehicule: "fourgonnette" | "camion_pl" | "vp" | "deux_roues";
  double_file_50m?: number;
}

export interface Observation extends BaseRecord {
  circuit_id: ID;
  pass_number: number;
  pass_hour: string; // heure théorique du passage "07:00"
  observed_at: string; // horodatage réel ISO 8601 (captured_at)
  synced_at?: string | null; // reçu par le serveur
  spot_id: ID | null; // null seulement pour un hors-case non rattaché
  section_id?: ID | null; // section ou place de rattachement d'un hors-case
  slot?: "A" | "B" | null; // deux véhicules sur une place (P04-B)
  linked_spot_ids?: ID[]; // un véhicule à cheval sur deux places
  order_in_section?: number | null;
  status: ObsStatus;
  vehicle_sig?: VehicleSig | null;
  plate_fragment?: string | null; // 3–4 caractères max, jamais une plaque complète
  illegible?: boolean;
  is_same_vehicle?: boolean; // « = » explicite
  same_as_obs_id?: ID | null;
  is_off_spot?: boolean;
  infraction?: InfractionCode | null;
  opposite_side?: boolean;
  respect?: RespectIndex | null;
  delivery?: DeliveryObs | null;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
  was_corrected?: boolean;
  corrected_at?: string | null;
  correction_reason?: string | null; // motif d'une correction en back-office (US-67)
  corrected_by?: string | null;
  /** Valeur terrain initiale, figée à la première correction en back-office (US-67). */
  field_value?: Partial<Pick<Observation, "status" | "vehicle_sig" | "plate_fragment" | "is_same_vehicle" | "illegible" | "respect">> | null;
  surveyor?: string | null;
  device_id?: string | null;
  input?: "telephone" | "papier" | "demo";
}

/** Décision humaine de la console d'ambiguïtés (US-48). */
export interface MatchDecision extends BaseRecord {
  obs_a: ID; // observation au passage t-1
  obs_b: ID; // observation au passage t
  decision: "fusionner" | "separer";
  by?: string | null;
}

/** Relevé papier saisi pour le banc d'essai (US-76). */
export interface PaperSheet extends BaseRecord {
  circuit_id: ID;
  pass_number: number;
  field_seconds: number; // temps terrain chronométré
  entry_seconds: number; // temps de ressaisie
  cells: Record<ID, string>; // spot_id -> valeur écrite (« AB-1 », « = », « X »)
  surveyor?: string | null;
}

/** Autres enquêtes CERTU (EPIC 9) et données exogènes (US-71). */
export interface SurveyRecord extends BaseRecord {
  kind: "prive" | "parc" | "recherche" | "cordon" | "horodateurs";
  data: Record<string, unknown>;
}

export interface AuditEntry {
  seq: number;
  at: string;
  user: string;
  role: string;
  table: string;
  record_id: ID;
  campaign_id: ID;
  action: "create" | "update" | "delete";
  before?: unknown;
  after?: unknown;
}

export type TableName =
  | "campaigns"
  | "sectors"
  | "troncons"
  | "spots"
  | "circuits"
  | "passruns"
  | "observations"
  | "decisions"
  | "papers"
  | "surveys";

export const REPLICATED_TABLES: TableName[] = [
  "campaigns",
  "sectors",
  "troncons",
  "spots",
  "circuits",
  "passruns",
  "observations",
  "decisions",
  "papers",
  "surveys",
];

/** Données d'une campagne chargées en mémoire pour les calculs. */
export interface CampaignBundle {
  campaign: Campaign;
  spots: Spot[];
  troncons: Troncon[];
  sectors: Sector[];
  circuits: Circuit[];
  passruns: PassRun[];
  observations: Observation[];
  decisions: MatchDecision[];
  papers: PaperSheet[];
  surveys: SurveyRecord[];
}
