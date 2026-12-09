import { analyse, DURATION_CLASSES, hoursLabel, ratios, respectRatios, spotCapacity, type Analysis } from "./analysis";
import { canonicalDataset, sha256Hex } from "./certify";
import { csvEscape, gridToCsv, observationsToCsv, readObservationCsv } from "./csv";
import { circuitsGeoJSON, observationsGeoJSON, spotsGeoJSON, tronconsGeoJSON, type FeatureCollection } from "./geojson";
import { ID_MODES, PROTOCOLS, regulationOf } from "./labels";
import { latestObservations } from "./matching";
import { FRAGMENT_RULES, looksLikeFullPlate, toFragment } from "./plate";
import type { CampaignBundle } from "../types";

/**
 * Paquet d'export (US-53, US-15, US-39, US-67) : CSV normalisé + GeoJSON relationnel + grille + ratios,
 * avec contrôle de jointure (100 % attendu) et contrôles automatiques de minimisation RGPD.
 */

/* ---------------- Grille et ratios ---------------- */

const pct = (v: number) => `${Math.round(v * 100)} %`;

export function gridCsv(a: Analysis): string {
  return gridToCsv(
    a.rows.map((r) => ({ code: r.spot.code, regulation: regulationOf(r.spot.regulation).label, cells: r.cells.map((c) => (c.kind === "libre" ? "Libre" : c.text)) })),
    a.passes,
    [
      { label: "Occupées", values: a.stats.map((s) => (s.surveyed ? `${s.occupied} / ${s.capacity}` : "")) },
      { label: "Taux d'occupation", values: a.stats.map((s) => (s.surveyed ? pct(s.pct) : "")) },
      { label: "Hors case", values: a.stats.map((s) => (s.surveyed ? String(s.offSpot) : "")) },
      { label: "Entrées", values: a.stats.map((s) => (s.surveyed ? String(s.arrivals) : "")) },
      { label: "Sorties", values: a.stats.map((s) => (s.surveyed ? String(s.departures) : "")) },
    ],
  );
}

