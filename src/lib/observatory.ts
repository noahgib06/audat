import type { Campaign, CampaignBundle, Fiche, ID } from "../types";
import { analyse, hoursLabel, ratios, respectRatios, spotCapacity } from "./analysis";
import { isPublicLegal, regulationOf } from "./labels";

/* Observatoire pluriannuel (US-70) et vue consolidée multi-communes (US-68). Fonctions pures, testables. */

export const TYPOLOGIES: { id: NonNullable<Fiche["typologie"]>; label: string }[] = [
  { id: "ville_centre", label: "Ville-centre d'agglomération" },
  { id: "ville_moyenne", label: "Ville moyenne" },
  { id: "littoral_touristique", label: "Pôle touristique du littoral" },
  { id: "periurbain", label: "Commune périurbaine" },
  { id: "bourg", label: "Bourg, petite ville" },
];

export function sizeClass(pop?: number | null): string {
  if (!pop) return "Population non renseignée";
  if (pop < 10000) return "Moins de 10 000 hab.";
  if (pop < 50000) return "10 000 à 50 000 hab.";
  if (pop < 100000) return "50 000 à 100 000 hab.";
  return "Plus de 100 000 hab.";
}

/** Groupe de comparaison : typologie déclarée dans la fiche signalétique, sinon classe de population. */
export const peerGroup = (f: Fiche | undefined) => (f?.typologie ? (TYPOLOGIES.find((t) => t.id === f.typologie)?.label ?? sizeClass(f.population)) : sizeClass(f?.population));

export interface Metrics {
  campaign_id: ID;
  date: string; // YYYY-MM-DD
  scope: string; // « Périmètre d'étude » ou nom du secteur
  capacite: number; // places licites ouvertes au public
  payantes: number;
  gratuites: number;
  part_payante: number | null;
  payantes_1000: number | null;
  densite_ha: number | null;
  occupation: number | null;
  pointe: number | null;
  rotation: number | null;
  duree_min: number | null;
  part_ventouses: number | null;
  respect: number | null;
}

export const WHOLE = "Périmètre d'étude";

/** Secteurs d'une campagne, appariés d'une campagne à l'autre par leur nom (les identifiants changent à chaque campagne). */
export function sectorNames(b: CampaignBundle): string[] {
  return [...new Set(b.sectors.filter((s) => !s.deleted).map((s) => s.name.trim()))].sort((x, y) => x.localeCompare(y, "fr"));
}

function spotsOfSector(b: CampaignBundle, name: string): Set<ID> {
  const secIds = new Set(b.sectors.filter((s) => !s.deleted && s.name.trim() === name).map((s) => s.id));
  const trIds = new Set(b.troncons.filter((t) => !t.deleted && t.sector_id && secIds.has(t.sector_id)).map((t) => t.id));
  return new Set(b.spots.filter((s) => !s.deleted && ((s.troncon_id && trIds.has(s.troncon_id)) || (s.sector_id && secIds.has(s.sector_id)))).map((s) => s.id));
}

/**
 * Indicateurs macro CERTU d'une campagne, sur tout le périmètre ou sur un secteur.
 * Places payantes pour 1 000 habitants : population de l'unité urbaine de la fiche signalétique (ou valeur fournie) ;
 * repères CERTU : moins de 5 faible, plus de 12 élevé. Calculées sur le périmètre relevé : ce n'est l'indicateur
 * communal que si l'inventaire couvre toute l'offre payante de la commune.
 */
