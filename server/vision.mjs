import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

/**
 * Reconnaissance visuelle optionnelle (US-34 / US-35).
 * - L'image arrive déjà recadrée sur la mire, réduite (≤ 320 px) et floutée sur la bande de plaque par le téléphone :
 *   plaques et visages y sont illisibles par construction.
 * - Elle n'est jamais écrite sur disque ni journalisée ; seul le JSON (catégorie, couleur, modèle approché) est renvoyé.
 * - Activée seulement si des identifiants Anthropic sont disponibles (ANTHROPIC_API_KEY ou `ant auth login`)
 *   et que VISION n'est pas à « off ». Pour un usage réel, activer la non-conservation des données (ZDR) côté Anthropic.
 */

const CATEGORIES = ["Citadine", "Berline / Break", "SUV / 4x4", "Utilitaire / Fourgon", "Monospace / Ludospace", "Deux-roues / Autre"];
const COULEURS = ["Blanc", "Noir", "Gris / Argent", "Bleu", "Rouge", "Vert", "Jaune / Orange", "Marron / Beige"];

const VehicleSchema = z.object({
  vehicule_present: z.boolean(),
  categorie: z.enum(CATEGORIES),
  couleur: z.enum(COULEURS),
  modele_approx: z.string(),
  confiance: z.number(),
});

const SYSTEM = [
  "Tu aides un enquêteur de terrain à décrire un véhicule en stationnement pour une enquête d'occupation-rotation.",
  "Réponds uniquement avec la catégorie de carrosserie, la couleur dominante de la carrosserie, un modèle approché",
  "(une ou deux propositions séparées par « / », ou « inconnu ») et une confiance entre 0 et 1.",
  "Ne retranscris jamais de plaque d'immatriculation, de texte lisible ni aucune caractéristique d'une personne.",
  "Si aucun véhicule n'est visible, mets vehicule_present à false et une confiance faible.",
].join(" ");

export function visionEnabled() {
  if ((process.env.VISION ?? "").toLowerCase() === "off") return false;
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.VISION === "on");
}

let client = null;
const getClient = () => (client ??= new Anthropic());

/** @returns {Promise<{status:number, body:object}>} */
export async function describeVehicle(imageBase64) {
  if (!visionEnabled()) return { status: 503, body: { error: "Reconnaissance visuelle non configurée sur ce serveur." } };
  if (typeof imageBase64 !== "string" || imageBase64.length > 400_000) {
    return { status: 400, body: { error: "Image absente ou trop lourde (le téléphone doit envoyer une vignette réduite)." } };
  }
  const t0 = Date.now();
  try {
    const response = await getClient().beta.messages.parse(
      {
        model: "claude-opus-5-5",
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(VehicleSchema) },
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: imageBase64 } },
              { type: "text", text: "Décris le véhicule au centre de la mire." },
            ],
          },
        ],
      },
      { timeout: 20000 },
    );
    if (response.stop_reason === "refusal") return { status: 422, body: { error: "Analyse refusée par le modèle." } };
    const out = response.parsed_output;
    if (!out) return { status: 502, body: { error: "Réponse non exploitable." } };
    return {
      status: 200,
      body: {
        vehicule_present: out.vehicule_present,
        categorie: out.categorie,
        couleur: out.couleur,
        modele_approx: out.modele_approx,
        confiance: Math.max(0, Math.min(1, out.confiance)),
        duree_ms: Date.now() - t0,
        modele_ia: response.model,
      },
    };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return { status: 503, body: { error: "Identifiants Anthropic invalides ou absents." } };
    if (error instanceof Anthropic.RateLimitError) return { status: 429, body: { error: "Quota de reconnaissance atteint, réessayez." } };
    if (error instanceof Anthropic.BadRequestError) return { status: 400, body: { error: `Requête refusée : ${error.message}` } };
    if (error instanceof Anthropic.APIConnectionError) return { status: 503, body: { error: "Service de reconnaissance injoignable." } };
    if (error instanceof Anthropic.APIError) return { status: 502, body: { error: `Erreur du service (${error.status}).` } };
    throw error;
  }
}

/* ---------------- Pré-inventaire sur orthophoto (US-08, US-09) ---------------- */

const SpotsSchema = z.object({
  places: z.array(
    z.object({
      x: z.number(),
      y: z.number(),
      longueur_px: z.number(),
      largeur_px: z.number(),
      azimut_deg: z.number(),
      implantation: z.enum(["creneau", "bataille", "epi"]),
      confiance: z.number(),
    }),
  ),
  masques: z.array(
    z.object({
      x1: z.number(),
      y1: z.number(),
      x2: z.number(),
      y2: z.number(),
      nature: z.enum(["canopee", "ombre", "autre"]),
    }),
  ),
});

