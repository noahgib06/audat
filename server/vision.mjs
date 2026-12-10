import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

/**
 * Reconnaissance visuelle optionnelle (US-34 / US-35), par Gemini (Google) ou par Claude (Anthropic).
 * - L'image arrive déjà recadrée sur la mire, réduite (≤ 320 px) et floutée sur la bande de plaque par le téléphone :
 *   plaques et visages y sont illisibles par construction.
 * - Elle n'est jamais écrite sur disque ni journalisée ; seul le JSON (catégorie, couleur, modèle approché) est renvoyé.
 * - Service choisi au démarrage : Gemini si GEMINI_API_KEY est définie (modèle GEMINI_MODEL, gemini-4-hydrogen par
 *   défaut, puis les modèles de secours GEMINI_FALLBACK_MODELS s'il est saturé ou indisponible), sinon Claude si des identifiants Anthropic sont disponibles (ANTHROPIC_API_KEY, ou `ant auth login` puis
 *   VISION=on). VISION=off coupe la reconnaissance, quel que soit le service.
 * - Gemini : l'offre gratuite de Google AI Studio convient aux essais. Les conditions de Google imposent l'offre payante
 *   pour un outil mis à disposition d'utilisateurs de l'Espace économique européen, de Suisse ou du Royaume-Uni.
 *   Les échanges sont envoyés avec `store: false` : Google ne les garde pas pour une consultation ultérieure.
 * - Claude : pour un usage réel, activer la non-conservation des données (ZDR) côté Anthropic.
 */

const CATEGORIES = ["Citadine", "Berline / Break", "SUV / 4x4", "Utilitaire / Fourgon", "Monospace / Ludospace", "Deux-roues / Autre"];
const COULEURS = ["Blanc", "Noir", "Gris / Argent", "Bleu", "Rouge", "Vert", "Jaune / Orange", "Marron / Beige"];
const IMPLANTATIONS = ["creneau", "bataille", "epi"];
const NATURES = ["canopee", "ombre", "autre"];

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

/** Service de reconnaissance actif : « gemini », « claude » ou null. */
export function visionProvider() {
  if ((process.env.VISION ?? "").toLowerCase() === "off") return null;
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.VISION === "on") return "claude";
  return null;
}

export function visionEnabled() {
  return visionProvider() !== null;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

const vehicleBody = (out, t0, model) => ({
  vehicule_present: out.vehicule_present,
  categorie: out.categorie,
  couleur: out.couleur,
  modele_approx: out.modele_approx,
  confiance: clamp01(out.confiance),
  duree_ms: Date.now() - t0,
  modele_ia: model,
});

/** @returns {Promise<{status:number, body:object}>} */
export async function describeVehicle(imageBase64) {
  const provider = visionProvider();
  if (!provider) return { status: 503, body: { error: "Reconnaissance visuelle non configurée sur ce serveur." } };
  if (typeof imageBase64 !== "string" || imageBase64.length > 400_000) {
    return { status: 400, body: { error: "Image absente ou trop lourde (le téléphone doit envoyer une vignette réduite)." } };
  }
  return provider === "gemini" ? describeVehicleGemini(imageBase64) : describeVehicleClaude(imageBase64);
}

/* ---------------- Pré-inventaire sur orthophoto (US-08, US-09) ---------------- */

/** @returns {Promise<{status:number, body:object}>} */
export async function detectSpots(imageBase64, meta = {}) {
  const provider = visionProvider();
  if (!provider) return { status: 503, body: { error: "Détection IA non configurée sur ce serveur." } };
  if (typeof imageBase64 !== "string" || imageBase64.length > 3_000_000) {
    return { status: 400, body: { error: "Image absente ou trop lourde (2 Mo au plus)." } };
  }
  const w = Math.round(Number(meta.width) || 0);
  const h = Math.round(Number(meta.height) || 0);
  const mpp = Number(meta.mpp) || 0.2;
  return provider === "gemini" ? detectSpotsGemini(imageBase64, w, h, mpp) : detectSpotsClaude(imageBase64, w, h, mpp);
}

/* ---------------- Claude (Anthropic) ---------------- */

let client = null;
const getClient = () => (client ??= new Anthropic());

async function describeVehicleClaude(imageBase64) {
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
    return { status: 200, body: vehicleBody(out, t0, response.model) };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return { status: 503, body: { error: "Identifiants Anthropic invalides ou absents." } };
    if (error instanceof Anthropic.RateLimitError) return { status: 429, body: { error: "Quota de reconnaissance atteint, réessayez." } };
    if (error instanceof Anthropic.BadRequestError) return { status: 400, body: { error: `Requête refusée : ${error.message}` } };
    if (error instanceof Anthropic.APIConnectionError) return { status: 503, body: { error: "Service de reconnaissance injoignable." } };
    if (error instanceof Anthropic.APIError) return { status: 502, body: { error: `Erreur du service (${error.status}).` } };
    throw error;
  }
}