export function campaignMetrics(b: CampaignBundle, opts: { sector?: string | null; population?: number | null } = {}): Metrics {
  const sector = opts.sector && opts.sector !== WHOLE ? opts.sector : null;
  const spotIds = sector ? spotsOfSector(b, sector) : null;
  const a = analyse(b, spotIds ? { spotIds } : {});
  const cap = (fam: string) => a.spots.filter((s) => regulationOf(s.regulation).family === fam).reduce((m, s) => m + spotCapacity(s), 0);
  const payantes = cap("payant");
  const gratuites = cap("gratuit");
  const capacite = a.spots.filter((s) => isPublicLegal(s.regulation)).reduce((m, s) => m + spotCapacity(s), 0);
  const pop = sector ? null : (opts.population ?? b.campaign.fiche?.population ?? null);
  const area = sector ? null : (b.campaign.area_ha ?? null);
  const rs = ratios(a, { densite: b.campaign.fiche?.densiteCommerciale ?? null, areaHa: area });
  const r = (id: string) => rs.find((x) => x.id === id)?.value ?? null;
  const onSpot = a.match.sessions.filter((s) => s.kind !== "hors_case" && !s.excludeFromDurations);
  const ventouses = onSpot.filter((s) => a.sessionClass.get(s.id) === "ventouse").length;
  const obs = b.observations.filter((o) => !o.deleted && (!spotIds || (o.spot_id ? spotIds.has(o.spot_id) : o.section_id ? spotIds.has(o.section_id) : false)));
  const respect = respectRatios(obs).find((x) => x.id === "respect")?.value ?? null;
  return {
    campaign_id: b.campaign.id,
    date: b.campaign.date_start,
    scope: sector ?? WHOLE,
    capacite,
    payantes,
    gratuites,
    part_payante: payantes + gratuites ? payantes / (payantes + gratuites) : null,
    payantes_1000: pop && pop > 0 ? (payantes / pop) * 1000 : null,
    densite_ha: area && area > 0 ? capacite / area : null,
    occupation: r("occupation"),
    pointe: r("pointe"),
    rotation: r("rotation"),
    duree_min: r("duree"),
    part_ventouses: onSpot.length ? ventouses / onSpot.length : null,
    respect,
  };
}

type Key = Exclude<keyof Metrics, "campaign_id" | "date" | "scope">;

const nf = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d });
const pc = (v: number) => `${nf(v * 100)} %`;

export interface IndicatorDef {
  id: Key;
  label: string;
  /** Libellé court pour les en-têtes de tableau. */
  short: string;
  fmt: (v: number) => string;
  /** Écart affiché : points pour les parts, valeur sinon. */
  delta: (d: number) => string;
  /** Sens souhaité, quand il existe sans ambiguïté. */
  better?: "up" | "down";
  ref?: string;
}

const dPts = (d: number) => `${d >= 0 ? "+" : "−"}${nf(Math.abs(d) * 100)} pts`;
const dNum = (k: number, unit = "") => (d: number) => `${d >= 0 ? "+" : "−"}${nf(Math.abs(d), k)}${unit}`;

export const INDICATORS: IndicatorDef[] = [
  { id: "payantes_1000", label: "Places payantes sur voirie pour 1 000 habitants", short: "Pl. payantes / 1 000 hab.", fmt: (v) => nf(v, 1), delta: dNum(1), ref: "moins de 5 faible, plus de 12 élevé" },
  { id: "payantes", label: "Offre payante (places)", short: "Offre payante", fmt: (v) => nf(v), delta: dNum(0) },
  { id: "gratuites", label: "Offre gratuite (places, zone bleue comprise)", short: "Offre gratuite", fmt: (v) => nf(v), delta: dNum(0) },
  { id: "part_payante", label: "Part payante de l'offre licite", short: "Part payante", fmt: pc, delta: dPts },
  { id: "densite_ha", label: "Densité de places licites", short: "Densité", fmt: (v) => `${nf(v, 1)} pl./ha`, delta: dNum(1, " pl./ha"), ref: "repère 20 à 50 pl./ha" },
  { id: "occupation", label: "Occupation moyenne", short: "Occupation moy.", fmt: pc, delta: dPts, ref: "80 à 90 % satisfaisant" },
  { id: "pointe", label: "Occupation de pointe", short: "Pointe", fmt: pc, delta: dPts, better: "down", ref: "difficile au-delà de 95 %" },
  { id: "rotation", label: "Rotation (véhicules par place)", short: "Rotation", fmt: (v) => nf(v, 1), delta: dNum(1), better: "up" },
  { id: "duree_min", label: "Durée moyenne de stationnement", short: "Durée moy.", fmt: (v) => hoursLabel(v), delta: (d) => `${d >= 0 ? "+" : "−"}${nf(Math.abs(d))} min` },
  { id: "part_ventouses", label: "Part des ventouses", short: "Ventouses", fmt: pc, delta: dPts, better: "down" },
  { id: "respect", label: "Taux de respect (places payantes)", short: "Respect", fmt: pc, delta: dPts, better: "up", ref: "très bon à partir de 70 %" },
];

/** Repère CERTU des places payantes pour 1 000 habitants. */
export function paidPer1000Level(v: number | null): string | null {
  if (v == null) return null;
  return v < 5 ? "faible" : v > 12 ? "élevé" : "moyen";
}

