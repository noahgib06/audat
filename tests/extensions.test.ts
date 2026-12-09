import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { visibleCampaign } from "../src/db/store";
import { sha256Fallback } from "../src/lib/certify";
import { observationsToCsv } from "../src/lib/csv";
import { buildDayDemo, buildJuryDemo } from "../src/lib/demo";
import { joinCheck, rgpdChecks } from "../src/lib/exportPack";
import { spotsGeoJSON } from "../src/lib/geojson";
import { tronconIndicators } from "../src/lib/indicators";
import { analyse } from "../src/lib/analysis";
import { codeAllocator, DEFAULT_NUMBERING, makePlace, mapRegulation, numberSequence, renumber, rotateSpot, spotFromFeature } from "../src/lib/inventory";
import { campaignMetrics, followUpCsv, followUpHtml, INDICATORS, paidPer1000Level, sectorNames, trendOf, WHOLE } from "../src/lib/observatory";
import type { Campaign, CampaignBundle, Spot } from "../src/types";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

const place = (id: string, code: string, lat = 43.12, lng = 5.93): Spot =>
  makePlace({ id, campaign_id: "c", code, center: [lat, lng], heading: 0, orientation: "creneau", regulation: "gratuit" });

describe("US-07/12 numérotation de l'inventaire", () => {
  it("les codes s'allouent à la suite des existants, par préfixe, sans collision", () => {
    const next = codeAllocator(["P01", "P02", "S01"], DEFAULT_NUMBERING);
    expect(next("place")).toBe("P03");
    expect(next("place")).toBe("P04");
    expect(next("section_non_materialisee")).toBe("S02");
  });
  it("numérotation côté pair : départ et pas ajustés", () => {
    expect(numberSequence({ ...DEFAULT_NUMBERING, start: 1, step: 1, parity: "pair" }, 3)).toEqual([2, 4, 6]);
    expect(numberSequence({ ...DEFAULT_NUMBERING, start: 2, step: 2, parity: "impair" }, 3)).toEqual([3, 5, 7]);
  });
  it("la renumérotation saute les codes déjà pris hors sélection", () => {
    const ordered = [place("a", "X1"), place("b", "X2"), place("c", "X3")];
    const { codes, skipped } = renumber(ordered, [place("z", "P02")], DEFAULT_NUMBERING);
    expect([...codes.values()]).toEqual(["P01", "P03", "P04"]);
    expect(skipped).toBe(1);
  });
  it("rotation d'une place autour de son centre", () => {
    const p = place("a", "P01");
    const r = rotateSpot(p, 90);
    expect(r.heading).toBe(90);
    expect(r.center).toEqual(p.center);
    expect(r.geom).not.toEqual(p.geom);
  });
});

describe("US-13 import SIG", () => {
  it("rapproche les libellés de réglementation usuels", () => {
    expect(mapRegulation("Zone Bleue")).toBe("zone_bleue");
    expect(mapRegulation("Payant résident")).toBe("payant_mixte_residentiel");
    expect(mapRegulation("ZL")).toBe("livraison");
    expect(mapRegulation("horodateur")).toBe("payant_rotatif");
    expect(mapRegulation("")).toBe(null);
  });
  it("point → place, ligne → section avec capacité de la table attributaire", () => {
    const base = { id: "c:spot:1", campaign_id: "c", code: "P01", regulation: "gratuit" as const };
    const p = spotFromFeature({ geometry: { type: "Point", coordinates: [5.93, 43.12] }, properties: { regl: "Payant", rue: "Rue Jean Jaurès" } }, { regulation: "regl", street: "rue" }, base);
    expect(p?.kind).toBe("place");
    expect(p?.regulation).toBe("payant_rotatif");
    expect(p?.street).toBe("Rue Jean Jaurès");
    expect(p?.source).toBe("import");
    const s = spotFromFeature(
      { geometry: { type: "LineString", coordinates: [[5.93, 43.12], [5.93037, 43.12]] }, properties: { nb: 7 } }, // ≈ 30 m
      { capacity: "nb" },
      { ...base, code: "S01" },
    );
    expect(s?.kind).toBe("section_non_materialisee");
    expect(s?.capacity_override ?? s?.capacity).toBe(7);
    expect(spotFromFeature({ geometry: null, properties: {} }, {}, base)).toBe(null);
  });
});