export function ratiosCsv(b: CampaignBundle, a: Analysis): string {
  const rs = [...ratios(a, { densite: b.campaign.fiche?.densiteCommerciale, areaHa: b.campaign.area_ha }), ...(b.campaign.protocols.includes("occupation_respect") ? respectRatios(b.observations) : [])];
  const lines = [["indicateur", "valeur", "affichage", "formule", "niveau", "diagnostic"].join(";")];
  for (const r of rs) lines.push([r.label, r.value ?? "", r.display, r.formula, r.level, r.diagnostic].map(csvEscape).join(";"));
  lines.push("");
  lines.push(["classe_duree", "stationnements"].join(";"));
  const counts = new Map<string, number>();
  for (const cls of a.sessionClass.values()) counts.set(cls, (counts.get(cls) ?? 0) + 1);
  for (const d of DURATION_CLASSES) lines.push([d.label, counts.get(d.id) ?? 0].map(csvEscape).join(";"));
  lines.push(["places × heures occupées", Math.round(a.placeHours * 10) / 10].map(csvEscape).join(";"));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function ficheJson(b: CampaignBundle) {
  const c = b.campaign;
  const spots = b.spots.filter((s) => !s.deleted);
  return {
    etude: { identifiant: c.study_id, nom: c.name, commune: c.commune, insee: c.insee, maitrise_ouvrage: c.client, operateur: c.operator, contact: c.contact ?? null, etude_parente: c.parent_study_id ?? null },
    periode: { debut: c.date_start, fin: c.date_end, passages: c.passes.map((p) => p.hour), pas_min: c.schedule.stepMin },
    perimetre: { surface_ha: c.area_ha ?? null, couronne_tampon_m: c.buffer_m ?? null },
    protocoles: c.protocols.map((p) => PROTOCOLS.find((x) => x.id === p)?.label ?? p),
    identification: { mode: ID_MODES.find((m) => m.id === c.id_mode)?.label ?? c.id_mode, regle_fragment: c.id_mode === "RGPD_VISUAL_ONLY" ? null : (FRAGMENT_RULES.find((r) => r.id === c.fragment_rule)?.label ?? c.fragment_rule ?? null) },
    fiche_certu: c.fiche ?? {},
    offre: {
      places: spots.filter((s) => s.kind === "place").length,
      sections: spots.filter((s) => s.kind === "section_non_materialisee").length,
      capacite: spots.reduce((m, s) => m + spotCapacity(s), 0),
    },
    evenements: (c.events ?? []).map((e) => ({ date: e.at, type: e.kind, code: e.code, texte: e.text })),
    conservation: c.retention ?? null,
  };
}

/* ---------------- Contrôle de jointure (US-53) ---------------- */

export interface JoinCheck {
  rows: number;
  matched: number;
  offSpot: number;
  offSpotMatched: number;
  unmatched: { line: number; id: string; circuit: string; heure: string }[];
}

export function joinCheck(csv: string, geo: FeatureCollection): JoinCheck {
  const ids = new Set(geo.features.map((f) => String((f.properties as any)?.id ?? "")));
  const { records } = readObservationCsv(csv);
  const unmatched: JoinCheck["unmatched"] = [];
  let matched = 0;
  let offSpot = 0;
  let offSpotMatched = 0;
  records.forEach((r, i) => {
    const ok = !!r.id && ids.has(r.id);
    if (ok) matched++;
    else unmatched.push({ line: i + 2, id: r.id, circuit: r.circuit, heure: r.heure });
    if (r.horsCase) {
      offSpot++;
      if (ok) offSpotMatched++;
    }
  });
  return { rows: records.length, matched, offSpot, offSpotMatched, unmatched };
}

/* ---------------- Conformité RGPD (US-39) ---------------- */

export interface RgpdCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

const FORBIDDEN = ["plaque_complete", "plate", "plate_full", "immatriculation", "image", "image_url", "photo", "vin", "proprietaire", "owner", "conducteur"];

function scanKeys(v: unknown, path: string, hits: Set<string>, imgs: { n: number }) {
  if (v == null) return;
  if (typeof v === "string") {
    if (v.startsWith("data:image") || (v.length > 2000 && /^[A-Za-z0-9+/=]+$/.test(v))) imgs.n++;
    return;
  }
  if (Array.isArray(v)) {
    for (const x of v) scanKeys(x, path, hits, imgs);
    return;
  }
  if (typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const lk = k.toLowerCase();
      if (FORBIDDEN.includes(lk)) hits.add(`${path}.${k}`);
      scanKeys(x, path, hits, imgs);
    }
  }
}

export function rgpdChecks(b: CampaignBundle): RgpdCheck[] {
  const c = b.campaign;
  const out: RgpdCheck[] = [];
  const hits = new Set<string>();
  const imgs = { n: 0 };
  for (const [name, rows] of Object.entries({ observations: b.observations, places: b.spots, circuits: b.circuits, passages: b.passruns, decisions: b.decisions })) scanKeys(rows, name, hits, imgs);
  out.push({
    id: "schema",
    label: "Schéma minimal : ni plaque complète, ni image, ni VIN, ni propriétaire",
    ok: hits.size === 0,
    detail: hits.size ? `Champs interdits trouvés : ${[...hits].join(", ")}` : "Aucun champ plaque_complete, image_url, vin ou proprietaire dans les enregistrements.",
  });
  out.push({ id: "images", label: "Aucune image stockée", ok: imgs.n === 0, detail: imgs.n ? `${imgs.n} valeur(s) ressemblant à une image encodée.` : "Les prises de vue restent en mémoire du téléphone et sont libérées après analyse." });
  const obs = b.observations.filter((o) => !o.deleted);
  const frags = obs.filter((o) => o.plate_fragment);
  const rule = c.fragment_rule ?? "first4";
  const bad = frags.filter((o) => looksLikeFullPlate(o.plate_fragment!) || toFragment(o.plate_fragment!, rule).fragment !== o.plate_fragment);
  if (c.id_mode === "RGPD_VISUAL_ONLY") {
    out.push({ id: "mode", label: "Mode visuel strict : aucun caractère de plaque", ok: frags.length === 0, detail: frags.length ? `${frags.length} observation(s) portent un fragment malgré le mode visuel.` : "Aucun fragment de plaque enregistré." });
  } else {
    out.push({
      id: "fragments",
      label: `Fragments conformes à la règle « ${FRAGMENT_RULES.find((r) => r.id === rule)?.label ?? rule} »`,
      ok: bad.length === 0,
      detail: bad.length ? `${bad.length} fragment(s) trop longs ou assimilables à une plaque complète.` : `${frags.length} fragment(s) contrôlé(s), tous tronqués (exemple de format : ${FRAGMENT_RULES.find((r) => r.id === rule)?.example}).`,
    });
  }
  out.push({ id: "retention", label: "Durée de conservation définie", ok: !!c.retention, detail: c.retention || "À renseigner dans les paramètres de la campagne." });
  out.push({ id: "contact", label: "Contact affiché aux riverains (ordre de mission)", ok: !!c.contact, detail: c.contact || "À renseigner dans les paramètres de la campagne." });
  return out;
}

