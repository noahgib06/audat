import type {
  CampaignStatus,
  IdMode,
  InfractionCode,
  ObsStatus,
  Orientation,
  Protocol,
  Regulation,
  RespectIndex,
  VehicleColor,
  VehicleType,
} from "../types";

/** Typologie carrosserie (US-26) — 6 boutons. */
export const VEHICLE_TYPES: { id: VehicleType; label: string; abbr: string; icon: string }[] = [
  { id: "citadine", label: "Citadine", abbr: "CIT", icon: "🚗" },
  { id: "berline_break", label: "Berline / Break", abbr: "BER", icon: "🚘" },
  { id: "suv_4x4", label: "SUV / 4x4", abbr: "SUV", icon: "🚙" },
  { id: "utilitaire_fourgon", label: "Utilitaire / Fourgon", abbr: "UTI", icon: "🚐" },
  { id: "monospace_ludospace", label: "Monospace / Ludospace", abbr: "MON", icon: "🚌" },
  { id: "deux_roues_autre", label: "Deux-roues / Autre", abbr: "2RM", icon: "🏍️" },
];

/** Palette couleur véhicule (US-26) — 8 pastilles ; ce sont des couleurs de carrosserie, pas une palette de données. */
export const VEHICLE_COLORS: { id: VehicleColor; label: string; abbr: string; swatch: string; ink: string }[] = [
  { id: "blanc", label: "Blanc", abbr: "BLA", swatch: "#f4f4f2", ink: "#111" },
  { id: "noir", label: "Noir", abbr: "NOI", swatch: "#1d1d1f", ink: "#fff" },
  { id: "gris_argent", label: "Gris / Argent", abbr: "GRI", swatch: "#9aa0a6", ink: "#111" },
  { id: "bleu", label: "Bleu", abbr: "BLE", swatch: "#2457b5", ink: "#fff" },
  { id: "rouge", label: "Rouge", abbr: "ROU", swatch: "#c62b2b", ink: "#fff" },
  { id: "vert", label: "Vert", abbr: "VER", swatch: "#2f7d3b", ink: "#fff" },
  { id: "jaune_orange", label: "Jaune / Orange", abbr: "JAU", swatch: "#f0a020", ink: "#111" },
  { id: "marron_beige", label: "Marron / Beige", abbr: "MAR", swatch: "#a47a4f", ink: "#fff" },
];

export const typeLabel = (t?: VehicleType | null) => VEHICLE_TYPES.find((v) => v.id === t)?.label ?? "";
export const colorLabel = (c?: VehicleColor | null) => VEHICLE_COLORS.find((v) => v.id === c)?.label ?? "";

export type RegFamily = "gratuit" | "payant" | "reserve" | "interdit";

/** Catégories réglementaires (US-13). Couleur par famille, code court pour l'encodage composite carte + texte. */
export const REGULATIONS: { id: Regulation; label: string; code: string; family: RegFamily }[] = [
  { id: "gratuit", label: "Gratuit", code: "G", family: "gratuit" },
  { id: "zone_bleue", label: "Zone bleue (disque)", code: "ZB", family: "gratuit" },
  { id: "zone_matin_apres_midi", label: "Zone matin / après-midi", code: "ZMA", family: "gratuit" },
  { id: "payant_rotatif", label: "Payant rotatif", code: "PR", family: "payant" },
  { id: "payant_longue_duree", label: "Payant longue durée", code: "PLD", family: "payant" },
  { id: "payant_mixte_residentiel", label: "Payant mixte résidentiel", code: "PMX", family: "payant" },
  { id: "livraison", label: "Livraison (ZL)", code: "ZL", family: "reserve" },
  { id: "taxi", label: "Taxi (Tx)", code: "Tx", family: "reserve" },
  { id: "pmr", label: "PMR / GIG-GIC", code: "PMR", family: "reserve" },
  { id: "irve", label: "Recharge électrique (IRVE)", code: "IRVE", family: "reserve" },
  { id: "autopartage", label: "Autopartage", code: "AP", family: "reserve" },
  { id: "deux_roues", label: "Deux-roues motorisés", code: "2RM", family: "reserve" },
  { id: "police", label: "Police / services", code: "Pol", family: "reserve" },
  { id: "interdit_arret_bus", label: "Interdit — arrêt de bus", code: "ab", family: "interdit" },
  { id: "interdit_passage_pieton", label: "Interdit — passage piéton", code: "pp", family: "interdit" },
  { id: "interdit_bateau", label: "Interdit — bateau / entrée charretière", code: "bt", family: "interdit" },
  { id: "interdit_trottoir", label: "Interdit — trottoir", code: "t", family: "interdit" },
];

