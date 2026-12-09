import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MapView } from "../components/MapView";
import { OfflineMapButton } from "../components/OfflineMap";
import { fmtTime, Sheet, SyncBadge, useNow, useToast } from "../components/ui";
import { db } from "../db/local";
import { canWrite, deviceId, getSession, LockedError, nowIso, put, uid, useBundle } from "../db/store";
import { sendWs } from "../db/sync";
import { INFRACTIONS, ID_MODES } from "../lib/labels";
import { latestObservations, obsIdentifier } from "../lib/matching";
import { toFragment, type FragmentRule } from "../lib/plate";
import { currentPassNumber, fmtDuration, pad2 } from "../lib/schedule";
import type { CampaignBundle, Circuit, Observation, PassRun, Spot, TableName } from "../types";
import { PlaceCard, SectionCard, speak, type Command, type PlaceResult, type SectionItem } from "./EntryCard";
import { OffSpotSheet, type OffSpotResult } from "./OffSpotSheet";
import { usePosition, type Fix } from "./position";
import { RgpdNotice } from "./RgpdNotice";
import { draftToSig } from "./VehicleForm";
import { speechSupported, useVoice, type VoiceCommand } from "./voice";

/**
 * Application terrain mobile (EPIC 4 à 6) — hors ligne d'abord : chaque saisie est écrite dans IndexedDB
 * puis poussée au serveur par la file de synchronisation.
 */
export default function FieldApp() {
  const { cid, circuitId } = useParams();
  const bundle = useBundle(cid);
  if (bundle === undefined) return <div className="page">Chargement du circuit…</div>;
  if (!bundle)
    return (
      <div className="page">
        <h1>Circuit indisponible sur cet appareil</h1>
        <p>Scannez le QR code du circuit fourni par le chargé d'études pour le télécharger.</p>
        <Link to="/">Accueil</Link>
      </div>
    );
  const circuit = bundle.circuits.find((c) => c.id === circuitId && !c.deleted);
  if (!circuit)
    return (
      <div className="page">
        <h1>Circuit introuvable</h1>
        <Link to={`/c/${bundle.campaign.id}/circuits`}>Voir les circuits de la campagne</Link>
      </div>
    );
  return <Field bundle={bundle} circuit={circuit} />;
}

interface Change {
  table: TableName;
  before: Observation | undefined;
  after: Observation;
}
interface HistoryEntry {
  id: string;
  at: string;
  label: string;
  detail: string;
  index: number;
  slot: "A" | "B";
  pass: number;
  changes: Change[];
}

const hourLabel = (hm: string) => {
  const [h, m] = hm.split(":");
  return m === "00" ? `${h} h` : `${h} h ${m}`;
};
const round7 = (v: number) => Math.round(v * 1e7) / 1e7;
const RUN_LABEL: Record<PassRun["status"], string> = { a_faire: "À faire", en_cours: "En cours", termine: "Terminé" };

function haptic(ms = 30) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* vibration indisponible */
  }
}

