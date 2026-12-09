/** Contrat OpenAPI de l'API publique (US-73). */
export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "Atelier Stationnement — API",
    version: "1.0.0",
    description:
      "Accès aux campagnes d'enquête de stationnement (méthode CERTU) : offre géoréférencée, observations horodatées, ratios. " +
      "Authentification : en-tête `Authorization: Bearer <jeton>` lorsque le serveur est lancé avec AUTH=on. " +
      "Les élus (lecture seule) reçoivent des observations sans fragment de plaque.",
  },
  servers: [{ url: "/" }],
  components: {
    securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
    parameters: {
      id: { name: "id", in: "path", required: true, schema: { type: "string" }, description: "Identifiant de campagne" },
      crs: { name: "crs", in: "query", schema: { type: "string", enum: ["4326", "2154"] }, description: "Système de coordonnées de sortie" },
    },
  },
  security: [{ bearer: [] }],
  paths: {
    "/api/v1/campaigns": {
      get: { summary: "Liste des campagnes", responses: { 200: { description: "Tableau de campagnes (id, study_id, nom, commune, statut, dates)" } } },
    },
    "/api/v1/campaigns/{id}": {
      get: { summary: "Détail d'une campagne", parameters: [{ $ref: "#/components/parameters/id" }], responses: { 200: { description: "Campagne" }, 404: { description: "Inconnue" } } },
    },
    "/api/v1/campaigns/{id}/spots": {
      get: {
        summary: "Places et sections (GeoJSON, clé `id` = place_code)",
        parameters: [{ $ref: "#/components/parameters/id" }, { $ref: "#/components/parameters/crs" }],
        responses: { 200: { description: "FeatureCollection places_sections" } },
      },
    },
    "/api/v1/campaigns/{id}/observations": {
      get: {
        summary: "Observations horodatées",
        parameters: [
          { $ref: "#/components/parameters/id" },
          { name: "format", in: "query", schema: { type: "string", enum: ["json", "csv", "geojson"] } },
          { name: "pass", in: "query", schema: { type: "integer" }, description: "Filtrer un passage" },
          { name: "anonymise", in: "query", schema: { type: "boolean" }, description: "Open data : retire fragments de plaque, modèle, appareil et auteur ; positions arrondies à 1 m" },
        ],
        responses: { 200: { description: "JSON, CSV normalisé (séparateur ;, UTF-8 BOM) ou GeoJSON" } },
      },
    },
    "/api/v1/campaigns/{id}/ratios": {
      get: { summary: "Ratios CERTU (occupation, rotation, durée moyenne, résidents, congestion…)", parameters: [{ $ref: "#/components/parameters/id" }], responses: { 200: { description: "Ratios avec formule et diagnostic" } } },
    },
    "/api/v1/campaigns/{id}/troncons": {
      get: {
        summary: "Indicateurs agrégés par tronçon (capacité, taux moyen et de pointe, rotation, durée moyenne, ventouses, hors case, occupation horaire)",
        parameters: [{ $ref: "#/components/parameters/id" }, { name: "format", in: "query", schema: { type: "string", enum: ["json", "csv"] } }],
        responses: { 200: { description: "Tableau d'indicateurs, sans aucune donnée de véhicule (publiable en open data)" } },
      },
    },
    "/api/v1/campaigns/{id}/grid": {
      get: { summary: "Grille occupation–rotation et statistiques par passage", parameters: [{ $ref: "#/components/parameters/id" }], responses: { 200: { description: "Lignes et pied de grille" } } },
    },
    "/api/v1/campaigns/{id}/audit": {
      get: { summary: "Journal d'audit (US-67)", parameters: [{ $ref: "#/components/parameters/id" }], responses: { 200: { description: "Entrées horodatées avant / après" } } },
    },
    "/api/sync/push": { post: { summary: "Synchronisation : envoi des modifications locales", responses: { 200: { description: "Enregistrements appliqués" } } } },
    "/api/sync/pull": { get: { summary: "Synchronisation : changements depuis un numéro de séquence", responses: { 200: { description: "Changements" } } } },
    "/api/v1/join/{token}": { get: { summary: "Jonction d'un circuit par QR code (jeton temporaire)", responses: { 200: { description: "Circuit et jeton enquêteur" }, 404: { description: "Jeton expiré" } } } },
    "/api/vision": { post: { summary: "Empreinte visuelle d'un véhicule (vignette floutée, JSON seul)", responses: { 200: { description: "{categorie, couleur, modele_approx, confiance}" } } } },
  },
};

export const docsHtml = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>API — Atelier Stationnement</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;color:#191919}code{background:#f3f3f3;padding:.1rem .3rem;border-radius:4px}
.op{border:1px solid #e7e7e7;border-radius:8px;padding:.6rem .9rem;margin:.5rem 0}.m{font-weight:600;display:inline-block;width:3.5rem}</style>
<h1>API — Atelier Stationnement</h1><p>Contrat OpenAPI : <a href="/api/v1/openapi.json">/api/v1/openapi.json</a></p><div id="ops"></div>
<script>fetch('/api/v1/openapi.json').then(r=>r.json()).then(s=>{const el=document.getElementById('ops');for(const [p,o] of Object.entries(s.paths))for(const [m,d] of Object.entries(o)){const div=document.createElement('div');div.className='op';const a=document.createElement('span');a.className='m';a.textContent=m.toUpperCase();const c=document.createElement('code');c.textContent=p;const t=document.createElement('div');t.textContent=d.summary;div.append(a,c,t);el.append(div)}})</script></html>`;