export const REG_FAMILIES: { id: RegFamily; label: string }[] = [
  { id: "gratuit", label: "Gratuit / disque" },
  { id: "payant", label: "Payant" },
  { id: "reserve", label: "Réservé" },
  { id: "interdit", label: "Interdit" },
];

export const regulationOf = (r: Regulation) => REGULATIONS.find((x) => x.id === r) ?? REGULATIONS[0];

/** Places qui comptent dans la capacité licite offerte au public (hors réservé et interdit). */
export const isPublicLegal = (r: Regulation) => {
  const f = regulationOf(r).family;
  return f === "gratuit" || f === "payant";
};

export const ORIENTATIONS: { id: Orientation; label: string; angle: number; pitch: number }[] = [
  // angle = rotation du grand côté par rapport à l'axe de la rangée ; pitch = emprise le long du trottoir (m)
  { id: "creneau", label: "Parallèle (créneau)", angle: 0, pitch: 5.0 },
  { id: "bataille", label: "Perpendiculaire (bataille)", angle: 90, pitch: 2.5 },
  { id: "epi45", label: "En épi à 45°", angle: 45, pitch: 3.2 },
  { id: "epi-45", label: "En épi à −45°", angle: -45, pitch: 3.2 },
];

export const INFRACTIONS: { id: InfractionCode; label: string; icon: string }[] = [
  { id: "t", label: "Sur trottoir", icon: "🚶" },
  { id: "ct", label: "À cheval sur trottoir", icon: "↧" },
  { id: "df", label: "Double file", icon: "⇉" },
  { id: "pp", label: "Passage piéton", icon: "🦓" },
  { id: "pc", label: "Piste / bande cyclable", icon: "🚲" },
  { id: "ab", label: "Arrêt de bus", icon: "🚏" },
  { id: "zl", label: "Zone livraison occupée", icon: "📦" },
  { id: "au", label: "Autre interdit matérialisé", icon: "⛔" },
];

export const PROTOCOLS: { id: Protocol; label: string; hint: string }[] = [
  { id: "occupation_rotation", label: "Occupation–Rotation", hint: "Passages répétés, identification des véhicules, durées" },
  { id: "inventaire", label: "Inventaire de l'offre", hint: "Recensement des places et de la réglementation" },
  { id: "occupation_respect", label: "Occupation–Respect", hint: "Validité des titres, tolérances, verbalisation" },
  { id: "livraison", label: "Zones de livraison", hint: "Pas de 10 min, manutention, double file à 50 m" },
  { id: "temps_recherche", label: "Temps de recherche (Sareco)", hint: "Rayon 250 m, échec 20'/30', 40 min max par site" },
];

export const CAMPAIGN_STATUS: { id: CampaignStatus; label: string }[] = [
  { id: "brouillon", label: "Brouillon" },
  { id: "preparation", label: "Préparation" },
  { id: "terrain", label: "Terrain en cours" },
  { id: "cloturee", label: "Clôturée" },
];

/** Suffixe « — Tn » d'un nom de campagne (tiret cadratin, demi-cadratin ou trait d'union, entouré d'espaces). */
const ROUND_SUFFIX = /\s+[—–-]\s+T(\d+)$/;

/** Numéro du relevé suivant dans une série avant / après ou d'observatoire (US-06, US-70) : « Centre — T1 » donne 2, un nom sans suffixe donne 1. */
export const nextRound = (name: string) => {
  const m = ROUND_SUFFIX.exec(name.trim());
  return m ? Number(m[1]) + 1 : 1;
};

/** Nom de la campagne dupliquée : le suffixe éventuel est remplacé par celui du relevé suivant (« Centre — T1 » donne « Centre — T2 »). */
export const nextRoundName = (name: string) => `${name.trim().replace(ROUND_SUFFIX, "")} — T${nextRound(name)}`;

export const ID_MODES: { id: IdMode; label: string; hint: string }[] = [
  {
    id: "RGPD_VISUAL_ONLY",
    label: "Empreinte visuelle seule (recommandé)",
    hint: "Catégorie + couleur + modèle approché. Aucune lecture de plaque, aucun module OCR chargé.",
  },
  {
    id: "PARTIAL_PLATE_FRAGMENT",
    label: "Fragment de plaque (3–4 caractères)",
    hint: "Conforme au sujet : seuls les premiers caractères sont conservés. Une plaque complète est refusée.",
  },
  {
    id: "HYBRID",
    label: "Hybride",
    hint: "Empreinte visuelle + fragment optionnel pour lever les ambiguïtés.",
  },
];

