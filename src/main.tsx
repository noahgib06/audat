import "leaflet/dist/leaflet.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import App from "./App";
import { initSession } from "./db/store";
import { startSync } from "./db/sync";

initSession().then(() => {
  createRoot(document.getElementById("root")!).render(<App />);
  startSync();
});

// Service worker : application utilisable hors connexion après le premier chargement (US-22)
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => undefined));
}
