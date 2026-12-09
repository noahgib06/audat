import { spotCapacity, type Analysis } from "./analysis";
import { csvEscape } from "./csv";
import type { CampaignBundle, ID } from "../types";

/**
 * Indicateurs agrégés par tronçon (US-57, US-73) : aucune donnée de véhicule n'en sort,
 * seulement des comptages et des moyennes — publiables en open data.
 */
export interface TronconIndicator {
  troncon_id: ID | null;
  troncon: string;
  rue: string;
  cote: string | null;
  secteur: string | null;
  capacite: number;
  taux_moyen: number | null;
  taux_max: number | null;
  heure_pointe: string | null;
  vehicules_distincts: number;
  rotation: number | null;
  duree_moyenne_min: number | null;
  ventouses: number;
  tres_longues: number; // stationnements de plus de 8 h (hors ventouses)
  part_ventouses: number | null;
  hors_case: number;
  places_heures: number;
  occupation: Record<string, number | null>;
}

export function tronconIndicators(b: CampaignBundle, a: Analysis): TronconIndicator[] {
  const spotT = new Map(a.spots.map((s) => [s.id, s.troncon_id ?? null] as const));
  const allSpotT = new Map(b.spots.map((s) => [s.id, s.troncon_id ?? null] as const));
  const groups = new Map<string, { id: ID | null; spots: typeof a.spots }>();
  for (const s of a.spots) {
    const k = s.troncon_id ?? "";
    const g = groups.get(k) ?? { id: s.troncon_id ?? null, spots: [] };
    g.spots.push(s);
    groups.set(k, g);
  }
  const surveyed = a.stats.filter((s) => s.surveyed).map((s) => s.pass.number);
  const out: TronconIndicator[] = [];
  const sorted = [...groups.entries()].sort(([x], [y]) => {
    const tx = b.troncons.find((t) => t.id === x)?.code ?? "~";
    const ty = b.troncons.find((t) => t.id === y)?.code ?? "~";
    return tx.localeCompare(ty, "fr", { numeric: true });
  });
  for (const [k, g] of sorted) {
    const t = b.troncons.find((x) => x.id === k);
    const cap = g.spots.reduce((m, s) => m + spotCapacity(s), 0);
    const occ = new Map<number, number>();
    let vehicles = 0;
    let durSum = 0;
    let durN = 0;
    let ventouses = 0;
    let veryLong = 0;
    let offSpot = 0;
    for (const s of a.match.sessions) {
      const tid = s.spot_id ? (spotT.get(s.spot_id) ?? allSpotT.get(s.spot_id) ?? null) : null;
      if ((tid ?? "") !== k) continue;
      if (s.kind === "hors_case") {
        offSpot += s.passes.length;
        continue;
      }
      if (!s.spot_id || !spotT.has(s.spot_id)) continue;
      vehicles++;
      for (const p of s.passes) occ.set(p, (occ.get(p) ?? 0) + 1);
      if (!s.excludeFromDurations) {
        durSum += s.durationMin;
        durN++;
      }
      const cls = a.sessionClass.get(s.id);
      if (cls === "ventouse") ventouses++;
      else if (cls === "tres_longue") veryLong++;
    }
    const rates = surveyed.map((p) => (cap ? (occ.get(p) ?? 0) / cap : 0));
    const iMax = rates.length ? rates.indexOf(Math.max(...rates)) : -1;
    const occupation: Record<string, number | null> = {};
    for (const st of a.stats) occupation[st.pass.hour] = st.surveyed && cap ? Math.round(((occ.get(st.pass.number) ?? 0) / cap) * 1000) / 1000 : null;
    out.push({
      troncon_id: g.id,
      troncon: t?.code ?? "—",
      rue: t?.street ?? g.spots.find((s) => s.street)?.street ?? "Hors tronçon",
      cote: t?.side ?? null,
      secteur: b.sectors.find((s) => s.id === t?.sector_id)?.code ?? null,
      capacite: cap,
      taux_moyen: rates.length && cap ? Math.round((rates.reduce((m, r) => m + r, 0) / rates.length) * 1000) / 1000 : null,
      taux_max: iMax >= 0 && cap ? Math.round(rates[iMax] * 1000) / 1000 : null,
      heure_pointe: iMax >= 0 ? (a.passes.find((p) => p.number === surveyed[iMax])?.hour ?? null) : null,
      vehicules_distincts: vehicles,
      rotation: cap ? Math.round((vehicles / cap) * 100) / 100 : null,
      duree_moyenne_min: durN ? Math.round(durSum / durN) : null,
      ventouses,
      tres_longues: veryLong,
      part_ventouses: vehicles ? Math.round((ventouses / vehicles) * 1000) / 1000 : null,
      hors_case: offSpot,
      places_heures: Math.round(g.spots.reduce((m, s) => m + (a.placeHoursBySpot.get(s.id) ?? 0), 0) * 10) / 10,
      occupation,
    });
  }
  return out;
}

export function indicatorsCsv(rows: TronconIndicator[]): string {
  const hours = rows.length ? Object.keys(rows[0].occupation) : [];
  const head = ["troncon", "rue", "cote", "secteur", "capacite", "taux_moyen", "taux_max", "heure_pointe", "vehicules_distincts", "rotation", "duree_moyenne_min", "ventouses", "tres_longues", "part_ventouses", "hors_case", "places_heures", ...hours.map((h) => `taux_${h.replace(":", "h")}`)];
  const lines = [head.join(";")];
  for (const r of rows)
    lines.push(
      [r.troncon, r.rue, r.cote, r.secteur, r.capacite, r.taux_moyen, r.taux_max, r.heure_pointe, r.vehicules_distincts, r.rotation, r.duree_moyenne_min, r.ventouses, r.tres_longues, r.part_ventouses, r.hors_case, r.places_heures, ...hours.map((h) => r.occupation[h])]
        .map((v) => csvEscape(v ?? ""))
        .join(";"),
    );
  return "﻿" + lines.join("\r\n") + "\r\n";
}