export const OBS_STATUS: Record<ObsStatus, string> = {
  libre: "Libre",
  occupee: "Occupée",
  hors_case: "Hors case",
  neutralisee: "Neutralisée",
  exempte: "Exempté",
  arret_manoeuvre: "Arrêt / manœuvre",
};

/** Codes climatiques CERTU (US-05). */
export const CLIMATE_CODES: { id: string; label: string }[] = [
  { id: "B", label: "Beau temps" },
  { id: "C", label: "Couvert" },
  { id: "PL", label: "Pluie légère" },
  { id: "PF", label: "Pluie forte" },
  { id: "G", label: "Gel" },
  { id: "N", label: "Neige" },
];

/** Fiche signalétique CERTU (US-03). */
export const POSITION_CODES: { id: string; label: string }[] = [
  { id: "IH", label: "IH — Inclus dans l'hypercentre" },
  { id: "TIH", label: "TIH — Tangent intérieur à l'hypercentre" },
  { id: "TEH", label: "TEH — Tangent extérieur à l'hypercentre" },
  { id: "EH", label: "EH — Extérieur à l'hypercentre" },
  { id: "PR", label: "PR — Parc relais" },
];
export const DENSITY_CODES: { id: string; label: string }[] = [
  { id: "A", label: "A — Aucun commerce" },
  { id: "B", label: "B — Commerces rares" },
  { id: "C", label: "C — Densité moyenne" },
  { id: "D", label: "D — Forte densité" },
  { id: "E", label: "E — Commerces continus hypercentraux" },
];
export const ACTIVITY_CODES: { id: string; label: string }[] = [
  { id: "B", label: "B — Balnéaire" },
  { id: "H", label: "H — Sports d'hiver" },
  { id: "E", label: "E — Estivale" },
  { id: "M", label: "M — Marché" },
  { id: "S", label: "S — Soirée" },
  { id: "W", label: "W — Week-end" },
];
/** Générateurs de stationnement à proximité (US-03). */
export const GENERATORS = ["Gare", "Hôpital", "Université", "Centre commercial", "Stade"];

/** Événements exogènes (US-05). */
export const EVENT_KINDS: { id: string; label: string }[] = [
  { id: "travaux", label: "Travaux de voirie (tronçon neutralisé)" },
  { id: "manifestation", label: "Manifestation" },
  { id: "foire", label: "Foire / marché exceptionnel" },
  { id: "horodateurs", label: "Panne d'horodateurs" },
  { id: "controle", label: "Contrôle renforcé de la police municipale" },
  { id: "autre", label: "Autre" },
];

/** Indices du relevé occupation–respect, forme « payant rotatif » (Certu, p. 48–53). */
export const RESPECT_INDICES: { id: RespectIndex; label: string; group: string }[] = [
  { id: "a", label: "Place payante vide", group: "Places payantes" },
  { id: "b", label: "En règle (ticket, disque ou résident)", group: "Places payantes" },
  { id: "c", label: "Dépassement < 10 min, sans PV", group: "Places payantes" },
  { id: "d", label: "Dépassement > 10 min, sans PV", group: "Places payantes" },
  { id: "e", label: "Non payé / sans disque, sans PV", group: "Places payantes" },
  { id: "f", label: "Dépassement > 10 min, avec PV", group: "Places payantes" },
  { id: "g", label: "Non payé, avec PV", group: "Places payantes" },
  { id: "h", label: "Livraison — usage régulier", group: "Zone de livraison" },
  { id: "i", label: "Livraison — illicite sans PV", group: "Zone de livraison" },
  { id: "j", label: "Livraison — illicite avec PV", group: "Zone de livraison" },
  { id: "k", label: "Illicite côté payant, sans PV", group: "Stationnement illicite" },
  { id: "l", label: "Illicite côté opposé, sans PV", group: "Stationnement illicite" },
  { id: "m", label: "Illicite côté payant, avec PV", group: "Stationnement illicite" },
  { id: "n", label: "Illicite côté opposé, avec PV", group: "Stationnement illicite" },
  { id: "o", label: "Place spéciale vide", group: "Cas particuliers" },
  { id: "p", label: "Place spéciale, usage régulier", group: "Cas particuliers" },
  { id: "q", label: "Place spéciale, infraction", group: "Cas particuliers" },
];

/** Couleurs des circuits (identité, ordre fixe — mêmes teintes que la palette catégorielle). */
export const CIRCUIT_COLORS = ["#008a17", "#f47230", "#257de0", "#6a4ce2", "#ee7fac", "#00b894", "#f2a600", "#ec4647"];
