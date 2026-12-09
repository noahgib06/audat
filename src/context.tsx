import { createContext, useContext } from "react";
import type { CampaignBundle } from "./types";

export const BundleContext = createContext<CampaignBundle | null>(null);

/** Données de la campagne courante (chargées et tenues à jour par la mise en page de campagne). */
export function useCampaign(): CampaignBundle {
  const b = useContext(BundleContext);
  if (!b) throw new Error("Aucune campagne chargée");
  return b;
}
