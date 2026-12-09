import { useEffect, useRef, useState } from "react";
import { fmtTime } from "../components/ui";
import { spotCapacity } from "../lib/analysis";
import { colorLabel, regulationOf, typeLabel } from "../lib/labels";
import { obsIdentifier, sigLongLabel } from "../lib/matching";
import { toFragment, type FragmentRule } from "../lib/plate";
import type { Campaign, DeliveryObs, ObsStatus, Observation, RespectIndex, Spot } from "../types";
import type { VoiceCommand } from "./voice";
import { draftComplete, draftFromObs, draftHasContent, draftToSig, emptyDraft, VehicleForm, type VehicleDraft } from "./VehicleForm";

export interface PlaceResult {
  status: ObsStatus;
  draft?: VehicleDraft | null;
  same?: Observation | null; // « = » : lien explicite avec l'observation du passage précédent
  second?: boolean; // saisir ensuite un 2e véhicule sur la même place (P04-B)
  straddleNext?: boolean; // le véhicule occupe aussi la place suivante
  respect?: RespectIndex | null;
  delivery?: DeliveryObs | null;
}

export interface SectionItem {
  key: string;
  draft: VehicleDraft;
  same?: Observation | null;
  existingId?: string;
}

export interface Command {
  seq: number;
  cmd: VoiceCommand;
}

/** Libellé court d'une observation pour la suggestion « Toujours présent ? ». */
export function vehicleText(o: Observation): { sig: string; frag: string | null } {
  const sig = sigLongLabel(o.vehicle_sig) || [typeLabel(o.vehicle_sig?.type), colorLabel(o.vehicle_sig?.couleur)].filter(Boolean).join(" ");
  return { sig: sig || (o.illegible ? "Véhicule illisible" : "Véhicule"), frag: o.illegible ? "ILLISIBLE" : (o.plate_fragment ?? null) };
}

const RESPECT_SHORT: Partial<Record<RespectIndex, string>> = {
  b: "En règle",
  c: "Dépassement < 10 min",
  d: "Dépassement > 10 min",
  e: "Non payé / sans disque",
  f: "> 10 min + PV",
  g: "Non payé + PV",
  h: "Livraison en cours",
  i: "Illicite sans PV",
  j: "Illicite avec PV",
  p: "Usage régulier",
  q: "Infraction",
};

function respectChoices(spot: Spot): RespectIndex[] {
  const fam = regulationOf(spot.regulation).family;
  if (spot.regulation === "livraison") return ["h", "i", "j"];
  if (fam === "reserve") return ["p", "q"];
  if (fam === "payant" || spot.regulation === "zone_bleue" || spot.regulation === "zone_matin_apres_midi") return ["b", "c", "d", "e", "f", "g"];
  return [];
}

function respectForFree(spot: Spot): RespectIndex | null {
  const fam = regulationOf(spot.regulation).family;
  if (fam === "payant" || spot.regulation === "zone_bleue") return "a";
  if (fam === "reserve") return "o";
  return null;
}

