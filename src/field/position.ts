import { useEffect, useMemo, useRef, useState } from "react";
import { destination, distance, type LatLng } from "../lib/geo";
import type { Campaign, Spot } from "../types";

export interface Fix {
  lat: number;
  lng: number;
  accuracy: number;
  simulated: boolean;
  at: number;
}

/** Au-delà de cette distance à la place en cours, l'enquêteur n'est manifestement pas sur le site. */
export const SIMULATION_RADIUS_M = 150;

/** Point plausible d'un enquêteur devant la place (côté trottoir), ou d'un véhicule hors-case (côté chaussée). */
function nearSpot(s: Spot, kind: "place" | "hors_case", jitter = true): Fix {
  const lane = (s.heading + (s.orientation === "creneau" ? 90 : 180)) % 360;
  const base: LatLng = destination(s.center, kind === "hors_case" ? lane - 180 : lane, kind === "hors_case" ? 3.5 : 4);
  const j = jitter ? destination(base, Math.random() * 360, Math.random() * 1.2) : base;
  return { lat: j[0], lng: j[1], accuracy: 5, simulated: true, at: Date.now() };
}

/**
 * Position de l'enquêteur pendant un passage (US-40, US-75).
 * Campagne réelle : GPS du téléphone uniquement (aucune position inventée ; sans GPS, l'export retombe sur le centre de la place).
 * Scénario de démonstration : si le téléphone est loin de la place en cours (jury en salle), la position est simulée
 * devant la place pour que la carte de restitution reste lisible ; l'interface et l'export le signalent.
 */
export function usePosition(campaign: Campaign | undefined, activeSpot: Spot | undefined, enabled: boolean) {
  const [real, setReal] = useState<Fix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const spotRef = useRef(activeSpot);
  spotRef.current = activeSpot;

  useEffect(() => {
    if (!enabled || !("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setReal({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy), simulated: false, at: Date.now() });
        setError(null);
      },
      (e) => setError(e.code === 1 ? "Localisation refusée" : "Position indisponible"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);

  const away = (s: Spot | undefined) => !s || !real || distance([real.lat, real.lng], s.center) > SIMULATION_RADIUS_M;
  const simulate = !!campaign?.demo && away(activeSpot);
  // position affichée : stable tant que la place en cours ne change pas
  const shown = useMemo(() => (simulate && activeSpot ? nearSpot(activeSpot, "place", false) : null), [simulate, activeSpot]);

  /** Position à associer à une saisie (place ou hors-case). */
  const capture = (kind: "place" | "hors_case" = "place"): Fix | null => {
    const s = spotRef.current;
    if (!campaign?.demo || !away(s)) return real;
    return s ? nearSpot(s, kind) : real;
  };

  return { fix: simulate ? shown : real, real, simulate, error, capture };
}
