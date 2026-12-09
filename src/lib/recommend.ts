import type { Analysis, Ratio } from "./analysis";
import type { TronconIndicator } from "./indicators";
import type { CampaignBundle } from "../types";

/**
 * Aide à la décision (US-57, US-72) : classement des tronçons pénalisés par les voitures-ventouses
 * et recommandations déduites des ratios CERTU, formulées pour les élus et les commerçants.
 */

export const STANDARD_ROTATION = 6; // véhicules par place et par jour sur une offre commerçante bien régulée

export interface VentouseRank {
  ind: TronconIndicator;
  densite: string | null;
  commercial: boolean;
  immobilised: number; // places immobilisées : ventouses + plus de 8 h
  share: number; // part de la capacité
  lostClients: number; // clients supplémentaires par jour à rotation standard
}

export function ventouseRanking(b: CampaignBundle, ind: TronconIndicator[]): VentouseRank[] {
  const global = b.campaign.fiche?.densiteCommerciale ?? null;
  return ind
    .filter((r) => r.capacite > 0 && r.troncon_id)
    .map((r) => {
      const t = b.troncons.find((x) => x.id === r.troncon_id);
      const densite = t?.densite_commerciale ?? global;
      const immobilised = Math.min(r.capacite, r.ventouses + r.tres_longues);
      return {
        ind: r,
        densite,
        commercial: densite === "D" || densite === "E",
        immobilised,
        share: immobilised / r.capacite,
        lostClients: immobilised * (STANDARD_ROTATION - 1),
      };
    })
    .sort((x, y) => Number(y.commercial) - Number(x.commercial) || y.share - x.share || y.immobilised - x.immobilised);
}

export interface Recommendation {
  level: "critical" | "warning" | "good";
  title: string;
  text: string;
}

const pct = (v: number) => `${Math.round(v * 100)} %`;
const INFRACTION_INDICES = new Set(["c", "d", "e", "f", "g", "i", "j", "k", "l", "m", "n", "q"]);

export function recommendations(b: CampaignBundle, a: Analysis, rs: Ratio[], ind: TronconIndicator[]): Recommendation[] {
  const out: Recommendation[] = [];
  const r = (id: string) => rs.find((x) => x.id === id);
  const surveyed = a.stats.filter((s) => s.surveyed);
  if (!surveyed.length) return [{ level: "warning", title: "Aucun passage relevé", text: "Les recommandations apparaîtront après les premiers passages." }];
  const peak = surveyed.reduce((m, s) => (s.pct > m.pct ? s : m), surveyed[0]);
  const rot = r("rotation")?.value ?? null;
  const offSpot = surveyed.reduce((m, s) => m + s.offSpot, 0);
  const parked = surveyed.reduce((m, s) => m + s.occupied, 0);

  if (peak.pct >= 0.95) {
    out.push({
      level: "critical",
      title: `Saturation à ${peak.pass.hour.replace(":00", " h")} (${pct(peak.pct)})`,
      text:
        rot != null && rot < 4
          ? `L'offre est pleine mais tourne peu (rotation ${rot.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}) : le besoin porte sur la rotation, pas sur la création de places. Une zone bleue de 1 h 30 ou un payant rotatif libère l'offre pour les visiteurs.`
          : "L'offre est pleine et tourne déjà : orienter les longues durées vers les parcs en ouvrage ou relais proches, et informer sur les places disponibles.",
    });
  } else if (peak.pct >= 0.85) {
    out.push({ level: "warning", title: `Tension à ${peak.pass.hour.replace(":00", " h")} (${pct(peak.pct)})`, text: "Au-delà de 85 %, la recherche d'une place devient longue : surveiller la pointe et la part de longues durées." });
  } else {
    out.push({ level: "good", title: `Réserve de capacité (pointe ${pct(peak.pct)})`, text: "Pas de création d'offre nécessaire : une partie de l'espace peut être réaffectée (livraisons, vélos, terrasses, végétalisation)." });
  }

  const rank = ventouseRanking(b, ind).filter((x) => x.share > 0.3);
  if (rank.length) {
    const top = rank.slice(0, 3);
    out.push({
      level: top.some((x) => x.commercial) ? "critical" : "warning",
      title: `Voitures-ventouses : ${rank.length} tronçon${rank.length > 1 ? "s" : ""} au-delà de 30 %`,
      text: `${top.map((x) => `${x.ind.troncon} ${x.ind.rue} (${pct(x.share)} des places immobilisées)`).join(", ")}. À rotation standard de ${STANDARD_ROTATION} véhicules par place et par jour, ${top.reduce((m, x) => m + x.lostClients, 0)} clients potentiels de plus par jour.`,
    });
  }

  if (parked && offSpot / parked > 0.1) {
    const worst = [...ind].sort((x, y) => y.hors_case - x.hors_case).slice(0, 3).filter((x) => x.hors_case > 0);
    out.push({
      level: "warning",
      title: `Stationnement hors case élevé (${pct(offSpot / (parked + offSpot))} des véhicules)`,
      text: `Points noirs : ${worst.map((x) => `${x.troncon} ${x.rue} (${x.hors_case})`).join(", ") || "—"}. Contrôle ciblé et traitement physique (potelets, aires de livraison) aux heures relevées.`,
    });
  }

  const res = r("residents");
  if (res?.value != null && res.value > 0.4) {
    out.push({ level: "warning", title: `Forte présence résidentielle (${pct(res.value)})`, text: "Proposer un abonnement résident, des places dans les parcs en ouvrage en soirée ou un parc relais, plutôt que d'augmenter l'offre sur voirie." });
  }
  const vis = r("visiteurs");
  if (vis?.value != null && vis.value >= 0.6 && peak.pct < 0.95) {
    out.push({ level: "good", title: "Offre bien utilisée par les visiteurs", text: `${pct(vis.value)} de courtes durées : la réglementation actuelle sert le commerce ; la maintenir et la faire respecter.` });
  }
  if (b.campaign.protocols.includes("occupation_respect")) {
    const illicit = b.observations.filter((o) => !o.deleted && (o.status === "hors_case" || (!!o.respect && INFRACTION_INDICES.has(o.respect)))).length;
    if (illicit) out.push({ level: "warning", title: "Respect de la réglementation", text: `${illicit} relevés en infraction ou hors case : croiser avec les heures payées et les procès-verbaux pour estimer le taux de non-paiement.` });
  }
  return out;
}