export async function datasetFingerprint(b: CampaignBundle) {
  const hash = await sha256Hex(canonicalDataset(b));
  const c = b.campaign;
  return { hash, sealed: c.lock_hash ?? null, intact: c.lock_hash ? c.lock_hash === hash : null };
}

const MEASURES = [
  "Troncature immédiate en mémoire de toute plaque lue (clavier, dictée, caméra) selon la règle de la campagne ; la chaîne complète n'est jamais écrite.",
  "Aucune image stockée : la caméra analyse une vignette en mémoire, bande de plaque floutée avant analyse ; la vignette éventuellement envoyée au serveur (320 px) n'est ni écrite sur disque ni journalisée.",
  "Mode RGPD visuel strict disponible : catégorie, couleur et modèle approché seulement.",
  "Restitutions agrégées : grilles, taux, durées et ratios statistiques ; aucune donnée nominative.",
  "Journal d'audit horodaté de chaque création, correction et suppression (auteur, rôle, motif).",
  "Scellement du jeu de données certifié par empreinte SHA-256 ; toute modification ultérieure est détectée.",
  "Accès par rôle (administrateur, chargé d'études, géomaticien, enquêteur, élu) ; jetons d'enquêteur limités au circuit et à la durée de l'enquête.",
];

export function rgpdSheetText(b: CampaignBundle, checks: RgpdCheck[], fp: { hash: string; sealed: string | null; intact: boolean | null }): string {
  const c = b.campaign;
  const mode = ID_MODES.find((m) => m.id === c.id_mode);
  const lines = [
    "FICHE DE CONFORMITÉ RGPD — ENQUÊTE D'OCCUPATION ET DE ROTATION DU STATIONNEMENT",
    "",
    `Traitement : ${c.name} (${c.study_id})`,
    `Commune : ${c.commune} (INSEE ${c.insee}) · Maîtrise d'ouvrage : ${c.client || "—"} · Opérateur : ${c.operator || "—"}`,
    `Période de collecte : du ${c.date_start} au ${c.date_end}`,
    `Finalité : diagnostic de l'offre et de l'usage du stationnement public (occupation, rotation, durées, respect de la réglementation).`,
    `Base légale : mission d'intérêt public (RGPD art. 6-1-e).`,
    `Données collectées : ${mode?.label ?? c.id_mode} — ${mode?.hint ?? ""}`,
    `Conservation : ${c.retention || "non renseignée"} · Contact : ${c.contact || "non renseigné"}`,
    "",
    "CONTRÔLES AUTOMATIQUES DU JEU DE DONNÉES",
    ...checks.map((k) => `[${k.ok ? "OK" : "À CORRIGER"}] ${k.label} — ${k.detail}`),
    "",
    "MESURES TECHNIQUES DE PROTECTION",
    ...MEASURES.map((m) => `- ${m}`),
    "",
    "INTÉGRITÉ",
    `Empreinte SHA-256 du jeu de données à la date d'édition : ${fp.hash}`,
    fp.sealed ? `Empreinte scellée le ${c.locked_at ?? "?"} par ${c.locked_by ?? "?"} : ${fp.sealed} — ${fp.intact ? "jeu de données intègre" : "ATTENTION : jeu modifié depuis le scellement"}` : "Jeu de données non scellé (campagne en cours).",
    "",
    `Édité le ${new Date().toLocaleString("fr-FR")}.`,
  ];
  return lines.join("\r\n") + "\r\n";
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Version imprimable (A4) de la fiche, pour « Imprimer → Enregistrer au format PDF ». */
export function rgpdSheetHtml(b: CampaignBundle, checks: RgpdCheck[], fp: { hash: string; sealed: string | null; intact: boolean | null }): string {
  const c = b.campaign;
  const mode = ID_MODES.find((m) => m.id === c.id_mode);
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Conformité RGPD — ${esc(c.study_id)}</title><style>
@page{size:A4;margin:16mm}body{font:11pt/1.45 system-ui,sans-serif;color:#1a1c1b;max-width:180mm;margin:auto}h1{font-size:16pt;margin:0 0 4mm}h2{font-size:12pt;margin:6mm 0 2mm;border-bottom:1px solid #ccc}
table{border-collapse:collapse;width:100%}td{border:1px solid #ccc;padding:2mm;vertical-align:top}td.k{width:9mm;text-align:center;font-weight:700}.ok{color:#006c10}.ko{color:#b3261e}code{font-size:9pt;word-break:break-all}.muted{color:#555;font-size:9pt}
</style></head><body>
<h1>Fiche de conformité RGPD</h1>
<p><strong>${esc(c.name)}</strong> — ${esc(c.study_id)}<br>${esc(c.commune)} (INSEE ${esc(c.insee)}) · Maîtrise d'ouvrage : ${esc(c.client || "—")} · Opérateur : ${esc(c.operator || "—")}<br>Collecte du ${esc(c.date_start)} au ${esc(c.date_end)}</p>
<h2>Traitement</h2>
<p>Finalité : diagnostic de l'offre et de l'usage du stationnement public (occupation, rotation, durées, respect).<br>Base légale : mission d'intérêt public (art. 6-1-e du RGPD).<br>Données : ${esc(mode?.label ?? c.id_mode)} — ${esc(mode?.hint ?? "")}<br>Conservation : ${esc(c.retention || "non renseignée")} · Contact : ${esc(c.contact || "non renseigné")}</p>
<h2>Contrôles automatiques du jeu de données</h2>
<table>${checks.map((k) => `<tr><td class="k ${k.ok ? "ok" : "ko"}">${k.ok ? "✓" : "✗"}</td><td><strong>${esc(k.label)}</strong><br><span class="muted">${esc(k.detail)}</span></td></tr>`).join("")}</table>
<h2>Mesures techniques de protection</h2>
<ul>${MEASURES.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
<h2>Intégrité</h2>
<p>Empreinte SHA-256 à la date d'édition :<br><code>${fp.hash}</code></p>
<p>${fp.sealed ? `Empreinte scellée le ${esc(c.locked_at ?? "?")} par ${esc(c.locked_by ?? "?")} :<br><code>${fp.sealed}</code><br>${fp.intact ? '<strong class="ok">Jeu de données intègre.</strong>' : '<strong class="ko">Jeu de données modifié depuis le scellement.</strong>'}` : "Jeu de données non scellé (campagne en cours)."}</p>
<p class="muted">Édité le ${new Date().toLocaleString("fr-FR")} — Atelier Stationnement.</p>
<script>window.onload=()=>setTimeout(()=>window.print(),300)</script>
</body></html>`;
}

/* ---------------- Paquet zip ---------------- */

export interface PackFile {
  name: string;
  content: string;
  label: string;
}

export async function buildPackFiles(b: CampaignBundle): Promise<{ files: PackFile[]; join: JoinCheck; checks: RgpdCheck[]; fp: { hash: string; sealed: string | null; intact: boolean | null } }> {
  const a = analyse(b, { display: "egal" });
  const csv = observationsToCsv(b);
  const geo = spotsGeoJSON(b, "EPSG:4326");
  const join = joinCheck(csv, geo);
  const checks = rgpdChecks(b);
  const fp = await datasetFingerprint(b);
  const obs = latestObservations(b.observations, b.spots).filter((o) => !o.deleted);
  const c = b.campaign;
  const files: PackFile[] = [
    { name: "observations.csv", content: csv, label: "Relevés normalisés (US-53)" },
    { name: "observations_etendu.csv", content: observationsToCsv(b, { extended: true, match: a.match }), label: "Relevés + passage, horodatage ISO, stationnement, signature visuelle" },
    { name: "places_sections.geojson", content: JSON.stringify(geo), label: "Couche des places et sections, WGS84 (EPSG:4326)" },
    { name: "places_sections_L93.geojson", content: JSON.stringify(spotsGeoJSON(b, "EPSG:2154")), label: "Même couche en Lambert-93 (EPSG:2154)" },
    { name: "troncons.geojson", content: JSON.stringify(tronconsGeoJSON(b)), label: "Tronçons" },
    { name: "circuits.geojson", content: JSON.stringify(circuitsGeoJSON(b)), label: "Circuits d'enquête" },
    { name: "observations.geojson", content: JSON.stringify(observationsGeoJSON(b, obs)), label: "Positions GPS des relevés" },
    { name: "grille_rotation.csv", content: gridCsv(a), label: "Grille occupation–rotation (notation « = »)" },
    { name: "ratios.csv", content: ratiosCsv(b, a), label: "Ratios CERTU et classes de durée" },
    { name: "fiche_signaletique.json", content: JSON.stringify(ficheJson(b), null, 2), label: "Fiche signalétique et paramètres" },
    { name: "conformite_rgpd.txt", content: rgpdSheetText(b, checks, fp), label: "Contrôles de minimisation (US-39)" },
  ];
  const readme = [
    "ATELIER STATIONNEMENT — PAQUET D'EXPORT",
    "",
    `Étude : ${c.name} (${c.study_id}) — ${c.commune} (INSEE ${c.insee})`,
    `Période : du ${c.date_start} au ${c.date_end} · ${c.passes.length} passages (${c.passes[0]?.hour ?? "—"} à ${c.passes[c.passes.length - 1]?.hour ?? "—"}, pas de ${c.schedule.stepMin} min)`,
    `Offre : ${a.spots.length} places et sections analysées, ${a.totalCapacity} places de capacité · ${obs.length} observations · ${hoursLabel(a.placeHours * 60)} places × heures occupées`,
    `Généré le ${new Date().toLocaleString("fr-FR")}`,
    "",
    `Empreinte SHA-256 du jeu de données : ${fp.hash}`,
    fp.sealed ? `Jeu certifié le ${c.locked_at} par ${c.locked_by} — empreinte scellée ${fp.sealed} — ${fp.intact ? "intègre" : "MODIFIÉ depuis le scellement"}` : "Jeu de données non scellé (campagne en cours).",
    "",
    "CONTENU",
    ...files.map((f) => `- ${f.name} : ${f.label}`),
    "",
    "FORMAT",
    "CSV : séparateur « ; », UTF-8 avec BOM (ouverture directe dans Excel et QGIS).",
    "Colonnes de observations.csv : circuit;heure_passage;id_place_ou_section;etat;identifiant_vehicule;hors_case;type_infraction;latitude;longitude",
    "identifiant_vehicule : « = » pour un véhicule déjà vu au passage précédent, fragment de plaque ou signature visuelle (catégorie, couleur), « ? » si illisible.",
    "",
    "JOINTURE DANS QGIS",
    "Couche places_sections → Propriétés → Jointures → ajouter observations.csv, champ de jointure « id_place_ou_section », champ cible « id ».",
    `Contrôle à l'export : ${join.matched} / ${join.rows} lignes rattachées (${join.rows ? Math.round((join.matched / join.rows) * 1000) / 10 : 100} %), dont ${join.offSpotMatched} / ${join.offSpot} véhicules hors case rattachés à leur place ou section.`,
  ].join("\r\n");
  files.unshift({ name: "LISEZMOI.txt", content: readme + "\r\n", label: "Description du paquet, empreinte, jointure" });
  return { files, join, checks, fp };
}

export async function zipPack(files: PackFile[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.content);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