export function speak(text: string) {
  try {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    u.rate = 1.25;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {
    /* synthèse indisponible */
  }
}

/* ============================== Place ============================== */

export function PlaceCard({
  campaign,
  spot,
  nextSpot,
  slot,
  prev,
  existing,
  existingB,
  xxl,
  command,
  onSave,
  onSkipSecond,
  onEditSecond,
}: {
  campaign: Campaign;
  spot: Spot;
  nextSpot?: Spot;
  slot: "A" | "B";
  prev: Observation | null; // véhicule relevé au passage précédent sur ce créneau
  existing: Observation | null; // observation déjà saisie à ce passage (correction)
  existingB?: Observation | null;
  xxl: boolean;
  command?: Command | null;
  onSave: (r: PlaceResult) => void;
  onSkipSecond?: () => void;
  onEditSecond?: () => void;
}) {
  const mode = campaign.id_mode;
  const rule = (campaign.fragment_rule ?? "first4") as FragmentRule;
  const isVehicleObs = existing && (existing.status === "occupee" || existing.status === "hors_case");
  const [draft, setDraft] = useState<VehicleDraft>(() => (isVehicleObs && !existing!.is_same_vehicle ? draftFromObs(existing!) : emptyDraft()));
  const [more, setMore] = useState(false);
  const [second, setSecond] = useState(false);
  const [straddle, setStraddle] = useState(!!existing?.linked_spot_ids?.length);
  const respectOn = campaign.protocols.includes("occupation_respect");
  const deliveryOn = campaign.protocols.includes("livraison") && spot.regulation === "livraison";
  const [respect, setRespect] = useState<RespectIndex | null>(existing?.respect ?? null);
  const [delivery, setDelivery] = useState<DeliveryObs>(existing?.delivery ?? { manutention: false, vehicule: "fourgonnette", double_file_50m: 0 });
  // une correction ou un module complémentaire impose une validation explicite
  const autoSave = !existing && !respectOn && !deliveryOn;
  const reg = regulationOf(spot.regulation);
  const respectList = respectOn ? respectChoices(spot) : [];

  const extras = () => ({
    second: slot === "A" ? second : false,
    straddleNext: slot === "A" && straddle && !!nextSpot,
    respect: respectOn ? respect : null,
    delivery: deliveryOn ? delivery : null,
  });
  const saveVehicle = (d: VehicleDraft) => onSave({ status: "occupee", draft: d, same: null, ...extras() });
  const saveSame = () => prev && onSave({ status: "occupee", draft: draftFromObs(prev), same: prev, ...extras() });
  const saveFree = () => onSave({ status: "libre", respect: respectOn ? respectForFree(spot) : null, delivery: null });
  const saveSpecial = (status: ObsStatus) => onSave({ status });

  // commandes vocales (US-27)
  const last = useRef(0);
  useEffect(() => {
    if (!command || command.seq === last.current) return;
    last.current = command.seq;
    const c = command.cmd;
    if (c.kind === "libre") saveFree();
    else if (c.kind === "meme") saveSame();
    else if (c.kind === "illisible") setDraft((d) => ({ ...d, illegible: true, fragment: null }));
    else if (c.kind === "plaque" && mode !== "RGPD_VISUAL_ONLY") setDraft((d) => ({ ...d, fragment: toFragment(c.text, rule).fragment, illegible: false }));
    else if (c.kind === "occupee") {
      const n = { ...draft, type: c.type ?? draft.type, couleur: c.couleur ?? draft.couleur, source: "dictee" as const };
      setDraft(n);
      if (mode !== "PARTIAL_PLATE_FRAGMENT" && draftComplete(n, mode)) saveVehicle(n);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command?.seq]);

  const prevText = prev ? vehicleText(prev) : null;
  const sameSelected = existing?.is_same_vehicle;

  return (
    <div className={xxl ? "xxl col" : "col"} style={{ gap: "0.55rem" }}>
      <div className="place-head">
        <span className="place-code">
          {spot.code}
          {slot === "B" ? "-B" : ""}
        </span>
        <span className="badge" title="Réglementation">
          {reg.code} · {reg.label}
        </span>
        {spot.occluded && <span className="badge warning">Masquée sur l'ortho</span>}
      </div>
      {spot.street && <div className="tiny" style={{ marginTop: "-0.4rem" }}>{spot.street}</div>}
      {existing && (
        <div className="notice warn" role="status">
          Déjà relevée à {fmtTime(existing.observed_at)} : <strong>{existing.status === "libre" ? "Libre" : obsIdentifier(existing) || existing.status}</strong>. Une nouvelle saisie
          corrige l'observation en conservant son horodatage.
        </div>
      )}

      {prev && prevText && (
        <div className="suggest">
          <div style={{ marginBottom: "0.45rem" }}>
            Toujours présent ? <strong>[{prevText.sig}]</strong>
            {prevText.frag ? (
              <>
                {" "}
                / <strong>[{prevText.frag}]</strong>
              </>
            ) : null}
          </div>
          <button className={`big btn-same ${sameSelected ? "active" : ""}`} style={{ width: "100%" }} onClick={saveSame}>
            = Même véhicule
          </button>
        </div>
      )}

      {slot === "A" ? (
        <button className="big btn-free" onClick={saveFree}>
          ○ Libre{prev ? " (le véhicule est parti)" : ""}
        </button>
      ) : (
        <button className="big btn-free" onClick={onSkipSecond}>
          Pas de 2ᵉ véhicule
        </button>
      )}

      {respectList.length > 0 && (
        <div>
          <div className="tiny">Titre / disque (relevé occupation–respect)</div>
          <div className="row" style={{ gap: "0.35rem" }}>
            {respectList.map((r) => (
              <button key={r} className={`small ${respect === r ? "active" : ""}`} aria-pressed={respect === r} onClick={() => setRespect(respect === r ? null : r)}>
                <span className="kbd">{r}</span> {RESPECT_SHORT[r]}
              </button>
            ))}
          </div>
        </div>
      )}

      {deliveryOn && (
        <div className="card flat" style={{ padding: "0.5rem 0.6rem" }}>
          <div className="tiny">Zone de livraison</div>
          <div className="row" style={{ gap: "0.35rem" }}>
            <button className={`small ${delivery.manutention ? "active" : ""}`} aria-pressed={delivery.manutention} onClick={() => setDelivery({ ...delivery, manutention: !delivery.manutention })}>
              Manutention constatée : {delivery.manutention ? "Oui" : "Non"}
            </button>
            {(
              [
                ["fourgonnette", "Fourgonnette"],
                ["camion_pl", "Camion / PL"],
                ["vp", "Véhicule particulier"],
                ["deux_roues", "2 roues"],
              ] as const
            ).map(([id, l]) => (
              <button key={id} className={`small ${delivery.vehicule === id ? "active" : ""}`} onClick={() => setDelivery({ ...delivery, vehicule: id })}>
                {l}
              </button>
            ))}
          </div>
          <div className="row" style={{ marginTop: "0.35rem" }}>
            Double file à 50 m :
            <button className="small" onClick={() => setDelivery({ ...delivery, double_file_50m: Math.max(0, (delivery.double_file_50m ?? 0) - 1) })}>
              −
            </button>
            <strong className="num">{delivery.double_file_50m ?? 0}</strong>
            <button className="small" onClick={() => setDelivery({ ...delivery, double_file_50m: (delivery.double_file_50m ?? 0) + 1 })}>
              +
            </button>
          </div>
        </div>
      )}

      <div className="tiny">{prev ? "Nouveau véhicule arrivé :" : "Occupée :"} carrosserie puis couleur{autoSave ? " — enregistrement automatique" : ""}</div>
      <VehicleForm mode={mode} rule={rule} value={draft} onChange={setDraft} onComplete={autoSave ? saveVehicle : undefined} />
      {(draftHasContent(draft) || !autoSave) && (
        <button className="primary big" disabled={!draftHasContent(draft)} onClick={() => saveVehicle(draft)}>
          Enregistrer {spot.code}
          {slot === "B" ? "-B" : ""} : occupée
        </button>
      )}

      {slot === "A" && (
        <div className="drawer">
          <button className="ghost small" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? "▾" : "▸"} États particuliers et gabarits
          </button>
          {more && (
            <div className="col" style={{ gap: "0.4rem", marginTop: "0.4rem" }}>
              <div className="row" style={{ gap: "0.4rem" }}>
                <button onClick={() => saveSpecial("neutralisee")} title="Travaux, benne, terrasse, déménagement : retirée de la capacité">
                  ▨ Neutralisée
                </button>
                <button onClick={() => saveSpecial("exempte")} title="Police, médecin, GIG-GIC : retiré de la capacité">
                  ⚕ Exempté
                </button>
                <button onClick={() => saveSpecial("arret_manoeuvre")} title="Conducteur au volant, dépose-minute, manœuvre : non compté comme stationné">
                  ⟲ Arrêt / manœuvre
                </button>
              </div>
              <label className="check">
                <input type="checkbox" checked={second} onChange={(e) => setSecond(e.target.checked)} />+ Ajouter un 2ᵉ véhicule sur cette place ({spot.code}-B)
              </label>
              {nextSpot && nextSpot.kind === "place" && (
                <label className="check">
                  <input type="checkbox" checked={straddle} onChange={(e) => setStraddle(e.target.checked)} />
                  Occupe aussi la place suivante ({nextSpot.code}) — passe ensuite à la place d'après
                </label>
              )}
              {existingB && (
                <div className="row">
                  <span className="tiny">
                    {spot.code}-B déjà relevé : <strong>{obsIdentifier(existingB) || "véhicule"}</strong>
                  </span>
                  <button className="small" onClick={onEditSecond}>
                    Modifier {spot.code}-B
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================== Section ============================== */

let itemSeq = 0;
const newKey = () => `it${++itemSeq}`;

export function SectionCard({
  campaign,
  spot,
  prev,
  existing,
  xxl,
  command,
  onSave,
}: {
  campaign: Campaign;
  spot: Spot;
  prev: Observation[]; // véhicules du passage précédent
  existing: Observation[]; // observations déjà saisies à ce passage
  xxl: boolean;
  command?: Command | null;
  onSave: (items: SectionItem[]) => void;
}) {
  const mode = campaign.id_mode;
  const rule = (campaign.fragment_rule ?? "first4") as FragmentRule;
  const cap = spotCapacity(spot);
  const [items, setItems] = useState<SectionItem[]>(() =>
    existing
      .filter((o) => o.status === "occupee")
      .sort((a, b) => (a.order_in_section ?? 0) - (b.order_in_section ?? 0))
      .map((o) => ({ key: newKey(), draft: draftFromObs(o), same: o.same_as_obs_id ? (prev.find((p) => p.id === o.same_as_obs_id) ?? null) : null, existingId: o.id })),
  );
  const [adding, setAdding] = useState(!prev.length && !existing.length);
  const [draft, setDraft] = useState<VehicleDraft>(emptyDraft());
  const usedPrev = new Set(items.map((i) => i.same?.id).filter(Boolean));
  const over = items.length > cap;

  const add = (d: VehicleDraft) => {
    setItems((l) => [...l, { key: newKey(), draft: d, same: null }]);
    setDraft(emptyDraft());
  };
  const keep = (o: Observation) => setItems((l) => (l.some((i) => i.same?.id === o.id) ? l : [...l, { key: newKey(), draft: draftFromObs(o), same: o }]));

  const last = useRef(0);
  useEffect(() => {
    if (!command || command.seq === last.current) return;
    last.current = command.seq;
    const c = command.cmd;
    if (c.kind === "meme") {
      const next = prev.find((p) => !usedPrev.has(p.id));
      if (next) keep(next);
    } else if (c.kind === "occupee") {
      const n = { ...draft, type: c.type ?? draft.type, couleur: c.couleur ?? draft.couleur, source: "dictee" as const };
      if (draftComplete(n, mode)) add(n);
      else setDraft(n);
    } else if (c.kind === "plaque" && mode !== "RGPD_VISUAL_ONLY") {
      setAdding(true);
      setDraft((d) => ({ ...d, fragment: toFragment(c.text, rule).fragment, illegible: false }));
    } else if (c.kind === "illisible") {
      setAdding(true);
      setDraft((d) => ({ ...d, illegible: true, fragment: null }));
    } else if (c.kind === "libre" && !items.length) onSave([]);
    else if (c.kind === "suivant") onSave(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command?.seq]);

  return (
    <div className={xxl ? "xxl col" : "col"} style={{ gap: "0.55rem" }}>
      <div className="place-head">
        <span className="place-code">{spot.code}</span>
        <span className="badge">Section sans marquage</span>
        <span className={`badge ${over ? "warning" : ""}`} aria-live="polite">
          {over ? "! " : ""}
          {items.length} / {cap}
          {over ? " (> 100 %)" : ""}
        </span>
      </div>
      <div className="tiny" style={{ marginTop: "-0.4rem" }}>
        {spot.street ?? ""} — capacité de référence : {cap} places estimées ({Math.round(spot.length_m)} m)
      </div>

      {prev.length > 0 && (
        <div className="suggest">
          <div className="tiny" style={{ marginBottom: "0.35rem" }}>
            Au passage précédent : {prev.length} véhicule(s). Toujours là ?
          </div>
          <div className="col" style={{ gap: "0.35rem" }}>
            {prev.map((p) => {
              const t = vehicleText(p);
              const used = usedPrev.has(p.id);
              return (
                <button key={p.id} className={`btn-same ${used ? "active" : ""}`} disabled={used} onClick={() => keep(p)} style={{ justifyContent: "space-between" }}>
                  <span>= {t.sig}</span>
                  <span>{t.frag ?? ""}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {items.length > 0 && (
        <ol style={{ margin: 0, paddingLeft: "1.3rem" }}>
          {items.map((it) => (
            <li key={it.key} style={{ padding: "0.15rem 0" }}>
              <div className="row between" style={{ flexWrap: "nowrap" }}>
                <span>
                  {it.same ? "= " : ""}
                  {draftToSig(it.draft) ? sigLongLabel(draftToSig(it.draft)) : it.draft.illegible ? "Illisible" : "Véhicule"}
                  {it.draft.fragment ? ` · ${it.draft.fragment}` : it.draft.illegible ? " · ILLISIBLE" : ""}
                </span>
                <button className="small ghost" aria-label="Retirer" onClick={() => setItems((l) => l.filter((x) => x.key !== it.key))}>
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {adding ? (
        <div className="card flat" style={{ padding: "0.6rem" }}>
          <div className="tiny" style={{ marginBottom: "0.35rem" }}>
            Véhicule n° {items.length + 1} dans l'ordre du cheminement
          </div>
          <VehicleForm mode={mode} rule={rule} value={draft} onChange={setDraft} onComplete={add} />
          {draftHasContent(draft) && (
            <button className="primary" style={{ marginTop: "0.4rem" }} onClick={() => add(draft)}>
              Ajouter ce véhicule
            </button>
          )}
        </div>
      ) : (
        <button className="big" onClick={() => setAdding(true)}>
          + Véhicule sur la section
        </button>
      )}

      <div className="row" style={{ gap: "0.5rem" }}>
        {!items.length && (
          <button className="big btn-free grow" onClick={() => onSave([])}>
            Section vide (0)
          </button>
        )}
        {items.length > 0 && (
          <button className="big btn-occ grow" onClick={() => onSave(items)}>
            Valider {spot.code} : {items.length} véhicule(s)
          </button>
        )}
      </div>
    </div>
  );
}
