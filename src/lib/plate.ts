/**
 * Fragments de plaque (US-36) — minimisation RGPD par construction.
 * Règle configurable par campagne : 4 premiers caractères (« CD-28 », usage CERTU), 3 chiffres centraux (« 287 »)
 * ou bloc lettres + chiffres (« CD-287 », format du sujet). Une plaque complète AA-123-BB n'est jamais enregistrée :
 * elle est tronquée immédiatement en mémoire selon la règle, et la chaîne complète n'est conservée nulle part.
 */
export type FragmentRule = "first4" | "digits3" | "first5";

export const FRAGMENT_RULES: { id: FragmentRule; label: string; example: string }[] = [
  { id: "first4", label: "4 premiers caractères (usage CERTU)", example: "CD-28" },
  { id: "digits3", label: "3 chiffres centraux", example: "287" },
  { id: "first5", label: "Lettres + chiffres, sans le bloc final (format du sujet)", example: "CD-287" },
];

const NUM_WORDS: Record<string, string> = {
  zero: "0", un: "1", une: "1", deux: "2", trois: "3", quatre: "4", cinq: "5", six: "6", sept: "7", huit: "8", neuf: "9",
};

/** Nettoie une saisie (clavier, OCR ou dictée « C D 2 8 7 ») en caractères alphanumériques majuscules. */
export function normalizeRaw(input: string): string {
  const words = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[\s\-_.,;:]+/)
    .filter(Boolean)
    .map((w) => NUM_WORDS[w] ?? w);
  return words.join("").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const SIV = /^([A-Z]{2})(\d{3})([A-Z]{2})$/; // AA123BB
const FNI = /^(\d{1,4})([A-Z]{1,3})(\d{2,3})$/; // 123ABC83

/** Vrai si la chaîne est une immatriculation complète (SIV ou ancien format FNI). */
export function looksLikeFullPlate(input: string): boolean {
  const raw = normalizeRaw(input);
  return SIV.test(raw) || (FNI.test(raw) && raw.length >= 6) || raw.length >= 7;
}

export interface FragmentResult {
  fragment: string | null;
  truncated: boolean; // des caractères ont été supprimés
  fromFullPlate: boolean; // une plaque complète a été lue puis tronquée (jamais stockée)
}

export function toFragment(input: string, rule: FragmentRule = "first4"): FragmentResult {
  if (!input || !input.trim()) return { fragment: null, truncated: false, fromFullPlate: false };
  const raw = normalizeRaw(input);
  if (!raw) return { fragment: null, truncated: false, fromFullPlate: false };
  const full = looksLikeFullPlate(raw);
  let kept: string;
  if (rule === "digits3") {
    const siv = raw.match(SIV);
    const digits = siv ? siv[2] : (raw.match(/\d+/)?.[0] ?? "");
    kept = digits.slice(0, 3);
  } else if (rule === "first5") {
    const siv = raw.match(SIV);
    kept = siv ? siv[1] + siv[2] : raw.slice(0, 5);
  } else {
    kept = raw.slice(0, 4);
  }
  if (!kept) return { fragment: null, truncated: true, fromFullPlate: full };
  return { fragment: formatFragment(kept), truncated: kept.length < raw.length, fromFullPlate: full };
}

/** Mise en forme lisible : « CD287 » → « CD-287 », « CD28 » → « CD-28 ». */
export function formatFragment(raw: string): string {
  const m = raw.match(/^([A-Z]{1,2})(\d{1,3})$/);
  return m ? `${m[1]}-${m[2]}` : raw;
}

/** Clé de comparaison d'un fragment (insensible aux tirets et à la casse). */
export const fragmentKey = (f?: string | null) => (f ? f.replace(/[^A-Z0-9]/gi, "").toUpperCase() : "");

export const ILLEGIBLE = "ILLISIBLE";
export const isIllegibleToken = (s?: string | null) => (s ?? "").toUpperCase() === ILLEGIBLE;
