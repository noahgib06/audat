import { describe, expect, it } from "vitest";
import { analyse, ratios } from "../src/lib/analysis";
import { gridFromCsv, observationsToCsv, readObservationCsv } from "../src/lib/csv";
import { buildDayDemo, buildJuryDemo } from "../src/lib/demo";
import { lineLength, polygonAreaHa, rowSlots, sectionCapacity } from "../src/lib/geo";
import { nextRound, nextRoundName } from "../src/lib/labels";
import { matchObservations, sigScore } from "../src/lib/matching";
import { looksLikeFullPlate, toFragment } from "../src/lib/plate";
import { DEFAULT_SCHEDULE, generatePasses } from "../src/lib/schedule";
import type { CampaignBundle, Observation } from "../src/types";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe("US-04 calendrier", () => {
  it("06:00–20:00 au pas horaire = 15 passages", () => {
    const p = generatePasses(DEFAULT_SCHEDULE);
    expect(p).toHaveLength(15);
    expect(p[0].label).toBe("Passage 01 - 06:00");
    expect(p[14].hour).toBe("20:00");
  });
  it("pause méridienne et passage de nuit", () => {
    const p = generatePasses({ ...DEFAULT_SCHEDULE, lunchBreak: true, night: true });
    expect(p[0].night).toBe(true);
    expect(p.map((x) => x.hour)).not.toContain("12:00");
    expect(p.map((x) => x.hour)).not.toContain("13:00");
    expect(p.map((x) => x.hour)).toContain("14:00");
  });
});

describe("US-36 fragments de plaque", () => {
  it("dictée « C D 2 8 7 » → CD-287", () => {
    expect(toFragment("C D 2 8 7", "first5").fragment).toBe("CD-287");
    expect(toFragment("cé dé deux huit sept", "first5").fragment).not.toBe(null);
  });
  it("une plaque complète n'est jamais conservée", () => {
    expect(looksLikeFullPlate("AB-123-CD")).toBe(true);
    const r = toFragment("AB-123-CD", "first4");
    expect(r.fragment).toBe("AB-12");
    expect(r.fromFullPlate).toBe(true);
    expect(toFragment("AB-123-CD", "digits3").fragment).toBe("123");
    expect(toFragment("AB-123-CD", "first5").fragment).toBe("AB-123");
  });
});

describe("US-10/11 géométrie", () => {
  it("rangée en créneau au pas de 5,00 m", () => {
    const s = rowSlots([43.124, 5.927], [43.124, 5.92755], "creneau", {});
    expect(s.length).toBeGreaterThanOrEqual(9);
  });
  it("section : capacité = floor(longueur / 5 m)", () => {
    expect(sectionCapacity(20)).toBe(4);
    expect(sectionCapacity(24.9)).toBe(4);
    expect(lineLength({ type: "LineString", coordinates: [[5.927, 43.124], [5.928, 43.124]] })).toBeGreaterThan(80);
  });
});

describe("US-47 rapprochement", () => {
  it("empreinte : 0,45·catégorie + 0,35·couleur + 0,20·modèle", () => {
    expect(sigScore({ type: "citadine", couleur: "gris_argent" }, { type: "citadine", couleur: "gris_argent" })).toBe(0.8);
    expect(sigScore({ type: "citadine", couleur: "gris_argent", modele: "Clio" }, { type: "citadine", couleur: "gris_argent", modele: "Clio" })).toBe(1);
    expect(sigScore({ type: "citadine", couleur: "gris_argent" }, { type: "citadine", couleur: "noir" })).toBe(0.45);
    // deux modèles connus et différents : renvoi en console d'ambiguïtés (< 0,80)
    expect(sigScore({ type: "citadine", couleur: "noir", modele: "Clio" }, { type: "citadine", couleur: "noir", modele: "Polo" })).toBe(0.79);
  });

  it("démo jury : 15/20 aux deux passages, 0 rotation sur A, 6 renouvellements sur B", () => {
    const b = buildJuryDemo();
    const all = analyse(b);
    expect(all.totalCapacity).toBe(20);
    expect(all.stats[0].occupied).toBe(15);
    expect(all.stats[1].occupied).toBe(15);
    const A = analyse(b, { circuitIds: [b.circuits[0].id] });
    const B = analyse(b, { circuitIds: [b.circuits[1].id] });
    expect(A.stats[1].arrivals).toBe(0);
    expect(A.stats[1].departures).toBe(0);
    expect(B.stats[1].arrivals).toBe(6);
    expect(B.stats[1].departures).toBe(6);
    // grille : P01 AB-123 aux deux premiers passages
    const p01 = all.rows.find((r) => r.spot.code === "P01")!;
    expect(p01.cells[0].text).toBe("AB-123");
    expect(p01.cells[1].text).toBe("AB-123");
    const p11 = all.rows.find((r) => r.spot.code === "P11")!;
    expect(p11.cells[1].changed).toBe(true);
  });

  it("mode empreinte visuelle seule : même résultat sans fragments ni « = »", () => {
    const b = buildJuryDemo();
    const v = clone(b);
    for (const o of v.observations) {
      o.plate_fragment = null;
      o.is_same_vehicle = false;
      o.same_as_obs_id = null;
    }
    const A = analyse(v, { circuitIds: [v.circuits[0].id] });
    const B = analyse(v, { circuitIds: [v.circuits[1].id] });
    expect(A.stats[1].arrivals).toBe(0);
    expect(B.stats[1].arrivals).toBe(6);
  });

  it("règle 4 : un ILLISIBLE encadré par le même véhicule est continu", () => {
    const b = buildJuryDemo();
    const passes = [...b.campaign.passes];
    const spot = b.spots.find((s) => s.code === "P05")!;
    const mk = (n: number, patch: Partial<Observation>): Observation => ({
      id: `t:${n}`,
      campaign_id: b.campaign.id,
      updated_at: "2026-01-01T00:00:00Z",
      circuit_id: b.circuits[0].id,
      pass_number: n,
      pass_hour: passes[n - 1].hour,
      observed_at: "2026-01-01T07:00:00Z",
      spot_id: spot.id,
      status: "occupee",
      ...patch,
    });
    const obs = [
      mk(1, { plate_fragment: "JK-034", vehicle_sig: { type: "citadine", couleur: "rouge" } }),
      mk(2, { illegible: true }),
      mk(3, { plate_fragment: "JK-034", vehicle_sig: { type: "citadine", couleur: "rouge" } }),
    ];
    const m = matchObservations(b.campaign, b.spots, obs);
    expect(m.sessions).toHaveLength(1);
    expect(m.sessions[0].passes).toEqual([1, 2, 3]);
    const isolated = matchObservations(b.campaign, b.spots, [obs[0], obs[1], mk(3, { plate_fragment: "ZZ-999" })]);
    const ill = isolated.sessions.find((s) => s.illegibleOnly)!;
    expect(ill.excludeFromDurations).toBe(true);
  });
});

