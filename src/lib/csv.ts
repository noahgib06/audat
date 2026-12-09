import type { CampaignBundle, Observation, PassDef, Spot } from "../types";
import { centroid } from "./geo";
import { latestObservations, obsIdentifier, type MatchResult } from "./matching";
import { dayPasses, hm2min } from "./schedule";

/**
 * Export CSV normalisé (US-53) : séparateur « ; », UTF-8 avec BOM (ouverture directe Excel / QGIS).
 * La clé `id_place_ou_section` est identique à la propriété `id` de places_sections.geojson (jointure 100 %).
 */
export const CSV_HEADER = [
  "circuit",
  "heure_passage",
  "id_place_ou_section",
  "etat",
  "identifiant_vehicule",
  "hors_case",
  "type_infraction",
  "latitude",
  "longitude",
] as const;

export const CSV_EXTRA = ["numero_passage", "heure_theorique", "horodatage_iso", "id_session", "categorie", "couleur", "modele", "corrige", "position_source"] as const;

const ETAT: Record<Observation["status"], string> = {
  libre: "libre",
  occupee: "occupée",
  hors_case: "occupée",
  neutralisee: "neutralisée",
  exempte: "exempté",
  arret_manoeuvre: "arrêt",
};

export function csvEscape(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const coord = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? "" : (Math.round(v * 1e6) / 1e6).toString());

export interface CsvOptions {
  extended?: boolean;
  match?: MatchResult | null;
}