describe("US-39/53 contrôles d'export", () => {
  it("SHA-256 de référence (« abc »)", () => {
    expect(sha256Fallback(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("la démo passe les contrôles de minimisation, un champ plaque complète est détecté", () => {
    const b = buildJuryDemo();
    const ok = rgpdChecks(b);
    expect(ok.find((c) => c.id === "schema")?.ok).toBe(true);
    expect(ok.find((c) => c.id === "images")?.ok).toBe(true);
    const bad = clone(b);
    (bad.observations[0] as any).plaque_complete = "AB-123-CD";
    expect(rgpdChecks(bad).find((c) => c.id === "schema")?.ok).toBe(false);
  });
  it("chaque ligne du CSV se joint à la couche des places par son identifiant, hors case compris", () => {
    for (const b of [buildJuryDemo(), buildDayDemo()]) {
      const j = joinCheck(observationsToCsv(b), spotsGeoJSON(b, "EPSG:4326"));
      expect(j.rows).toBeGreaterThan(0);
      expect(j.matched).toBe(j.rows);
      expect(j.offSpotMatched).toBe(j.offSpot);
    }
    const day = buildDayDemo();
    expect(joinCheck(observationsToCsv(day), spotsGeoJSON(day, "EPSG:4326")).offSpot).toBeGreaterThan(0); // rattachés à la place voisine
  });
});

describe("US-70 observatoire et US-60 avant / après", () => {
  const t0 = buildDayDemo(new Date().toISOString(), "t0", { weeksBack: 52 });
  const t1 = buildDayDemo(new Date().toISOString(), "t1");
  const m0 = campaignMetrics(t0);
  const m1 = campaignMetrics(t1);
  it("T0 daté 52 semaines plus tôt, même jour de semaine", () => {
    const d0 = new Date(`${t0.campaign.date_start}T12:00:00`);
    const d1 = new Date(`${t1.campaign.date_start}T12:00:00`);
    expect(Math.round((d1.getTime() - d0.getTime()) / 86400000)).toBe(364);
    expect(d0.getDay()).toBe(d1.getDay());
  });
  it("le passage en payant rotatif augmente l'offre payante et les places payantes pour 1 000 habitants", () => {
    expect(m1.payantes).toBeGreaterThan(m0.payantes);
    expect(m1.capacite).toBe(m0.capacite);
    expect(m1.payantes_1000).toBeCloseTo((m1.payantes / 180000) * 1000, 6);
    expect(paidPer1000Level(m1.payantes_1000)).toBe("faible"); // périmètre de démonstration, pas toute la commune
    expect(paidPer1000Level(13)).toBe("élevé");
  });
  it("taux de respect mesuré et en amélioration après la réforme", () => {
    expect(m0.respect).not.toBe(null);
    expect(m1.respect!).toBeGreaterThan(m0.respect!);
    const d = INDICATORS.find((x) => x.id === "respect")!;
    expect(trendOf(d, [m0, m1]).direction).toBe("better");
  });
  it("densité calculée sur le périmètre relevé, identique en T0 et en T1", () => {
    expect(m0.densite_ha).not.toBe(null);
    expect(m1.densite_ha).toBeCloseTo(m0.densite_ha!, 6);
  });
  it("indicateurs par secteur : appariement par nom, pas d'indicateur communal", () => {
    expect(sectorNames(t1)).toEqual(["Faubourg", "Hypercentre"]);
    const h = campaignMetrics(t1, { sector: "Hypercentre" });
    const f = campaignMetrics(t1, { sector: "Faubourg" });
    expect(h.scope).toBe("Hypercentre");
    expect(h.capacite).toBeGreaterThan(0);
    expect(h.capacite + f.capacite).toBe(m1.capacite);
    expect(h.payantes_1000).toBe(null);
    expect(h.densite_ha).toBe(null);
    // la réforme ne touche que le faubourg (Jean Moulin, Dugommier)
    expect(campaignMetrics(t0, { sector: "Hypercentre" }).payantes).toBe(h.payantes);
    expect(f.payantes).toBeGreaterThan(campaignMetrics(t0, { sector: "Faubourg" }).payantes);
    expect(campaignMetrics(t1, { sector: WHOLE }).scope).toBe(WHOLE);
  });
  it("fiche de suivi standardisée : CSV (une ligne par indicateur) et page A4", () => {
    const csv = followUpCsv([t0.campaign, t1.campaign], [m0, m1]);
    expect(csv.startsWith("\ufeffindicateur;")).toBe(true);
    expect(csv.split("\r\n").filter(Boolean)).toHaveLength(INDICATORS.length + 1);
    const html = followUpHtml("Toulon", WHOLE, [t0.campaign, t1.campaign], [m0, m1], 180000);
    expect(html).toContain("Fiche de suivi du stationnement — Toulon");
    expect(html).toContain("<strong>faible</strong>");
    expect(html).not.toMatch(/undefined|NaN/);
  });
  it("les indicateurs par tronçon couvrent toute la capacité analysée", () => {
    const a = analyse(t1);
    const rows = tronconIndicators(t1, a);
    expect(rows.reduce((s, r) => s + r.capacite, 0)).toBe(a.totalCapacity);
  });
});

describe("US-68 cloisonnement par organisation", () => {
  const c = (tenant_id?: string) => ({ id: `c-${tenant_id ?? "x"}`, tenant_id }) as Campaign;
  it("un compte d'organisation ne voit que ses campagnes", () => {
    const s = { name: "a", role: "charge_etudes" as const, token: "t", tenant_id: "commune-a" };
    expect(visibleCampaign(c("commune-a"), s)).toBe(true);
    expect(visibleCampaign(c("commune-b"), s)).toBe(false);
    expect(visibleCampaign(c(undefined), s)).toBe(false);
  });
  it("l'administrateur de l'agence voit tous les territoires ; le QR code limite à sa campagne", () => {
    expect(visibleCampaign(c("commune-b"), { name: "adm", role: "admin", token: "t", tenant_id: "agence" })).toBe(true);
    const scoped = { name: "e", role: "enqueteur" as const, token: "t", scope: { campaign_id: "c-commune-a", circuit_id: "x" } };
    expect(visibleCampaign(c("commune-a"), scoped)).toBe(true);
    expect(visibleCampaign(c("commune-b"), scoped)).toBe(false);
  });
  it("sans session serveur (mode atelier), tout reste visible", () => {
    expect(visibleCampaign(c("commune-b"), { name: "Poste local", role: "charge_etudes" })).toBe(true);
  });
});

// garde-fou : la démo ne transporte jamais de plaque complète
describe("RGPD démo", () => {
  it("aucun fragment de la démo journée ne ressemble à une plaque complète", () => {
    const b: CampaignBundle = buildDayDemo();
    expect(rgpdChecks(b).every((x) => x.id === "retention" || x.id === "contact" || x.ok)).toBe(true);
  });
});