describe("US-53 export CSV et reconstruction de la grille (US-75)", () => {
  it("en-tête normalisé, ligne exemple du sujet et BOM", () => {
    const b = buildJuryDemo();
    const csv = observationsToCsv(b);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("circuit;heure_passage;id_place_ou_section;etat;identifiant_vehicule;hors_case;type_infraction;latitude;longitude");
    expect(lines.some((l) => l.startsWith("A;07:04;P03;occupée;CD-287;0;;43.12"))).toBe(true);
  });
  it("la grille reconstruite depuis le CSV donne la même occupation", () => {
    const b = buildJuryDemo();
    const { records, errors } = readObservationCsv(observationsToCsv(b));
    expect(errors).toEqual([]);
    const g = gridFromCsv(records, b.campaign.passes, b.spots);
    expect(g.occupied.slice(0, 2)).toEqual([15, 15]);
    expect(g.capacity.slice(0, 2)).toEqual([20, 20]);
    const p01 = g.rows.find((r) => r.id === "P01")!;
    expect(p01.cells.map((c) => c.text).slice(0, 2)).toEqual(["AB-123", "AB-123"]);
  });
});

describe("US-52/54 durées et flux sur la journée simulée", () => {
  const b: CampaignBundle = buildDayDemo();
  const a = analyse(b);
  it("les classes de durée somment à l'occupation de chaque passage", () => {
    for (const s of a.stats) {
      const sum = Object.values(s.byClass).reduce((x, y) => x + y, 0);
      expect(sum).toBe(s.occupied);
    }
  });
  it("Occ(t) = Occ(t−1) + Entrées(t) − Sorties(t)", () => {
    for (let i = 1; i < a.stats.length; i++) {
      expect(a.stats[i].occupied).toBe(a.stats[i - 1].occupied + a.stats[i].arrivals - a.stats[i].departures);
    }
  });
  it("ratios CERTU calculés", () => {
    const r = ratios(a, { densite: "E", areaHa: b.campaign.area_ha });
    expect(r.find((x) => x.id === "rotation")!.value).toBeGreaterThan(0);
    expect(r.find((x) => x.id === "occupation")!.value).toBeGreaterThan(0.3);
    expect(polygonAreaHa(b.campaign.perimeter!)).toBeGreaterThan(1);
  });
});

describe("duplication avant / après (US-06)", () => {
  it("numérote le relevé suivant à partir du suffixe « — Tn »", () => {
    expect(nextRoundName("Centre-ville")).toBe("Centre-ville — T1");
    expect(nextRoundName("Centre-ville — T0")).toBe("Centre-ville — T1");
    expect(nextRoundName("Centre-ville — T1")).toBe("Centre-ville — T2");
    expect(nextRoundName("Centre-ville - T9 ")).toBe("Centre-ville — T10");
  });
  it("ne prend pas un nom composé pour un suffixe", () => {
    expect(nextRound("Saint-Tropez")).toBe(1);
    expect(nextRound("Port-T2")).toBe(1);
  });
});