const SYSTEM_SPOTS = [
  "Tu prépares l'inventaire du stationnement sur voirie d'une enquête d'occupation, à partir d'une orthophotographie verticale (nord en haut).",
  "Tu repères les emplacements de stationnement matérialisés au sol (bandes ou angles blancs, poches de stationnement), qu'un véhicule les occupe ou non.",
  "Tu ignores les voies de circulation, les véhicules en mouvement ou en double file, les cours et parkings privés fermés.",
  "Les coordonnées sont en pixels de l'image fournie, origine en haut à gauche, x vers la droite, y vers le bas.",
  "Tu ne décris jamais de personne ni de texte lisible.",
].join(" ");

/** @returns {Promise<{status:number, body:object}>} */
export async function detectSpots(imageBase64, meta = {}) {
  if (!visionEnabled()) return { status: 503, body: { error: "Détection IA non configurée sur ce serveur." } };
  if (typeof imageBase64 !== "string" || imageBase64.length > 3_000_000) {
    return { status: 400, body: { error: "Image absente ou trop lourde (2 Mo au plus)." } };
  }
  const w = Math.round(Number(meta.width) || 0);
  const h = Math.round(Number(meta.height) || 0);
  const mpp = Number(meta.mpp) || 0.2;
  const lenPx = (5.0 / mpp).toFixed(0);
  const widPx = (2.3 / mpp).toFixed(0);
  const prompt = [
    `Image de ${w} × ${h} pixels, résolution ${mpp.toFixed(3)} m par pixel : une place mesure environ ${lenPx} × ${widPx} pixels.`,
    "Pour chaque emplacement de stationnement : centre (x, y), longueur et largeur en pixels, azimut du grand côté en degrés",
    "(0 = vers le haut de l'image, sens horaire, entre 0 et 180), implantation (creneau = grand côté parallèle à la chaussée,",
    "bataille = perpendiculaire, epi = oblique) et confiance entre 0 et 1 (moins de 0,8 si le marquage est peu visible ou supposé).",
    "Dans `masques`, indique les segments de bordure où le marquage est caché par la canopée des arbres ou une ombre portée",
    "(du point x1, y1 au point x2, y2). 120 emplacements au plus, les plus nets d'abord.",
  ].join(" ");
  const t0 = Date.now();
  try {
    const response = await getClient().beta.messages.parse(
      {
        model: "claude-opus-5-5",
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        thinking: { type: "adaptive" },
        output_config: { effort: "medium", format: betaZodOutputFormat(SpotsSchema) },
        system: SYSTEM_SPOTS,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: imageBase64 } },
              { type: "text", text: prompt },
            ],
          },
        ],
      },
      { timeout: 120000 },
    );
    if (response.stop_reason === "refusal") return { status: 422, body: { error: "Analyse refusée par le modèle." } };
    if (response.stop_reason === "max_tokens") return { status: 502, body: { error: "Réponse tronquée : zoomez sur une portion de rue plus courte." } };
    const out = response.parsed_output;
    if (!out) return { status: 502, body: { error: "Réponse non exploitable." } };
    const inside = (x, y) => x >= 0 && y >= 0 && (!w || x <= w) && (!h || y <= h);
    return {
      status: 200,
      body: {
        places: out.places
          .filter((p) => inside(p.x, p.y) && p.longueur_px > 0 && p.largeur_px > 0)
          .slice(0, 150)
          .map((p) => ({ ...p, confiance: Math.max(0, Math.min(1, p.confiance)) })),
        masques: out.masques.filter((m) => inside(m.x1, m.y1) && inside(m.x2, m.y2)).slice(0, 60),
        duree_ms: Date.now() - t0,
        modele_ia: response.model,
      },
    };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return { status: 503, body: { error: "Identifiants Anthropic invalides ou absents." } };
    if (error instanceof Anthropic.RateLimitError) return { status: 429, body: { error: "Quota de détection atteint, réessayez." } };
    if (error instanceof Anthropic.BadRequestError) return { status: 400, body: { error: `Requête refusée : ${error.message}` } };
    if (error instanceof Anthropic.APIConnectionError) return { status: 503, body: { error: "Service de détection injoignable." } };
    if (error instanceof Anthropic.APIError) return { status: 502, body: { error: `Erreur du service (${error.status}).` } };
    throw error;
  }
}