export function observationsToCsv(b: CampaignBundle, opts: CsvOptions = {}): string {
  const spotById = new Map(b.spots.map((s) => [s.id, s] as const));
  const circuitById = new Map(b.circuits.map((c) => [c.id, c] as const));
  const passHour = new Map(b.campaign.passes.map((p) => [p.number, p.hour] as const));
  const obs = latestObservations(b.observations, b.spots)
    .filter((o) => !o.deleted)
    .sort(
      (x, y) =>
        x.pass_number - y.pass_number ||
        (circuitById.get(x.circuit_id)?.code ?? "").localeCompare(circuitById.get(y.circuit_id)?.code ?? "") ||
        x.observed_at.localeCompare(y.observed_at),
    );
  const header = opts.extended ? [...CSV_HEADER, ...CSV_EXTRA] : [...CSV_HEADER];
  const lines = [header.join(";")];
  for (const o of obs) {
    const spot = o.spot_id ? spotById.get(o.spot_id) : o.section_id ? spotById.get(o.section_id) : undefined;
    const pos = o.lat != null && o.lng != null ? [o.lat, o.lng] : spot ? spot.center : null;
    const offSpot = o.status === "hors_case" || !!o.is_off_spot;
    const row: unknown[] = [
      circuitById.get(o.circuit_id)?.code ?? "",
      hhmm(o.observed_at),
      spot?.code ?? "",
      ETAT[o.status],
      o.status === "occupee" || o.status === "hors_case" ? obsIdentifier(o) : "",
      offSpot ? 1 : 0,
      o.infraction ?? "",
      coord(pos?.[0]),
      coord(pos?.[1]),
    ];
    if (opts.extended) {
      row.push(
        o.pass_number,
        passHour.get(o.pass_number) ?? o.pass_hour,
        o.observed_at,
        opts.match?.byObs.get(o.id)?.id ?? "",
        o.vehicle_sig?.type ?? "",
        o.vehicle_sig?.couleur ?? "",
        o.vehicle_sig?.modele ?? "",
        o.was_corrected ? 1 : 0,
        o.lat != null ? "gps" : spot ? "place" : "",
      );
    }
    lines.push(row.map(csvEscape).join(";"));
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/* ---------------- Lecture CSV (reconstruction de la grille, US-75) ---------------- */

export function parseCsv(text: string, sep?: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const delim = sep ?? (t.split(/\r?\n/)[0].includes(";") ? ";" : ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          field += '"';
          i++;
        } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

export interface CsvRecord {
  circuit: string;
  heure: string;
  id: string;
  etat: string;
  identifiant: string;
  horsCase: boolean;
  infraction: string;
  lat: number | null;
  lng: number | null;
  passe?: number | null;
}

export function readObservationCsv(text: string): { records: CsvRecord[]; errors: string[] } {
  const rows = parseCsv(text);
  const errors: string[] = [];
  if (!rows.length) return { records: [], errors: ["Fichier vide"] };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (n: string) => head.indexOf(n);
  for (const h of CSV_HEADER) if (col(h) < 0) errors.push(`Colonne manquante : ${h}`);
  if (errors.length) return { records: [], errors };
  const records: CsvRecord[] = rows.slice(1).map((r) => ({
    circuit: r[col("circuit")]?.trim() ?? "",
    heure: r[col("heure_passage")]?.trim() ?? "",
    id: r[col("id_place_ou_section")]?.trim() ?? "",
    etat: (r[col("etat")] ?? "").trim().toLowerCase(),
    identifiant: (r[col("identifiant_vehicule")] ?? "").trim(),
    horsCase: (r[col("hors_case")] ?? "").trim() === "1",
    infraction: (r[col("type_infraction")] ?? "").trim(),
    lat: parseFloat(r[col("latitude")]) || null,
    lng: parseFloat(r[col("longitude")]) || null,
    passe: col("numero_passage") >= 0 ? parseInt(r[col("numero_passage")], 10) || null : null,
  }));
  return { records, errors };
}

export interface CsvGrid {
  columns: PassDef[];
  rows: { id: string; cells: { text: string; changed: boolean; kind: string }[] }[];
  occupied: number[];
  capacity: number[];
  offSpot: number[];
}

/** Rattache un horodatage au passage dont l'heure théorique le précède (une boucle dure au plus un pas). */
export function passForTime(passes: PassDef[], hm: string): PassDef | null {
  const m = hm2min(hm);
  let best: PassDef | null = null;
  for (const p of dayPasses(passes)) if (hm2min(p.hour) <= m + 5) best = p; // 5 min de tolérance d'avance
  return best ?? dayPasses(passes)[0] ?? null;
}

/**
 * Reconstruit la grille occupation–rotation à partir du seul CSV (preuve de réversibilité de l'export).
 * Règle de continuité : même identifiant au passage précédent sur la même place → même véhicule.
 */
export function gridFromCsv(records: CsvRecord[], passes: PassDef[], spots?: Spot[]): CsvGrid {
  const columns = dayPasses(passes);
  const colIndex = new Map(columns.map((p, i) => [p.number, i] as const));
  const capBy = new Map<string, number>();
  for (const s of spots ?? []) capBy.set(s.code, (s.capacity_override ?? s.capacity) || 0);
  const ids = new Set<string>();
  const cell = new Map<string, CsvRecord[]>();
  const offSpot = columns.map(() => 0);
  for (const r of records) {
    const p = r.passe != null ? (columns.find((c) => c.number === r.passe) ?? null) : passForTime(passes, r.heure);
    if (!p) continue;
    const i = colIndex.get(p.number)!;
    if (r.horsCase) {
      if (r.etat.startsWith("occup")) offSpot[i]++;
      continue;
    }
    if (!r.id) continue;
    ids.add(r.id);
    const k = `${r.id}|${i}`;
    if (!cell.has(k)) cell.set(k, []);
    cell.get(k)!.push(r);
  }
  const sorted = [...ids].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  const occupied = columns.map(() => 0);
  const capacity = columns.map(() => 0);
  const rows = sorted.map((id) => {
    let prev = new Set<string>();
    const cells = columns.map((_, i) => {
      const list = cell.get(`${id}|${i}`) ?? [];
      const cap = capBy.get(id) ?? (id.startsWith("S") ? Math.max(1, list.filter((r) => r.etat.startsWith("occup")).length) : 1);
      if (!list.length) {
        prev = new Set();
        return { text: "", changed: false, kind: "non_releve" };
      }
      if (list.some((r) => r.etat.startsWith("neutral") || r.etat.startsWith("exempt"))) {
        prev = new Set();
        return { text: list[0].etat.startsWith("neutral") ? "N" : "E", changed: false, kind: "neutralisee" };
      }
      capacity[i] += cap;
      const veh = list.filter((r) => r.etat.startsWith("occup"));
      occupied[i] += veh.length;
      const idsNow = veh.map((r) => r.identifiant || "?");
      const changed = idsNow.some((x) => !prev.has(x)) && [...prev].some((x) => !idsNow.includes(x));
      prev = new Set(idsNow);
      if (!veh.length) return { text: "Libre", changed: false, kind: "libre" };
      const text = id.startsWith("S") || veh.length > 1 ? `${veh.length}/${cap} · ${idsNow.join(", ")}` : idsNow[0];
      return { text, changed, kind: "vehicule" };
    });
    return { id, cells };
  });
  return { columns, rows, occupied, capacity, offSpot };
}

/** Grille d'occupation-rotation exportée telle qu'affichée (une ligne par place, une colonne par passage). */
export function gridToCsv(rows: { code: string; regulation: string; cells: string[] }[], passes: PassDef[], footer: { label: string; values: string[] }[]): string {
  const lines = [["Place/Section", "Réglementation", ...passes.map((p) => p.hour.replace(":00", " h"))].map(csvEscape).join(";")];
  for (const r of rows) lines.push([r.code, r.regulation, ...r.cells].map(csvEscape).join(";"));
  for (const f of footer) lines.push([f.label, "", ...f.values].map(csvEscape).join(";"));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export const spotPoint = (s: Spot) => centroid(s.geom);
