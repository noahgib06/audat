/** Fonctions métier partagées avec le serveur (API REST US-73), compilées par `vite build --ssr`. */
export { analyse, ratios, respectRatios, DURATION_CLASSES } from "./lib/analysis";
export { observationsToCsv } from "./lib/csv";
export { spotsGeoJSON, observationsGeoJSON, tronconsGeoJSON, circuitsGeoJSON } from "./lib/geojson";
export { matchObservations } from "./lib/matching";
export { buildJuryDemo, buildDayDemo } from "./lib/demo";
export { tronconIndicators, indicatorsCsv } from "./lib/indicators";