const SpotsSchema = z.object({
  places: z.array(
    z.object({
      x: z.number(),
      y: z.number(),
      longueur_px: z.number(),
      largeur_px: z.number(),
      azimut_deg: z.number(),
      implantation: z.enum(IMPLANTATIONS),
      confiance: z.number(),
    }),
  ),
  masques: z.array(
    z.object({
      x1: z.number(),
      y1: z.number(),
      x2: z.number(),
      y2: z.number(),
      nature: z.enum(NATURES),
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

async function detectSpotsClaude(imageBase64, w, h, mpp) {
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
          .map((p) => ({ ...p, confiance: clamp01(p.confiance) })),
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

/* ---------------- Gemini (Google AI Studio, Interactions API) ---------------- */

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const GEMINI_REVISION = "2026-05-20";
const geminiModel = () => process.env.GEMINI_MODEL || "gemini-4-hydrogen";
/** Codes par lesquels Gemini signale un contenu bloqué. */
const GEMINI_BLOCKS = new Set(["safety", "recitation", "spii", "prohibited_content", "blocklist", "image_safety"]);

/**
 * Modèles de secours (GEMINI_FALLBACK_MODELS, séparés par des virgules ; vide pour n'en garder aucun), essayés dans
 * l'ordre quand le précédent est saturé, sans quota, retiré, payant ou trop lent. Par défaut gemini-flash-lite-latest,
 * le plus léger et le plus disponible de l'offre gratuite (vérifié le 2026-12-10, quand gemini-4-hydrogen renvoyait 503).
 */
const geminiModels = () => {
  const fallbacks = (process.env.GEMINI_FALLBACK_MODELS ?? "gemini-flash-lite-latest")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return [...new Set([geminiModel(), ...fallbacks])];
};

class GeminiFailure extends Error {
  /** `fallback` : l'échec tient au modèle (saturé, quota, retiré, lent), un autre modèle peut réussir. */
  constructor(status, message, fallback = false) {
    super(message);
    this.status = status;
    this.fallback = fallback;
  }
}

/**
 * Un échange non diffusé avec Gemini : une image JPEG, une consigne, une sortie JSON imposée par `schema`.
 * Essaie le modèle configuré puis les modèles de secours, dans le délai total `timeoutMs`.
 * Renvoie l'objet JSON produit et le modèle qui a répondu ; lève GeminiFailure (statut HTTP et message pour l'interface),
 * celle du modèle configuré si aucun modèle n'a pu répondre.
 */
async function askGemini({ timeoutMs, ...request }) {
  const models = geminiModels();
  const deadline = Date.now() + timeoutMs;
  let first = null;
  for (const [i, model] of models.entries()) {
    const left = deadline - Date.now();
    if (left < 1000) break;
    const last = i === models.length - 1;
    try {
      // tant qu'il reste un modèle de secours, on lui garde 40 % du temps restant
      return await askGeminiModel(model, last ? left : Math.round(left * 0.6), request);
    } catch (error) {
      if (!(error instanceof GeminiFailure) || !error.fallback) throw error;
      first ??= error;
      if (!last) console.warn(`[vision] ${model} indisponible (${error.status}), essai de ${models[i + 1]}`);
    }
  }
  throw first ?? new GeminiFailure(504, `Le service de ${request.label} n'a pas répondu à temps, réessayez.`);
}

async function askGeminiModel(model, timeoutMs, { imageBase64, text, schema, thinking, maxTokens, label, incomplete }) {
  let res;
  try {
    res = await fetch(GEMINI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY, "Api-Revision": GEMINI_REVISION },
      body: JSON.stringify({
        model,
        input: [
          { type: "image", data: imageBase64, mime_type: "image/jpeg" },
          { type: "text", text },
        ],
        response_format: { type: "text", mime_type: "application/json", schema },
        generation_config: { thinking_level: thinking, max_output_tokens: maxTokens },
        store: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error?.name === "TimeoutError") throw new GeminiFailure(504, `Le service de ${label} n'a pas répondu à temps, réessayez.`, true);
    throw new GeminiFailure(503, `Service de ${label} injoignable.`);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // deux formats d'erreur : celui de l'Interactions API ({ error: { code: "invalid_request", message } }) et celui de
    // la passerelle Google, en tableau ([{ error: { code: 400, status, message, details: [{ reason: "API_KEY_INVALID" }] } }])
    const err = (Array.isArray(data) ? data[0] : data)?.error ?? {};
    const code = String(err.code ?? "");
    const message = String(err.message ?? "");
    const reasons = (Array.isArray(err.details) ? err.details : []).map((d) => String(d?.reason ?? ""));
    if (GEMINI_BLOCKS.has(code)) throw new GeminiFailure(422, "Analyse refusée par le modèle.");
    if (res.status === 401 || code === "authentication" || reasons.some((r) => r.startsWith("API_KEY"))) {
      throw new GeminiFailure(503, "Clé Gemini (GEMINI_API_KEY) invalide ou refusée.");
    }
    if (res.status === 403) throw new GeminiFailure(503, `Accès refusé par Google${message ? ` : ${message}` : "."}`);
    if (res.status === 402) throw new GeminiFailure(503, `Le modèle ${model} demande l'offre payante : choisissez un modèle gratuit (GEMINI_MODEL) ou activez la facturation.`, true);
    if (res.status === 404) throw new GeminiFailure(503, `Modèle Gemini introuvable : vérifiez GEMINI_MODEL (${model}).`, true);
    if (res.status === 429) throw new GeminiFailure(429, `Quota de ${label} atteint, réessayez plus tard.`, true);
    if (res.status === 400) throw new GeminiFailure(400, `Requête refusée : ${message || code || "paramètres invalides"}`);
    // 503 « service_unavailable » : le modèle est saturé chez Google (« high demand »), souvent pour quelques minutes
    if (res.status === 503) throw new GeminiFailure(503, `Le modèle ${model} est saturé chez Google, réessayez dans un instant.`, true);
    throw new GeminiFailure(502, `Erreur du service (${res.status}).`, res.status >= 500);
  }
  if (data?.status === "incomplete") throw new GeminiFailure(502, incomplete);
  if (data?.status !== "completed") {
    if ((data?.errors ?? []).some((e) => GEMINI_BLOCKS.has(String(e?.code)))) throw new GeminiFailure(422, "Analyse refusée par le modèle.");
    throw new GeminiFailure(502, "Réponse non exploitable.");
  }
  // texte produit : steps[].content[] (révision 2026-05-20), ou outputs[] (première version de l'Interactions API)
  const parts = Array.isArray(data.steps) ? data.steps.filter((s) => s?.type === "model_output").flatMap((s) => s.content ?? []) : (data.outputs ?? []);
  const out = parts
    .filter((c) => c?.type === "text")
    .map((c) => c.text)
    .join("");
  try {
    return { json: JSON.parse(out), model: data.model ?? model };
  } catch {
    throw new GeminiFailure(502, "Réponse non exploitable.");
  }
}

const VEHICLE_JSON = {
  type: "object",
  properties: {
    vehicule_present: { type: "boolean" },
    categorie: { type: "string", enum: CATEGORIES },
    couleur: { type: "string", enum: COULEURS },
    modele_approx: { type: "string" },
    confiance: { type: "number", minimum: 0, maximum: 1 },
  },
  required: ["vehicule_present", "categorie", "couleur", "modele_approx", "confiance"],
  additionalProperties: false,
};

async function describeVehicleGemini(imageBase64) {
  const t0 = Date.now();
  try {
    const { json, model } = await askGemini({
      imageBase64,
      text: `${SYSTEM} Décris le véhicule au centre de la mire.`,
      schema: VEHICLE_JSON,
      thinking: "low",
      maxTokens: 4096,
      timeoutMs: 20000,
      label: "reconnaissance",
      incomplete: "Réponse incomplète, réessayez.",
    });
    const out = VehicleSchema.safeParse(json);
    if (!out.success) return { status: 502, body: { error: "Réponse non exploitable." } };
    return { status: 200, body: vehicleBody(out.data, t0, model) };
  } catch (error) {
    if (error instanceof GeminiFailure) return { status: error.status, body: { error: error.message } };
    throw error;
  }
}

/** Coordonnées normalisées de 0 à 1000, la convention de repérage de Gemini. */
const NORM = { type: "number", minimum: 0, maximum: 1000 };
const SEGMENT_JSON = { x1: NORM, y1: NORM, x2: NORM, y2: NORM };

const SPOTS_JSON = {
  type: "object",
  properties: {
    places: {
      type: "array",
      maxItems: 120,
      items: {
        type: "object",
        properties: { ...SEGMENT_JSON, implantation: { type: "string", enum: IMPLANTATIONS }, confiance: { type: "number", minimum: 0, maximum: 1 } },
        required: ["x1", "y1", "x2", "y2", "implantation", "confiance"],
        additionalProperties: false,
      },
    },
    masques: {
      type: "array",
      maxItems: 60,
      items: {
        type: "object",
        properties: { ...SEGMENT_JSON, nature: { type: "string", enum: NATURES } },
        required: ["x1", "y1", "x2", "y2", "nature"],
        additionalProperties: false,
      },
    },
  },
  required: ["places", "masques"],
  additionalProperties: false,
};

const Segment = { x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() };
const GeminiSpotsSchema = z.object({
  places: z.array(z.object({ ...Segment, implantation: z.enum(IMPLANTATIONS), confiance: z.number() })),
  masques: z.array(z.object({ ...Segment, nature: z.enum(NATURES) })),
});

/** Largeur usuelle d'une place (m) selon l'implantation, comme dans l'inventaire (src/lib/inventory.ts). */
const PLACE_WIDTH_M = { creneau: 2.2, bataille: 2.5, epi: 2.5 };

const SYSTEM_SPOTS_GEMINI = [
  "Tu prépares l'inventaire du stationnement sur voirie d'une enquête d'occupation, à partir d'une orthophotographie verticale (nord en haut).",
  "Tu repères les emplacements de stationnement matérialisés au sol (bandes ou angles blancs, poches de stationnement), qu'un véhicule les occupe ou non.",
  "Tu ignores les voies de circulation, les véhicules en mouvement ou en double file, les cours et parkings privés fermés.",
  "Toutes les coordonnées sont normalisées de 0 à 1000 par rapport à l'image : x de 0 (bord gauche) à 1000 (bord droit),",
  "y de 0 (bord haut) à 1000 (bord bas).",
  "Tu ne décris jamais de personne ni de texte lisible.",
].join(" ");

async function detectSpotsGemini(imageBase64, w, h, mpp) {
  if (!w || !h) return { status: 400, body: { error: "Dimensions de l'image absentes." } };
  const lenPx = 5.0 / mpp;
  const prompt = [
    SYSTEM_SPOTS_GEMINI,
    `Image de ${w} × ${h} pixels, résolution ${mpp.toFixed(3)} m par pixel : une place mesure environ 5 × 2,3 m, soit une longueur`,
    `d'environ ${Math.round((lenPx / w) * 1000)} unités si elle est horizontale et ${Math.round((lenPx / h) * 1000)} si elle est verticale.`,
    "Pour chaque emplacement de stationnement : les deux extrémités de son axe long, (x1, y1) et (x2, y2), son implantation",
    "(creneau = grand côté parallèle à la chaussée, bataille = perpendiculaire, epi = oblique) et une confiance entre 0 et 1",
    "(moins de 0,8 si le marquage est peu visible ou supposé).",
    "Dans `masques`, indique les segments de bordure où le marquage est caché par la canopée des arbres ou une ombre portée",
    "(du point x1, y1 au point x2, y2). 120 emplacements au plus, les plus nets d'abord.",
  ].join(" ");
  const t0 = Date.now();
  try {
    const { json, model } = await askGemini({
      imageBase64,
      text: prompt,
      schema: SPOTS_JSON,
      thinking: "medium",
      maxTokens: 32768,
      timeoutMs: 120000,
      label: "détection",
      incomplete: "Réponse tronquée : zoomez sur une portion de rue plus courte.",
    });
    const out = GeminiSpotsSchema.safeParse(json);
    if (!out.success) return { status: 502, body: { error: "Réponse non exploitable." } };
    // retour au contrat de l'interface : pixels de l'image, centre, longueur, largeur et azimut du grand côté
    const X = (n) => (n / 1000) * w;
    const Y = (n) => (n / 1000) * h;
    const r1 = (v) => Math.round(v * 10) / 10;
    const inside = (x, y) => x >= 0 && y >= 0 && x <= w && y <= h;
    const places = out.data.places
      .map((p) => {
        const ax = X(p.x1), ay = Y(p.y1), bx = X(p.x2), by = Y(p.y2);
        const dx = bx - ax, dy = by - ay;
        return {
          x: r1((ax + bx) / 2),
          y: r1((ay + by) / 2),
          longueur_px: r1(Math.hypot(dx, dy)),
          largeur_px: r1(PLACE_WIDTH_M[p.implantation] / mpp),
          azimut_deg: r1(((((Math.atan2(dx, -dy) * 180) / Math.PI) % 180) + 180) % 180),
          implantation: p.implantation,
          confiance: clamp01(p.confiance),
        };
      })
      .filter((p) => inside(p.x, p.y) && p.longueur_px > 0)
      .slice(0, 150);
    const masques = out.data.masques
      .map((m) => ({ x1: r1(X(m.x1)), y1: r1(Y(m.y1)), x2: r1(X(m.x2)), y2: r1(Y(m.y2)), nature: m.nature }))
      .filter((m) => inside(m.x1, m.y1) && inside(m.x2, m.y2))
      .slice(0, 60);
    return { status: 200, body: { places, masques, duree_ms: Date.now() - t0, modele_ia: model } };
  } catch (error) {
    if (error instanceof GeminiFailure) return { status: error.status, body: { error: error.message } };
    throw error;
  }
}
