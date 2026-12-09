import { useState } from "react";
import type { Spot } from "../types";
import { prefetchTiles } from "./MapView";
import { boundsOf } from "./spotLayers";

/**
 * Prépare le fond de carte pour le terrain (US-22) : télécharge l'orthophoto et le plan IGN de l'emprise des places
 * (zooms 16 à 19, marge de 25 %) ; le service worker les conserve pour un usage sans réseau.
 */
export function OfflineMapButton({ spots, label = "Fond de carte hors ligne" }: { spots: Spot[]; label?: string }) {
  const [p, setP] = useState<{ layer: string; done: number; total: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async () => {
    const bb = boundsOf(spots);
    if (!bb) return;
    setMsg(null);
    let total = 0;
    try {
      for (const layer of ["ortho", "plan"] as const) total += await prefetchTiles(bb.pad(0.25), [16, 17, 18, 19], layer, (done, t) => setP({ layer, done, total: t }));
      const sw = typeof navigator !== "undefined" && !!navigator.serviceWorker?.controller;
      setMsg(`${total} tuiles prêtes${sw ? " pour le terrain sans réseau" : " (cache du navigateur seulement : utilisez la version construite, npm start, pour le vrai hors ligne)"}`);
    } finally {
      setP(null);
    }
  };
  return (
    <div className="row tiny" style={{ flexWrap: "wrap" }}>
      <button className="small" disabled={!!p || !spots.length || !navigator.onLine} onClick={() => void run()} title="Orthophoto et plan IGN de l'emprise du circuit, zooms 16 à 19">
        {p ? `${p.layer === "ortho" ? "Orthophoto" : "Plan"} ${p.done} / ${p.total}…` : `⇩ ${label}`}
      </button>
      {msg && <span className="muted">{msg}</span>}
    </div>
  );
}
