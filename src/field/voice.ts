import { useEffect, useRef, useState } from "react";
import type { VehicleColor, VehicleType } from "../types";

/**
 * Mode vocal (US-27) : reconnaissance vocale du navigateur (fr-FR), aucune donnée audio conservée par l'application.
 * Commandes : « libre », « même » / « pareil » / « toujours là », « occupée », « citadine grise », « illisible »,
 * « suivant », « précédent », « hors case », « plaque C D 2 8 7 ».
 */
export type VoiceCommand =
  | { kind: "libre" }
  | { kind: "meme" }
  | { kind: "occupee"; type?: VehicleType; couleur?: VehicleColor }
  | { kind: "illisible" }
  | { kind: "suivant" }
  | { kind: "precedent" }
  | { kind: "hors_case" }
  | { kind: "plaque"; text: string }
  | { kind: "inconnu"; text: string };

const TYPES: [RegExp, VehicleType][] = [
  [/citadine|petite/, "citadine"],
  [/berline|break/, "berline_break"],
  [/suv|4 ?x ?4|quatre quatre|tout terrain/, "suv_4x4"],
  [/utilitaire|fourgon|camionnette|camion/, "utilitaire_fourgon"],
  [/monospace|ludospace/, "monospace_ludospace"],
  [/moto|scooter|deux roues|2 roues|velo|vélo/, "deux_roues_autre"],
];
const COLORS: [RegExp, VehicleColor][] = [
  [/blanc|blanche/, "blanc"],
  [/noir|noire/, "noir"],
  [/gris|grise|argent/, "gris_argent"],
  [/bleu|bleue/, "bleu"],
  [/rouge/, "rouge"],
  [/vert|verte/, "vert"],
  [/jaune|orange/, "jaune_orange"],
  [/marron|beige|brun/, "marron_beige"],
];

export function parseCommand(raw: string): VoiceCommand {
  const t = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
  const p = t.match(/^(?:plaque|immat\w*|fragment)\s+(.+)$/);
  if (p) return { kind: "plaque", text: p[1] };
  if (/\b(hors case|hors-case|horse case|en infraction)\b/.test(t)) return { kind: "hors_case" };
  if (/\b(illisible|lisible pas)\b/.test(t)) return { kind: "illisible" };
  if (/\b(meme|pareil|egal|toujours la|identique|idem)\b/.test(t)) return { kind: "meme" };
  if (/\b(libre|vide|personne)\b/.test(t)) return { kind: "libre" };
  if (/\b(suivant|suivante|apres)\b/.test(t)) return { kind: "suivant" };
  if (/\b(precedent|precedente|retour|avant)\b/.test(t)) return { kind: "precedent" };
  const type = TYPES.find(([re]) => re.test(t))?.[1];
  const couleur = COLORS.find(([re]) => re.test(t))?.[1];
  if (type || couleur || /\boccupee?\b/.test(t)) return { kind: "occupee", type, couleur };
  return { kind: "inconnu", text: raw };
}

export function speechSupported() {
  return typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
}

export function useVoice(enabled: boolean, onCommand: (c: VoiceCommand, raw: string) => void) {
  const [heard, setHeard] = useState("");
  const [listening, setListening] = useState(false);
  const cb = useRef(onCommand);
  cb.current = onCommand;

  useEffect(() => {
    if (!enabled || !speechSupported()) return;
    const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    const rec = new Ctor();
    rec.lang = "fr-FR";
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let stopped = false;
    rec.onresult = (ev: any) => {
      const r = ev.results[ev.results.length - 1];
      const text = r[0].transcript as string;
      setHeard(text);
      cb.current(parseCommand(text), text);
    };
    rec.onstart = () => setListening(true);
    rec.onend = () => {
      setListening(false);
      if (!stopped) setTimeout(() => !stopped && rec.start(), 250);
    };
    rec.onerror = () => undefined;
    try {
      rec.start();
    } catch {
      /* déjà démarré */
    }
    return () => {
      stopped = true;
      rec.abort();
    };
  }, [enabled]);

  return { heard, listening, supported: speechSupported() };
}

/** Dictée ponctuelle (fragment de plaque) : renvoie la transcription. */
export function dictateOnce(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!speechSupported()) return reject(new Error("Dictée non disponible sur ce navigateur"));
    const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    const rec = new Ctor();
    rec.lang = "fr-FR";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev: any) => resolve(ev.results[0][0].transcript);
    rec.onerror = (e: any) => reject(new Error(e.error === "not-allowed" ? "Micro refusé" : "Dictée interrompue"));
    rec.onend = () => resolve("");
    rec.start();
  });
}
