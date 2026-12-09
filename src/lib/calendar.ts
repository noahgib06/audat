/**
 * Jours fériés (calculés) et vacances scolaires (US-01).
 * Le calendrier scolaire est lu en direct sur data.education.gouv.fr quand le réseau le permet ;
 * hors connexion, seules les dates embarquées ci-dessous (zone B, 2025-2026) sont vérifiées.
 */

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Dimanche de Pâques (algorithme grégorien anonyme). */
export function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

export function publicHolidays(year: number): Map<string, string> {
  const e = easter(year);
  const plus = (n: number) => {
    const d = new Date(e);
    d.setDate(d.getDate() + n);
    return iso(d);
  };
  return new Map([
    [`${year}-01-01`, "Jour de l'an"],
    [plus(1), "Lundi de Pâques"],
    [`${year}-05-01`, "Fête du Travail"],
    [`${year}-05-08`, "Victoire 1945"],
    [plus(39), "Ascension"],
    [plus(50), "Lundi de Pentecôte"],
    [`${year}-07-14`, "Fête nationale"],
    [`${year}-08-15`, "Assomption"],
    [`${year}-11-01`, "Toussaint"],
    [`${year}-11-11`, "Armistice 1918"],
    [`${year}-12-25`, "Noël"],
  ]);
}

export interface Holiday {
  label: string;
  start: string; // premier jour de vacances (inclus)
  end: string; // jour de reprise (exclu)
}

/** Zone B (dont l'académie de Nice / Var), année 2025-2026 : du samedi après la classe au jour de reprise. */
export const ZONE_B_EMBEDDED: Holiday[] = [
  { label: "Vacances de la Toussaint", start: "2025-10-18", end: "2025-11-03" },
  { label: "Vacances de Noël", start: "2025-12-20", end: "2026-01-05" },
  { label: "Vacances d'hiver", start: "2026-02-14", end: "2026-03-02" },
  { label: "Vacances de printemps", start: "2026-04-11", end: "2026-04-27" },
  { label: "Vacances d'été", start: "2026-07-04", end: "2026-09-01" },
];
export const EMBEDDED_RANGE: [string, string] = ["2025-09-01", "2026-09-01"];

export const ZONES = ["Zone A", "Zone B", "Zone C", "Corse"] as const;

/** Lecture du calendrier officiel (jeu de données public « fr-en-calendrier-scolaire »). */
export async function fetchSchoolHolidays(zone: string, year: number): Promise<Holiday[]> {
  const where = encodeURIComponent(`zones="${zone}" AND (annee_scolaire="${year - 1}-${year}" OR annee_scolaire="${year}-${year + 1}")`);
  const url = `https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records?where=${where}&limit=100`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    const j = await r.json();
    const seen = new Set<string>();
    const out: Holiday[] = [];
    for (const rec of j.results ?? []) {
      if (!rec.start_date || !rec.end_date) continue;
      const h = { label: rec.description as string, start: String(rec.start_date).slice(0, 10), end: String(rec.end_date).slice(0, 10) };
      const k = h.label + h.start;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(h);
      }
    }
    return out;
  } finally {
    clearTimeout(t);
  }
}

export interface DateCheck {
  level: "good" | "warning";
  text: string;
  verified: boolean;
}

/** Vérifie une plage d'enquête : week-end, jour férié, vacances scolaires (biais de représentativité). */
export function checkDates(start: string, end: string, holidays: Holiday[] | null, zone: string): DateCheck[] {
  const out: DateCheck[] = [];
  if (!start) return out;
  const d0 = new Date(`${start}T12:00:00`);
  const d1 = new Date(`${end || start}T12:00:00`);
  for (let d = new Date(d0); d <= d1 && out.length < 20; d.setDate(d.getDate() + 1)) {
    const k = iso(d);
    const ph = publicHolidays(d.getFullYear()).get(k);
    if (ph) out.push({ level: "warning", text: `${k} est un jour férié (${ph}).`, verified: true });
    if (d.getDay() === 0) out.push({ level: "warning", text: `${k} est un dimanche.`, verified: true });
    if (d.getDay() === 6) out.push({ level: "warning", text: `${k} est un samedi (activité de week-end).`, verified: true });
    const list = holidays ?? (zone === "Zone B" ? ZONE_B_EMBEDDED : []);
    const vac = list.find((h) => k >= h.start && k < h.end);
    if (vac) out.push({ level: "warning", text: `${k} tombe pendant les ${vac.label.toLowerCase()} (${zone}).`, verified: true });
  }
  const known = holidays != null || (zone === "Zone B" && start >= EMBEDDED_RANGE[0] && (end || start) < EMBEDDED_RANGE[1]);
  if (!known) out.push({ level: "warning", text: `Calendrier scolaire ${zone} non vérifié pour ces dates (hors connexion) : à contrôler.`, verified: false });
  if (!out.length) out.push({ level: "good", text: "Jour ouvré hors vacances scolaires et jours fériés.", verified: true });
  return out;
}
