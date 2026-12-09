import type { PassDef, ScheduleConfig } from "../types";

/** Calendrier des passages (US-04). */
export const hm2min = (hm: string) => {
  const [h, m] = hm.split(":").map((x) => parseInt(x, 10));
  return (h || 0) * 60 + (m || 0);
};
export const min2hm = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
export const pad2 = (n: number) => String(n).padStart(2, "0");

export const DEFAULT_SCHEDULE: ScheduleConfig = {
  start: "06:00",
  end: "20:00",
  stepMin: 60,
  night: false,
  lunchBreak: false,
  maxLoopMin: 60,
};

export const CERTU_SCHEDULE: ScheduleConfig = { ...DEFAULT_SCHEDULE, start: "06:30", end: "21:30" };

export const STEP_OPTIONS = [
  { min: 10, label: "10 min (livraison)" },
  { min: 20, label: "20 min" },
  { min: 30, label: "30 min" },
  { min: 60, label: "1 h (standard)" },
  { min: 180, label: "3 h" },
  { min: 240, label: "4 h" },
];

export function generatePasses(s: ScheduleConfig): PassDef[] {
  const out: PassDef[] = [];
  const hours: { hour: string; night?: boolean }[] = [];
  if (s.night) hours.push({ hour: "00:30", night: true });
  const a = hm2min(s.start);
  const b = hm2min(s.end);
  const step = Math.max(5, s.stepMin);
  for (let t = a; t <= b + 1e-6; t += step) {
    if (s.lunchBreak && t >= 12 * 60 && t < 14 * 60) continue;
    hours.push({ hour: min2hm(t) });
  }
  hours.forEach((h, i) => {
    const number = i + 1;
    out.push({
      number,
      hour: h.hour,
      night: h.night,
      label: h.night ? `Passage ${pad2(number)} - nuit 00:30–05:30` : `Passage ${pad2(number)} - ${h.hour}`,
    });
  });
  return out;
}

/** Passages diurnes servant au calcul des durées (le passage de nuit ne sert qu'à repérer les résidents). */
export const dayPasses = (passes: PassDef[]) => passes.filter((p) => !p.night);

/** Pas effectif (min) entre deux passages consécutifs. */
export function stepOf(passes: PassDef[]): number {
  const d = dayPasses(passes);
  if (d.length < 2) return 60;
  const diffs: number[] = [];
  for (let i = 1; i < d.length; i++) diffs.push(hm2min(d[i].hour) - hm2min(d[i - 1].hour));
  diffs.sort((x, y) => x - y);
  return diffs[0] > 0 ? diffs[0] : 60;
}

/** Sélection automatique du passage de l'heure courante (US-23). */
export function currentPassNumber(passes: PassDef[], now: Date = new Date()): number | null {
  const m = now.getHours() * 60 + now.getMinutes();
  const d = dayPasses(passes);
  if (!d.length) return null;
  let cur: PassDef | null = null;
  for (const p of d) if (hm2min(p.hour) <= m) cur = p;
  return (cur ?? d[0]).number;
}

/** Contrôles de cohérence du calendrier. */
export function scheduleWarnings(s: ScheduleConfig): string[] {
  const w: string[] = [];
  if (hm2min(s.end) <= hm2min(s.start)) w.push("L'heure de fin doit être postérieure à l'heure de début.");
  if (s.maxLoopMin > s.stepMin) w.push(`La boucle (${s.maxLoopMin} min) dépasse le pas entre passages (${s.stepMin} min) : un passage ne serait pas terminé avant le suivant.`);
  if (s.stepMin === 10 && hm2min(s.end) - hm2min(s.start) > 6 * 60) w.push("Pas de 10 min : réservé aux zones de livraison sur des plages courtes.");
  return w;
}

export const fmtDuration = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h} h ${pad2(m)} min`;
  if (m) return `${m} min ${pad2(r)} s`;
  return `${r} s`;
};