function Field({ bundle, circuit }: { bundle: CampaignBundle; circuit: Circuit }) {
  const { campaign } = bundle;
  const session = getSession();
  const surveyor = session.role === "enqueteur" ? session.name : circuit.surveyor || session.name;
  const readOnly = !canWrite("observations");
  const rule = (campaign.fragment_rule ?? "first4") as FragmentRule;
  const passes = campaign.passes;

  const spots = useMemo(() => {
    const byId = new Map(bundle.spots.map((s) => [s.id, s] as const));
    return circuit.spot_ids.map((id) => byId.get(id)).filter((s): s is Spot => !!s && !s.deleted);
  }, [bundle.spots, circuit.spot_ids]);
  const runs = useMemo(() => new Map(bundle.passruns.filter((r) => r.circuit_id === circuit.id && !r.deleted).map((r) => [r.pass_number, r] as const)), [bundle.passruns, circuit.id]);

  /** Observations sur place / section, dédoublonnées, indexées par « place|passage ». */
  const obsIdx = useMemo(() => {
    const m = new Map<string, Observation[]>();
    for (const o of latestObservations(bundle.observations, bundle.spots)) {
      if (o.status === "hors_case" || o.is_off_spot || !o.spot_id) continue;
      const k = `${o.spot_id}|${o.pass_number}`;
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(o);
    }
    return m;
  }, [bundle.observations, bundle.spots]);

  const coveredFor = (n: number) => {
    const s = new Set<string>();
    for (const sp of spots) {
      const list = obsIdx.get(`${sp.id}|${n}`);
      if (!list?.length) continue;
      s.add(sp.id);
      for (const o of list) o.linked_spot_ids?.forEach((l) => s.add(l));
    }
    return s;
  };

  const [passNo, setPassNo] = useState<number>(() => {
    const running = [...runs.values()].find((r) => r.status === "en_cours");
    if (running) return running.pass_number;
    if (campaign.demo) {
      const p = passes.find((x) => runs.get(x.number)?.status !== "termine");
      if (p) return p.number;
    }
    return currentPassNumber(passes) ?? passes[0]?.number ?? 1;
  });
  const [running, setRunning] = useState(false);
  const [index, setIndex] = useState(0);
  const [slot, setSlot] = useState<"A" | "B">("A");
  const [xxl, setXxl] = useState(() => localStorage.getItem("field_xxl") === "1" || circuit.mode === "velo");
  const [voiceOn, setVoiceOn] = useState(false);
  const [offOpen, setOffOpen] = useState<{ fix: Fix | null } | null>(null);
  const [rgpd, setRgpd] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [cmd, setCmd] = useState<Command | null>(null);
  const [voiceMsg, setVoiceMsg] = useState("");
  const toast = useToast(5000);
  const guard = useRef(0);
  const switchMs = useRef<number[]>([]);
  const now = useNow(1000);

  const pass = passes.find((p) => p.number === passNo) ?? passes[0];
  const pIdx = passes.findIndex((p) => p.number === pass.number);
  const prevPass = pIdx > 0 ? passes[pIdx - 1] : null;
  const run = runs.get(pass.number);
  const covered = useMemo(() => coveredFor(pass.number), [obsIdx, spots, pass.number]); // eslint-disable-line react-hooks/exhaustive-deps
  const spot = spots[index];
  const nextSpot = spots[index + 1];
  const pos = usePosition(campaign, spot, running);

  /* ---------- jalons horaires (US-19) : attente si l'enquêteur arrive en avance ---------- */
  const checkpoint = running && spot ? (circuit.checkpoints ?? []).find((k) => k.spot_id === spot.id) : undefined;
  const resumeAt = useMemo(() => {
    if (!checkpoint) return null;
    const [h, m] = pass.hour.split(":").map(Number);
    const d = new Date();
    d.setHours(h, m + checkpoint.offset_min, 0, 0);
    return d.getTime();
  }, [checkpoint, pass.hour]);
  const waitMs = resumeAt != null ? resumeAt - now : null;
  const cpNotified = useRef(new Set<string>());
  useEffect(() => {
    if (!checkpoint || resumeAt == null || waitMs == null) return;
    const k = `${pass.number}:${checkpoint.spot_id}`;
    const at = new Date(resumeAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    if (waitMs > 0 && !cpNotified.current.has(`${k}:arrivee`)) {
      cpNotified.current.add(`${k}:arrivee`);
      haptic(80);
      toast.show(`⏱ Point d'attente : reprise à ${at}`);
    } else if (waitMs <= 0 && cpNotified.current.has(`${k}:arrivee`) && !cpNotified.current.has(`${k}:reprise`)) {
      cpNotified.current.add(`${k}:reprise`);
      try {
        navigator.vibrate?.([200, 120, 200]);
      } catch {
        /* vibration indisponible */
      }
      toast.show("Heure de reprise atteinte : continuez le circuit");
    }
  }, [checkpoint, resumeAt, waitMs != null && waitMs > 0, pass.number]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => localStorage.setItem("field_xxl", xxl ? "1" : "0"), [xxl]);

  const offspots = useMemo(
    () => bundle.observations.filter((o) => !o.deleted && o.circuit_id === circuit.id && o.pass_number === pass.number && (o.status === "hors_case" || o.is_off_spot)),
    [bundle.observations, circuit.id, pass.number],
  );

  /* ---------- présence temps réel (supervision US-65) ---------- */
  const fixRef = useRef(pos.fix);
  fixRef.current = pos.fix;
  useEffect(() => {
    if (!running) return;
    const send = () => {
      const f = fixRef.current;
      sendWs({
        type: "presence",
        device_id: deviceId(),
        campaign_id: campaign.id,
        circuit_id: circuit.id,
        circuit_code: circuit.code,
        pass_number: pass.number,
        pass_hour: pass.hour,
        index,
        total: spots.length,
        done: covered.size,
        spot_code: spots[index]?.code ?? "fin",
        name: surveyor,
        lat: f?.lat ?? null,
        lng: f?.lng ?? null,
        simulated: !!f?.simulated,
      });
    };
    send();
    const t = setInterval(send, 10000);
    return () => clearInterval(t);
  }, [running, index, pass.number, covered.size]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- écritures ---------- */
  const fail = (e: unknown) => toast.show(e instanceof LockedError ? e.message : `Échec de l'enregistrement : ${(e as Error).message}`);

  const updateRun = async (n: number, idx: number, patch: Partial<PassRun> = {}) => {
    const r = await db.passruns.get(`${circuit.id}:${n}`);
    if (!r || (r.status === "termine" && !patch.status)) return;
    await put("passruns", { ...r, current_index: idx, ...patch }, { audit: !!patch.status });
  };

  const commit = async (changes: Omit<Change, "before">[], h: Omit<HistoryEntry, "changes" | "id" | "at">) => {
    const full: Change[] = [];
    for (const c of changes) full.push({ ...c, before: await db.observations.get(c.after.id) });
    for (const c of full) await put("observations", c.after);
    const entry: HistoryEntry = { ...h, id: uid(), at: nowIso(), changes: full };
    setHistory((l) => [entry, ...l].slice(0, 5));
    return entry;
  };

  const undo = async (h: HistoryEntry) => {
    try {
      for (const c of h.changes) {
        if (c.before && !c.before.deleted) await put("observations", { ...c.before });
        else await put("observations", { ...c.after, deleted: true });
      }
      setHistory((l) => l.filter((x) => x.id !== h.id));
      if (h.pass === pass.number) {
        setIndex(h.index);
        setSlot(h.slot);
        await updateRun(h.pass, h.index);
      }
      toast.show(`${h.label} : saisie annulée`);
    } catch (e) {
      fail(e);
    }
  };

  /** Avance immédiate (affichage de la place suivante < 150 ms), écriture ensuite. */
  const advance = (to: number, toSlot: "A" | "B" = "A") => {
    const t0 = performance.now();
    setSlot(toSlot);
    setIndex(Math.min(to, spots.length));
    guard.current = performance.now() + 350; // évite qu'un double tap valide aussi la place suivante
    requestAnimationFrame(() => switchMs.current.push(performance.now() - t0));
    haptic();
  };

  const guardFragment = (f: string | null | undefined) => (campaign.id_mode === "RGPD_VISUAL_ONLY" || !f ? null : toFragment(f, rule).fragment);

  const baseObs = (s: Spot, at: string, fix: Fix | null): Observation => ({
    id: "",
    campaign_id: campaign.id,
    updated_at: at,
    circuit_id: circuit.id,
    pass_number: pass.number,
    pass_hour: pass.hour,
    observed_at: at,
    synced_at: null,
    spot_id: s.id,
    section_id: null,
    slot: null,
    linked_spot_ids: [],
    order_in_section: null,
    status: "libre",
    vehicle_sig: null,
    plate_fragment: null,
    illegible: false,
    is_same_vehicle: false,
    same_as_obs_id: null,
    is_off_spot: false,
    infraction: null,
    opposite_side: false,
    respect: null,
    delivery: null,
    lat: fix ? round7(fix.lat) : null,
    lng: fix ? round7(fix.lng) : null,
    accuracy: fix?.accuracy ?? null,
    was_corrected: false,
    corrected_at: null,
    surveyor,
    device_id: deviceId(),
    input: "telephone",
  });

  /** Conserve horodatage et position d'origine lors d'une correction (US-28). */
  const asCorrection = (o: Observation, ex: Observation | undefined, at: string): Observation =>
    ex ? { ...o, id: ex.id, observed_at: ex.observed_at, lat: ex.lat ?? o.lat, lng: ex.lng ?? o.lng, accuracy: ex.accuracy ?? o.accuracy, was_corrected: true, corrected_at: at } : o;

  const spokenOf = (o: Observation) => (o.status === "libre" ? "libre" : o.is_same_vehicle ? "même véhicule" : obsIdentifier(o).replace(/-/g, " ") || "occupée");

  const savePlace = async (s: Spot, r: PlaceResult) => {
    if (readOnly || performance.now() < guard.current) return;
    const curSlot = slot;
    const cur = (obsIdx.get(`${s.id}|${pass.number}`) ?? []).filter((o) => o.circuit_id === circuit.id);
    const ex = cur.find((o) => (o.slot ?? "A") === curSlot);
    const exB = cur.find((o) => o.slot === "B");
    const at = nowIso();
    const fix = pos.capture("place");
    const straddle = r.straddleNext && curSlot === "A" ? spots[index + 1] : undefined;
    const d = r.draft;
    const vehicle = r.status === "occupee";
    let o: Observation = {
      ...baseObs(s, at, fix),
      id: `${campaign.id}:obs:${circuit.code}:${pass.number}:${s.code}:${curSlot}`,
      slot: curSlot === "B" ? "B" : null,
      linked_spot_ids: straddle ? [straddle.id] : [],
      status: r.status,
      vehicle_sig: vehicle && d ? draftToSig({ ...d, source: r.same ? "report" : d.source }) : null,
      plate_fragment: vehicle && d && !d.illegible ? guardFragment(d.fragment) : null,
      illegible: vehicle && !!d?.illegible,
      is_same_vehicle: !!r.same,
      same_as_obs_id: r.same?.id ?? null,
      respect: r.respect ?? null,
      delivery: r.delivery ?? null,
    };
    o = asCorrection(o, ex, at);
    const changes: Omit<Change, "before">[] = [{ table: "observations", after: o }];
    // une place libre ou neutralisée ne garde pas de 2e véhicule
    if (curSlot === "A" && !vehicle && exB) changes.push({ table: "observations", after: { ...exB, deleted: true } });
    const label = `${s.code}${curSlot === "B" ? "-B" : ""}`;
    const nextIdx = r.second ? index : index + (straddle ? 2 : 1);
    advance(nextIdx, r.second ? "B" : "A");
    if (voiceOn) speak(`${label}, ${spokenOf(o)}`);
    try {
      const h = await commit(changes, { label, detail: o.status === "libre" ? "Libre" : spokenOf(o), index, slot: curSlot, pass: pass.number });
      await updateRun(pass.number, Math.min(nextIdx, spots.length));
      toast.show(`${label} ${ex ? "corrigée" : "enregistrée"}${straddle ? ` (+ ${straddle.code})` : ""}`, { label: "Annuler", run: () => undo(h) });
    } catch (e) {
      setIndex(index);
      setSlot(curSlot);
      fail(e);
    }
  };

  const skipSecond = async (s: Spot) => {
    const exB = (obsIdx.get(`${s.id}|${pass.number}`) ?? []).find((o) => o.circuit_id === circuit.id && o.slot === "B");
    advance(index + 1);
    if (exB) {
      try {
        await commit([{ table: "observations", after: { ...exB, deleted: true } }], { label: `${s.code}-B`, detail: "2e véhicule retiré", index, slot: "B", pass: pass.number });
      } catch (e) {
        fail(e);
      }
    }
    await updateRun(pass.number, index + 1);
  };

  const saveSection = async (s: Spot, items: SectionItem[]) => {
    if (readOnly || performance.now() < guard.current) return;
    const cur = (obsIdx.get(`${s.id}|${pass.number}`) ?? []).filter((o) => o.circuit_id === circuit.id);
    const at = nowIso();
    const fix = pos.capture("place");
    const used = new Set<string>();
    const changes: Omit<Change, "before">[] = [];
    items.forEach((it, k) => {
      const ex = it.existingId ? cur.find((o) => o.id === it.existingId) : undefined;
      if (ex) used.add(ex.id);
      let o: Observation = {
        ...baseObs(s, at, fix),
        id: `${campaign.id}:obs:${circuit.code}:${pass.number}:${s.code}:v${uid().slice(0, 8)}`,
        status: "occupee",
        order_in_section: k + 1,
        vehicle_sig: draftToSig({ ...it.draft, source: it.same ? "report" : it.draft.source }),
        plate_fragment: it.draft.illegible ? null : guardFragment(it.draft.fragment),
        illegible: it.draft.illegible,
        is_same_vehicle: !!it.same,
        same_as_obs_id: it.same?.id ?? null,
      };
      o = asCorrection(o, ex, at);
      if (!ex && cur.length) o = { ...o, was_corrected: true, corrected_at: at };
      changes.push({ table: "observations", after: o });
    });
    if (!items.length) {
      const exFree = cur.find((o) => o.status === "libre");
      if (exFree) used.add(exFree.id);
      const o = asCorrection({ ...baseObs(s, at, fix), id: `${campaign.id}:obs:${circuit.code}:${pass.number}:${s.code}:L`, order_in_section: 0 }, exFree, at);
      changes.push({ table: "observations", after: o });
    }
    for (const o of cur) if (!used.has(o.id)) changes.push({ table: "observations", after: { ...o, deleted: true } });
    advance(index + 1);
    if (voiceOn) speak(`${s.code}, ${items.length} véhicule${items.length > 1 ? "s" : ""}`);
    try {
      const h = await commit(changes, { label: s.code, detail: `${items.length} véhicule(s)`, index, slot: "A", pass: pass.number });
      await updateRun(pass.number, Math.min(index + 1, spots.length));
      toast.show(`${s.code} enregistrée : ${items.length} véhicule(s)`, { label: "Annuler", run: () => undo(h) });
    } catch (e) {
      setIndex(index);
      fail(e);
    }
  };

  const openOffSpot = () => setOffOpen({ fix: pos.capture("hors_case") });

  const saveOffSpot = async (r: OffSpotResult) => {
    setOffOpen(null); // retour immédiat à la place en cours (US-41)
    const ref = r.attach ?? spot;
    if (readOnly || !ref) return;
    const at = nowIso();
    const o: Observation = {
      ...baseObs(ref, at, null),
      id: `${campaign.id}:obs:HC:${circuit.code}:${pass.number}:${uid().slice(0, 8)}`,
      spot_id: null,
      section_id: r.attach?.id ?? null,
      status: "hors_case",
      is_off_spot: true,
      infraction: r.infraction,
      opposite_side: r.opposite,
      vehicle_sig: draftToSig(r.draft),
      plate_fragment: r.draft.illegible ? null : guardFragment(r.draft.fragment),
      illegible: r.draft.illegible,
      lat: r.point ? round7(r.point[0]) : null,
      lng: r.point ? round7(r.point[1]) : null,
      accuracy: r.accuracy,
    };
    haptic(60);
    const inf = INFRACTIONS.find((i) => i.id === r.infraction);
    if (voiceOn) speak(`hors case, ${inf?.label ?? ""}`);
    try {
      const h = await commit([{ table: "observations", after: o }], { label: `Hors-case ${r.attach?.code ?? ""}`.trim(), detail: `${inf?.label ?? r.infraction}${r.opposite ? " · côté opposé" : ""}`, index, slot, pass: pass.number });
      toast.show(`Hors-case enregistré (${r.infraction}) — retour à ${spot?.code ?? "la fin du circuit"}`, { label: "Annuler", run: () => undo(h) });
    } catch (e) {
      fail(e);
    }
  };

  /* ---------- passages ---------- */
  const firstMissing = (n: number) => {
    const c = coveredFor(n);
    const i = spots.findIndex((s) => !c.has(s.id));
    return i < 0 ? spots.length : i;
  };

  const start = async (n: number) => {
    const p = passes.find((x) => x.number === n)!;
    const r = runs.get(n);
    if (r?.status === "termine" && !confirm(`Le passage de ${p.hour} est terminé. Le rouvrir pour corriger des saisies ?`)) return;
    const idx = r && r.status === "en_cours" ? Math.min(r.current_index ?? 0, spots.length) : r?.status === "termine" ? 0 : firstMissing(n);
    setPassNo(n);
    setIndex(idx);
    setSlot("A");
    setHistory([]);
    setRunning(true);
    switchMs.current = [];
    if (readOnly || r?.status === "termine") return;
    const at = nowIso();
    try {
      await put(
        "passruns",
        {
          id: `${circuit.id}:${n}`,
          campaign_id: campaign.id,
          updated_at: at,
          circuit_id: circuit.id,
          pass_number: n,
          pass_hour: p.hour,
          status: "en_cours",
          started_at: r?.started_at ?? at,
          ended_at: null,
          paused_ms: r?.paused_ms ?? 0,
          current_index: idx,
          surveyor,
          device_id: deviceId(),
          duration_s: null,
        } satisfies PassRun,
        { audit: true },
      );
    } catch (e) {
      fail(e);
    }
  };

  const finish = async () => {
    const r = runs.get(pass.number);
    const end = nowIso();
    const dur = r?.started_at ? Math.round((Date.parse(end) - Date.parse(r.started_at)) / 1000 - (r.paused_ms ?? 0) / 1000) : null;
    try {
      if (r && r.status !== "termine") await put("passruns", { ...r, status: "termine", ended_at: end, duration_s: dur, current_index: spots.length }, { audit: true });
      setRunning(false);
      toast.show(`Passage ${hourLabel(pass.hour)} terminé${dur != null ? ` en ${fmtDuration(dur)}` : ""}`);
    } catch (e) {
      fail(e);
    }
  };

  /* ---------- commandes vocales (US-27) ---------- */
  const onVoice = (c: VoiceCommand, raw: string) => {
    setVoiceMsg(raw);
    if (offOpen || rgpd) return;
    if (c.kind === "inconnu") {
      setVoiceMsg(`Non compris : « ${raw} »`);
      return;
    }
    if (c.kind === "hors_case") return openOffSpot();
    if (c.kind === "precedent") return go(-1);
    if (c.kind === "suivant" && spot?.kind !== "section_non_materialisee") return go(1);
    setCmd({ seq: Date.now(), cmd: c });
  };
  const voice = useVoice(running && voiceOn, onVoice);

  const go = (delta: number) => {
    setSlot("A");
    setIndex((i) => Math.max(0, Math.min(spots.length, i + delta)));
  };

  /* ---------- rendu ---------- */
  const elapsed = run?.started_at && run.status === "en_cours" ? (now - Date.parse(run.started_at)) / 1000 - (run.paused_ms ?? 0) / 1000 : (run?.duration_s ?? null);
  const banner = `Circuit ${circuit.code} · ${hourLabel(pass.hour)} — ${spot ? `Place ${spot.code}${slot === "B" ? "-B" : ""}` : "Fin du circuit"} — ${pad2(Math.min(index + 1, spots.length))} / ${pad2(spots.length)}`;

  const top = (
    <header className="field-top">
      {running ? (
        <button onClick={() => setRunning(false)} aria-label="Retour aux passages">
          ‹
        </button>
      ) : session.role !== "enqueteur" ? (
        <Link to={`/c/${campaign.id}/supervision`} className="btn" style={{ background: "rgba(255,255,255,.15)", color: "inherit", border: 0 }} aria-label="Poste de pilotage">
          ‹
        </Link>
      ) : null}
      <div className="grow">
        <div className="title" aria-live="polite">
          {running ? banner : `${circuit.name} — ${surveyor}`}
        </div>
        <div className="sub num">
          {running ? (
            <>
              {covered.size}/{spots.length} relevées · début {run?.started_at ? fmtTime(run.started_at) : "—"} · ⏱ {elapsed != null ? fmtDuration(elapsed) : "—"}
              {run?.status === "termine" ? " · correction" : ""}
            </>
          ) : (
            <>
              {campaign.name} · {spots.length} places
            </>
          )}
        </div>
      </div>
      <SyncBadge compact />
      <button onClick={() => setRgpd(true)} aria-label="Ordre de mission et notice RGPD" title="Ordre de mission et notice RGPD">
        🛡
      </button>
    </header>
  );

  if (!running) {
    const clock = currentPassNumber(passes);
    const joinMs = sessionStorage.getItem("join_ms");
    return (
      <div className="field-app">
        {top}
        <div className="field-body">
          {readOnly && <div className="notice warn">Rôle en lecture seule : la saisie est désactivée.</div>}
          <div className="card">
            <div className="row between">
              <div className="row">
                <span className="swatch" style={{ background: circuit.color, width: "1.1rem", height: "1.1rem" }} />
                <strong>{circuit.name}</strong>
                <span className="badge">{circuit.mode === "velo" ? "🚲 À vélo" : "🚶 À pied"}</span>
              </div>
              <span className="badge" title={ID_MODES.find((m) => m.id === campaign.id_mode)?.hint}>
                🛡 {campaign.id_mode === "RGPD_VISUAL_ONLY" ? "Empreinte visuelle" : campaign.id_mode === "HYBRID" ? "Hybride" : "Fragment"}
              </span>
            </div>
            <div className="tiny" style={{ marginTop: "0.35rem" }}>
              {spots.length} places / sections · {spots[0]?.code} → {spots[spots.length - 1]?.code}
              {joinMs ? ` · circuit chargé en ${(Number(joinMs) / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s` : ""}
            </div>
            <div className="row" style={{ marginTop: "0.6rem" }}>
              <label className="check">
                <input type="checkbox" checked={xxl} onChange={(e) => setXxl(e.target.checked)} /> Boutons XXL (vélo, plein soleil)
              </label>
              {speechSupported() && (
                <label className="check">
                  <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} /> Commande vocale
                </label>
              )}
            </div>
            <div style={{ marginTop: "0.5rem" }}>
              <OfflineMapButton spots={spots} label="Télécharger le fond de carte du circuit" />
            </div>
          </div>
          <button className="primary big" onClick={() => start(pass.number)} disabled={!spots.length}>
            {run?.status === "en_cours" ? "Reprendre" : run?.status === "termine" ? "Corriger" : "Démarrer"} le passage de {hourLabel(pass.hour)}
          </button>
          <div className="pass-list" role="list" aria-label="Passages de la journée">
            {passes.map((p) => {
              const r = runs.get(p.number);
              const st = r?.status ?? "a_faire";
              const n = coveredFor(p.number).size;
              return (
                <button key={p.number} role="listitem" className={`pass-item ${p.number === pass.number ? "current" : ""}`} onClick={() => setPassNo(p.number)} onDoubleClick={() => start(p.number)}>
                  <span className="h">{p.hour}</span>
                  <span className="grow">
                    {p.label.split(" - ")[0]}
                    {p.night ? " (nuit)" : ""}
                    <span className="tiny">
                      {" "}
                      · {n}/{spots.length} places
                      {r?.duration_s ? ` · ${fmtDuration(r.duration_s)}` : r?.started_at && st === "en_cours" ? ` · depuis ${fmtTime(r.started_at)}` : ""}
                      {p.number === clock ? " · heure actuelle" : ""}
                    </span>
                  </span>
                  <span className={`chip-status ${st}`}>{RUN_LABEL[st]}</span>
                </button>
              );
            })}
          </div>
          <p className="tiny">Touchez un passage pour le sélectionner, puis « Démarrer ». Les saisies sont enregistrées sur le téléphone et envoyées dès que le réseau est disponible.</p>
        </div>
        {rgpd && <RgpdNotice campaign={campaign} circuit={circuit} surveyor={surveyor} onClose={() => setRgpd(false)} />}
        {toast.node}
      </div>
    );
  }

  const cur = spot ? (obsIdx.get(`${spot.id}|${pass.number}`) ?? []).filter((o) => o.circuit_id === circuit.id) : [];
  const prevList = spot && prevPass ? (obsIdx.get(`${spot.id}|${prevPass.number}`) ?? []).filter((o) => o.status === "occupee") : [];
  const existing = cur.find((o) => (o.slot ?? "A") === slot && o.status !== "hors_case") ?? null;
  const existingB = cur.find((o) => o.slot === "B") ?? null;
  const prevForSlot = prevList.find((o) => (o.slot ?? "A") === slot) ?? null;
  const avgSwitch = switchMs.current.length ? switchMs.current.reduce((a, b) => a + b, 0) / switchMs.current.length : null;

  return (
    <div className="field-app">
      {top}
      <div className="field-entry">
        <div className="minimap">
          <MiniMap campaign={bundle.campaign} spots={spots} index={index} covered={covered} fix={pos.fix} offspots={offspots} />
          {waitMs != null && waitMs > 0 && resumeAt != null && (
            <div className="checkpoint-banner" role="status" aria-live="polite">
              <span aria-hidden>⏱</span>
              <span className="grow">
                Point d'attente : reprise à {new Date(resumeAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
              </span>
              <strong className="num">
                {pad2(Math.floor(waitMs / 60000))}:{pad2(Math.floor((waitMs % 60000) / 1000))}
              </strong>
            </div>
          )}
          <div style={{ position: "absolute", left: 8, top: 8, zIndex: 600, display: "flex", gap: 6, flexWrap: "wrap" }}>
            {pos.simulate && <span className="badge warning">Position simulée (démo)</span>}
            {!pos.simulate && pos.error && <span className="badge warning">{pos.error}</span>}
            {!pos.simulate && pos.real && <span className="badge">GPS ± {pos.real.accuracy} m</span>}
            {voiceOn && (
              <span className={`badge ${voice.listening ? "good" : ""}`} title="Aucun son n'est enregistré : seule la transcription est interprétée">
                🎤 {voice.listening ? "écoute" : "micro"}
                {voiceMsg ? ` — ${voiceMsg}` : ""}
              </span>
            )}
          </div>
        </div>
        <div className="card-zone" key={`${pass.number}:${index}:${slot}`}>
          {spot ? (
            spot.kind === "section_non_materialisee" ? (
              <SectionCard
                key={`${spot.id}:${cur.map((o) => o.id + o.updated_at).join()}`}
                campaign={campaign}
                spot={spot}
                prev={prevList}
                existing={cur}
                xxl={xxl}
                command={cmd}
                onSave={(items) => saveSection(spot, items)}
              />
            ) : (
              <PlaceCard
                key={`${spot.id}:${slot}:${existing?.id ?? "new"}:${existing?.updated_at ?? ""}`}
                campaign={campaign}
                spot={spot}
                nextSpot={nextSpot}
                slot={slot}
                prev={prevForSlot}
                existing={existing}
                existingB={existingB}
                xxl={xxl}
                command={cmd}
                onSave={(r) => savePlace(spot, r)}
                onSkipSecond={() => skipSecond(spot)}
                onEditSecond={() => setSlot("B")}
              />
            )
          ) : (
            <EndPanel
              spots={spots}
              covered={covered}
              offspots={offspots.length}
              elapsed={elapsed}
              avgSwitch={avgSwitch}
              finished={run?.status === "termine"}
              onJump={(i) => {
                setSlot("A");
                setIndex(i);
              }}
              onFinish={finish}
            />
          )}
        </div>
      </div>
      {spot && (
        <button className="btn-offspot" onClick={openOffSpot} disabled={readOnly}>
          + Hors-case
        </button>
      )}
      <nav className="navbar" aria-label="Navigation dans le circuit">
        <button onClick={() => go(-1)} disabled={index === 0}>
          ‹ Précédent
        </button>
        <button onClick={() => setDrawer(true)} disabled={!history.length}>
          Historique ({history.length})
        </button>
        <button onClick={() => go(1)} disabled={index >= spots.length}>
          Suivant ›
        </button>
      </nav>
      {drawer && (
        <Sheet title="5 dernières saisies" onClose={() => setDrawer(false)}>
          <div className="drawer">
            {history.map((h) => (
              <div key={h.id} className="line">
                <strong style={{ minWidth: "4.5rem" }}>{h.label}</strong>
                <span className="grow">
                  {h.detail} <span className="tiny">· {fmtTime(h.at)}</span>
                </span>
                {h.pass === pass.number && !h.label.startsWith("Hors-case") && (
                  <button
                    className="small"
                    onClick={() => {
                      setIndex(h.index);
                      setSlot(h.slot);
                      setDrawer(false);
                    }}
                  >
                    Corriger
                  </button>
                )}
                <button
                  className="small danger"
                  onClick={() => {
                    undo(h);
                    setDrawer(false);
                  }}
                >
                  Annuler
                </button>
              </div>
            ))}
          </div>
          <p className="tiny">« Corriger » rouvre la place : la nouvelle saisie remplace l'ancienne en conservant son horodatage et la marque comme corrigée.</p>
        </Sheet>
      )}
      {offOpen && (
        <OffSpotSheet
          campaign={campaign}
          spots={spots}
          troncons={bundle.troncons}
          activeSpot={spot}
          initialFix={offOpen.fix}
          recapture={() => pos.capture("hors_case")}
          xxl={xxl}
          onClose={() => setOffOpen(null)}
          onSave={saveOffSpot}
        />
      )}
      {rgpd && <RgpdNotice campaign={campaign} circuit={circuit} surveyor={surveyor} onClose={() => setRgpd(false)} />}
      {toast.node}
    </div>
  );
}

function EndPanel({
  spots,
  covered,
  offspots,
  elapsed,
  avgSwitch,
  finished,
  onJump,
  onFinish,
}: {
  spots: Spot[];
  covered: Set<string>;
  offspots: number;
  elapsed: number | null;
  avgSwitch: number | null;
  finished: boolean;
  onJump: (i: number) => void;
  onFinish: () => void;
}) {
  const missing = spots.map((s, i) => ({ s, i })).filter(({ s }) => !covered.has(s.id));
  return (
    <div className="col">
      <h2>Fin du circuit</h2>
      <div className="row">
        <span className={`badge ${missing.length ? "warning" : "good"}`}>
          {covered.size}/{spots.length} places relevées
        </span>
        <span className="badge">{offspots} hors-case</span>
        {elapsed != null && <span className="badge">⏱ {fmtDuration(elapsed)}</span>}
      </div>
      {avgSwitch != null && <div className="tiny">Affichage de la place suivante après validation : {Math.round(avgSwitch)} ms en moyenne.</div>}
      {missing.length > 0 && (
        <div className="notice warn">
          Places non relevées :{" "}
          {missing.map(({ s, i }) => (
            <button key={s.id} className="small" style={{ margin: "0.15rem" }} onClick={() => onJump(i)}>
              {s.code}
            </button>
          ))}
        </div>
      )}
      {!finished ? (
        <button className="primary big" onClick={onFinish}>
          Terminer le passage
        </button>
      ) : (
        <button className="big" onClick={onFinish}>
          Revenir aux passages
        </button>
      )}
    </div>
  );
}

/* ---------- mini-carte synchronisée (35 % de l'écran, US-24) ---------- */

const C_ACTIVE = "#257de0";
const C_NEXT = "#f47230";
const C_DONE = "#0f4d45";
const C_TODO = "#8a908c";
const C_OFF = "#d02f2f";

function toLatLngs(s: Spot): L.LatLngExpression[] {
  const g = s.geom;
  const ring = g.type === "Polygon" ? g.coordinates[0] : g.coordinates;
  return ring.map(([x, y]) => [y, x] as [number, number]);
}

function MiniMap({ campaign, spots, index, covered, fix, offspots }: { campaign: CampaignBundle["campaign"]; spots: Spot[]; index: number; covered: Set<string>; fix: Fix | null; offspots: Observation[] }) {
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const me = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const map = mapRef.current;
    const g = layer.current;
    if (!ready || !map || !g) return;
    g.clearLayers();
    spots.forEach((s, i) => {
      const rel = i - index;
      const active = rel === 0;
      const next = rel === 1 || rel === 2;
      const done = covered.has(s.id);
      const color = active ? C_ACTIVE : next ? C_NEXT : done ? C_DONE : C_TODO;
      const style: L.PathOptions = {
        color,
        weight: active ? 4 : next ? 3 : 1.5,
        dashArray: next ? "5 4" : undefined,
        fillColor: done ? C_DONE : "#ffffff",
        fillOpacity: active ? 0.35 : done ? 0.55 : 0.2,
        className: active ? "halo" : undefined,
      };
      const shape = s.geom.type === "Polygon" ? L.polygon(toLatLngs(s), style) : L.polyline(toLatLngs(s), { ...style, weight: active ? 7 : 5 });
      if (active || next) shape.bindTooltip(active ? s.code : `+${rel} ${s.code}`, { permanent: true, direction: "center", className: "spot-label" });
      shape.addTo(g);
    });
    for (const o of offspots) {
      if (o.lat == null || o.lng == null) continue;
      L.circleMarker([o.lat, o.lng], { radius: 6, color: "#fff", weight: 2, fillColor: C_OFF, fillOpacity: 1 })
        .bindTooltip(`Hors-case ${o.infraction ?? ""}`)
        .addTo(g);
    }
  }, [ready, spots, index, covered, offspots]);

  useEffect(() => {
    const map = mapRef.current;
    const g = me.current;
    if (!ready || !map || !g) return;
    g.clearLayers();
    if (fix) {
      if (fix.accuracy > 6) L.circle([fix.lat, fix.lng], { radius: fix.accuracy, stroke: false, fillColor: C_ACTIVE, fillOpacity: 0.12 }).addTo(g);
      L.circleMarker([fix.lat, fix.lng], { radius: 7, color: "#fff", weight: 2, fillColor: C_ACTIVE, fillOpacity: 1 }).bindTooltip(fix.simulated ? "Vous (simulé)" : "Vous").addTo(g);
    }
  }, [ready, fix]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const focus = spots.slice(index, index + 3);
    const pts: L.LatLngExpression[] = focus.flatMap(toLatLngs);
    if (fix && focus[0] && L.latLng(fix.lat, fix.lng).distanceTo(L.latLng(focus[0].center)) < 80) pts.push([fix.lat, fix.lng]);
    if (!pts.length) {
      const all = spots.flatMap(toLatLngs);
      if (all.length) map.fitBounds(L.latLngBounds(all), { padding: [16, 16], maxZoom: 19 });
      return;
    }
    map.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 20, animate: true });
  }, [ready, index, spots]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <MapView
      center={spots[index]?.center ?? campaign.center}
      zoom={19}
      showBaseSwitch={false}
      onReady={(m) => {
        mapRef.current = m;
        layer.current = L.layerGroup().addTo(m);
        me.current = L.layerGroup().addTo(m);
        setReady(true);
      }}
    />
  );
}