export const shortDate = (d: string) => {
  const t = new Date(`${d}T12:00:00`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("fr-FR", { month: "short", year: "numeric" });
};

export interface Trend {
  first: number | null;
  last: number | null;
  delta: number | null;
  direction: "better" | "worse" | "flat" | null;
}

export function trendOf(def: IndicatorDef, series: Metrics[]): Trend {
  const vals = series.map((m) => m[def.id]).filter((v): v is number => v != null);
  if (vals.length < 2) return { first: vals[0] ?? null, last: vals[vals.length - 1] ?? null, delta: null, direction: null };
  const first = vals[0];
  const last = vals[vals.length - 1];
  const delta = last - first;
  const tiny = Math.abs(delta) < (Math.abs(first) || 1) * 0.01;
  return { first, last, delta, direction: tiny ? "flat" : !def.better ? null : (delta > 0) === (def.better === "up") ? "better" : "worse" };
}

const csvCell = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Fiche de suivi standardisée d'un secteur (US-70) : une ligne par indicateur, une colonne par campagne. */
export function followUpCsv(campaigns: Campaign[], series: Metrics[]): string {
  const head = ["indicateur", ...campaigns.map((c) => `${c.date_start} ${c.study_id}`), "evolution"];
  const rows = INDICATORS.map((d) => {
    const t = trendOf(d, series);
    return [d.label, ...series.map((m) => (m[d.id] == null ? "" : String(Math.round((m[d.id] as number) * 1000) / 1000).replace(".", ","))), t.delta == null ? "" : d.delta(t.delta)];
  });
  return "﻿" + [head, ...rows].map((r) => r.map((x) => csvCell(String(x))).join(";")).join("\r\n") + "\r\n";
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function followUpHtml(commune: string, scope: string, campaigns: Campaign[], series: Metrics[], population: number | null): string {
  const cols = campaigns.map((c) => `<th>${esc(shortDate(c.date_start))}<br><small>${esc(c.study_id)}</small></th>`).join("");
  const rows = INDICATORS.map((d) => {
    const t = trendOf(d, series);
    const cells = series.map((m) => `<td class="n">${m[d.id] == null ? "—" : esc(d.fmt(m[d.id] as number))}</td>`).join("");
    const dir = t.direction === "better" ? " (amélioration)" : t.direction === "worse" ? " (dégradation)" : "";
    return `<tr><td>${esc(d.label)}${d.ref ? `<br><small>${esc(d.ref)}</small>` : ""}</td>${cells}<td class="n">${t.delta == null ? "—" : esc(d.delta(t.delta) + dir)}</td></tr>`;
  }).join("");
  const last = series[series.length - 1];
  const lvl = paidPer1000Level(last?.payantes_1000 ?? null);
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Fiche de suivi — ${esc(commune)} — ${esc(scope)}</title>
<style>
@page { size: A4; margin: 14mm; }
body { font: 11pt/1.4 system-ui, sans-serif; color: #1b1f1d; margin: 0; }
h1 { font-size: 16pt; margin: 0 0 2mm; } h2 { font-size: 12pt; margin: 6mm 0 2mm; }
.meta { color: #555; font-size: 9.5pt; margin-bottom: 4mm; }
table { border-collapse: collapse; width: 100%; font-size: 9.5pt; }
th, td { border: 1px solid #cfd4d1; padding: 1.6mm 2mm; text-align: left; vertical-align: top; }
th { background: #f1f3f2; } td.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
small { color: #666; } .foot { margin-top: 6mm; color: #666; font-size: 8.5pt; }
</style></head><body>
<h1>Fiche de suivi du stationnement — ${esc(commune)}</h1>
<div class="meta">Secteur : <strong>${esc(scope)}</strong> · ${campaigns.length} campagne${campaigns.length > 1 ? "s" : ""} · ${population ? `population de référence ${population.toLocaleString("fr-FR")} hab.` : "population non renseignée"} · édité le ${new Date().toLocaleDateString("fr-FR")}</div>
<table><thead><tr><th>Indicateur</th>${cols}<th>Évolution</th></tr></thead><tbody>${rows}</tbody></table>
${lvl ? `<h2>Lecture</h2><p>Avec ${esc(INDICATORS[0].fmt(last!.payantes_1000!))} places payantes pour 1 000 habitants, le niveau d'offre payante est <strong>${lvl}</strong> au regard des repères CERTU (moins de 5 faible, plus de 12 élevé).</p>` : ""}
<div class="foot">Méthode : relevés d'occupation et de rotation selon le guide CERTU (passages horaires, appariement des véhicules sans plaque complète). Indicateurs calculés sur le périmètre relevé de chaque campagne ; les comparaisons supposent des périmètres et des jours de relevé comparables.</div>
<script>window.onload = () => window.print();</script>
</body></html>`;
}
