import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapView } from "../components/MapView";
import { CircuitQr } from "../components/Qr";
import { boundsOf, spotShape, spotTooltip, toLatLngs } from "../components/spotLayers";
import { Empty, fr, LazyInput, Tabs, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { canWrite, put, putMany, softDelete, uid } from "../db/store";
import { spotCapacity } from "../lib/analysis";
import { orderAlong } from "../lib/inventory";
import { bearing, distance, fmtM, type LatLng } from "../lib/geo";
import { CIRCUIT_COLORS, DENSITY_CODES } from "../lib/labels";
import type { Circuit, LineString, Sector, Spot, Troncon } from "../types";

/* ---------- charge horaire (US-18, US-20) ---------- */

export interface Workload {
  n: number;
  walkM: number;
  minutes: number;
  ceiling: number;
  ratio: number;
  level: "good" | "warning" | "critical";
}

/** Temps estimé = distance / vitesse + nb places × temps unitaire ; plafond horaire selon le protocole et le mode. */
export function workload(spots: Spot[], mode: Circuit["mode"], respect: boolean): Workload {
  let walkM = 0;
  for (let i = 1; i < spots.length; i++) walkM += distance(spots[i - 1].center, spots[i].center);
  const speed = mode === "velo" ? 200 : 75; // m/min : 12 km/h à vélo, 4,5 km/h à pied
  const unitS = mode === "velo" ? 5 : respect ? 20 : 10;
  const ceiling = mode === "velo" ? 400 : respect ? 120 : 200;
  const n = spots.reduce((s, x) => s + Math.max(1, spotCapacity(x)), 0);
  const minutes = walkM / speed + (n * unitS) / 60;
  const ratio = Math.max(n / ceiling, minutes / 60);
  return { n, walkM, minutes, ceiling, ratio, level: ratio > 1 ? "critical" : ratio >= 0.85 ? "warning" : "good" };
}

export function WorkloadGauge({ w, stepMin }: { w: Workload; stepMin: number }) {
  const color = w.level === "critical" ? "var(--crit)" : w.level === "warning" ? "var(--warn)" : "var(--ok)";
  const icon = w.level === "critical" ? "✕" : w.level === "warning" ? "!" : "✓";
  return (
    <div>
      <div className="row between tiny">
        <span>
          {w.n} places / plafond {w.ceiling} par heure · boucle estimée {fr(w.minutes, 0)} min ({fmtM(w.walkM)})
        </span>
        <span className={`badge ${w.level}`}>
          {icon} {Math.round(w.ratio * 100)} %
        </span>
      </div>
      <div style={{ height: 6, background: "var(--surface-2)", borderRadius: 3, overflow: "hidden", marginTop: 3 }} role="meter" aria-valuenow={Math.round(w.ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${Math.min(100, w.ratio * 100)}%`, height: "100%", background: color, borderRadius: 3 }} />
      </div>
      {w.level !== "good" && (
        <div className="tiny" style={{ marginTop: 2 }}>
          {w.level === "critical" ? "Surcharge : scinder le circuit en deux." : "Proche du plafond horaire."} Pas entre passages : {stepMin} min.
        </div>
      )}
    </div>
  );
}

/* ---------- géocodage inverse BAN (US-16) ---------- */

async function reverseStreet(p: LatLng): Promise<{ street: string | null; parity: "pair" | "impair" | null }> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(`https://api-adresse.data.gouv.fr/reverse/?lon=${p[1]}&lat=${p[0]}&limit=1`, { signal: ctrl.signal });
    clearTimeout(t);
    const j = await r.json();
    const props = j.features?.[0]?.properties;
    const num = parseInt(props?.housenumber ?? "", 10);
    return { street: props?.street ?? props?.name ?? null, parity: Number.isFinite(num) ? (num % 2 ? "impair" : "pair") : null };
  } catch {
    return { street: null, parity: null };
  }
}

type Tab = "troncons" | "circuits";

export default function Circuits() {
  const b = useCampaign();
  const { campaign } = b;
  const toast = useToast();
  const editable = canWrite("circuits") && !campaign.locked;
  const spots = useMemo(() => b.spots.filter((s) => !s.deleted), [b.spots]);
  const circuits = useMemo(() => b.circuits.filter((c) => !c.deleted).sort((x, y) => x.code.localeCompare(y.code)), [b.circuits]);
  const troncons = useMemo(() => b.troncons.filter((t) => !t.deleted).sort((x, y) => x.code.localeCompare(y.code, "fr", { numeric: true })), [b.troncons]);
  const sectors = useMemo(() => b.sectors.filter((s) => !s.deleted), [b.sectors]);
  const [tab, setTab] = useState<Tab>("circuits");
  const [activeId, setActiveId] = useState<string | null>(circuits[0]?.id ?? null);
  const [build, setBuild] = useState(false);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const active = circuits.find((c) => c.id === activeId) ?? null;
  const spotById = useMemo(() => new Map(spots.map((s) => [s.id, s] as const)), [spots]);
  const circuitOf = useMemo(() => {
    const m = new Map<string, Circuit>();
    for (const c of circuits) for (const id of c.spot_ids) m.set(id, c);
    return m;
  }, [circuits]);
  const respect = campaign.protocols.includes("occupation_respect");
  const stepMin = campaign.schedule.stepMin;

  /* ---------- carte ---------- */
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const clickRef = useRef<(s: Spot, e: L.LeafletMouseEvent) => void>(() => undefined);
  const tronconClickRef = useRef<(t: Troncon) => void>(() => undefined);

  clickRef.current = (s, e) => {
    if (tab === "troncons") {
      setSelection((sel) => {
        const n = new Set(e.originalEvent.shiftKey || sel.size ? sel : []);
        if (n.has(s.id)) n.delete(s.id);
        else n.add(s.id);
        return n;
      });
      return;
    }
    if (!build || !active || !editable) return;
    toggleInCircuit(active, [s.id]);
  };
  tronconClickRef.current = (t) => {
    if (tab !== "circuits" || !build || !active || !editable) return;
    const ids = orderAlong(spots.filter((s) => s.troncon_id === t.id)).map((s) => s.id);
    toggleInCircuit(active, ids, true);
  };

  useEffect(() => {
    const g = layer.current;
    if (!ready || !g) return;
    g.clearLayers();
    for (const t of troncons) {
      L.polyline(toLatLngs(t.geom), { color: "#5d6360", weight: 9, opacity: tab === "troncons" ? 0.35 : 0.15, lineCap: "round" })
        .bindTooltip(`${t.code} — ${t.street} (${t.side})`)
        .on("click", () => tronconClickRef.current(t))
        .addTo(g);
    }
    for (const s of spots) {
      const c = circuitOf.get(s.id);
      const sel = selection.has(s.id);
      const color = tab === "troncons" ? (s.troncon_id ? "#0f4d45" : "#8a908c") : (c?.color ?? "#8a908c");
      const shape = spotShape(s, {
        color: sel ? "#111111" : color,
        weight: sel ? 3 : c?.id === activeId ? 2.5 : 1.5,
        fillColor: color,
        fillOpacity: tab === "circuits" && c && c.id !== activeId ? 0.25 : 0.55,
      });
      shape.bindTooltip(spotTooltip(s) + (c ? `<br>${c.name}` : "<br>hors circuit"));
      shape.on("click", (e) => clickRef.current(s, e as L.LeafletMouseEvent));
      shape.addTo(g);
    }
    // itinéraires fléchés
    for (const c of tab === "circuits" ? circuits : []) {
      const pts = c.spot_ids.map((id) => spotById.get(id)?.center).filter((p): p is LatLng => !!p);
      if (pts.length < 2) continue;
      const isActive = c.id === activeId;
      L.polyline(pts, { color: c.color, weight: isActive ? 3 : 2, opacity: isActive ? 0.95 : 0.5 }).addTo(g);
      for (let i = 1; i < pts.length; i++) {
        if (!isActive && i % 2) continue;
        const a = pts[i - 1];
        const z = pts[i];
        const mid: LatLng = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2];
        const ang = bearing(a, z);
        L.marker(mid, {
          interactive: false,
          icon: L.divIcon({
            className: "",
            html: `<div style="transform:rotate(${ang - 90}deg);color:${c.color};font-size:${isActive ? 15 : 11}px;line-height:1;text-shadow:0 0 2px #fff">➤</div>`,
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          }),
        }).addTo(g);
      }
      if (isActive) {
        c.spot_ids.forEach((id, k) => {
          const s = spotById.get(id);
          if (s) L.marker(s.center, { interactive: false, icon: L.divIcon({ className: "spot-label", html: `<span>${k + 1}</span>`, iconSize: [18, 12] }) }).addTo(g);
        });
        for (const cp of c.checkpoints ?? []) {
          const s = spotById.get(cp.spot_id);
          if (s) L.marker(s.center, { icon: L.divIcon({ className: "", html: `<div title="Jalon" style="font-size:18px">⏱</div>`, iconSize: [18, 18], iconAnchor: [9, 22] }) }).bindTooltip(`Jalon : +${cp.offset_min} min`).addTo(g);
        }
      }
    }
  }, [ready, spots, troncons, circuits, circuitOf, activeId, tab, selection, spotById]);

  /* ---------- actions ---------- */
  const saveCircuit = (c: Circuit) => put("circuits", c).catch((e) => toast.show(e.message));

  const toggleInCircuit = async (c: Circuit, ids: string[], appendOnly = false) => {
    const inC = new Set(c.spot_ids);
    const allIn = ids.every((id) => inC.has(id));
    if (allIn && !appendOnly) {
      await saveCircuit({ ...c, spot_ids: c.spot_ids.filter((id) => !ids.includes(id)) });
      return;
    }
    const add = ids.filter((id) => !inC.has(id));
    const moved = circuits.filter((o) => o.id !== c.id && o.spot_ids.some((id) => add.includes(id)));
    for (const o of moved) await saveCircuit({ ...o, spot_ids: o.spot_ids.filter((id) => !add.includes(id)) });
    await saveCircuit({ ...c, spot_ids: [...c.spot_ids, ...add] });
    if (moved.length) toast.show(`${add.length} place(s) retirée(s) de ${moved.map((m) => m.name).join(", ")} : une place n'appartient qu'à un circuit`);
  };

  const addCircuit = async () => {
    const used = new Set(circuits.map((c) => c.code));
    const code = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").find((x) => !used.has(x)) ?? `C${circuits.length + 1}`;
    const c: Circuit = {
      id: `${campaign.id}:circuit:${code}:${uid().slice(0, 4)}`,
      campaign_id: campaign.id,
      updated_at: "",
      code,
      name: `Circuit ${code}`,
      color: CIRCUIT_COLORS[circuits.length % CIRCUIT_COLORS.length],
      mode: "pied",
      spot_ids: [],
      checkpoints: [],
      surveyor: null,
    };
    await saveCircuit(c);
    setActiveId(c.id);
    setBuild(true);
  };

  const autoSplit = async () => {
    // répartition par tronçons contigus en circuits équilibrés sous le plafond horaire
    const ordered = troncons.length
      ? troncons.flatMap((t) => orderAlong(spots.filter((s) => s.troncon_id === t.id))).concat(spots.filter((s) => !s.troncon_id))
      : orderAlong(spots);
    const target = Math.max(1, Math.ceil(ordered.length / Math.max(1, Math.ceil(workload(ordered, "pied", respect).ratio))));
    const groups: Spot[][] = [];
    for (let i = 0; i < ordered.length; i += target) groups.push(ordered.slice(i, i + target));
    const recs: Circuit[] = groups.map((g, k) => {
      const code = String.fromCharCode(65 + k);
      const prev = circuits.find((c) => c.code === code);
      return {
        ...(prev ?? { id: `${campaign.id}:circuit:${code}:${uid().slice(0, 4)}`, campaign_id: campaign.id, updated_at: "", code, name: `Circuit ${code}`, color: CIRCUIT_COLORS[k % CIRCUIT_COLORS.length], mode: "pied" as const, checkpoints: [], surveyor: null }),
        spot_ids: g.map((s) => s.id),
      };
    });
    await putMany("circuits", recs);
    for (const c of circuits) if (!recs.some((r) => r.id === c.id)) await softDelete("circuits", c.id);
    toast.show(`${recs.length} circuit(s) générés sous le plafond horaire`);
  };

  const createTroncon = async () => {
    const sel = orderAlong(spots.filter((s) => selection.has(s.id)));
    if (!sel.length) return;
    const mid = sel[Math.floor(sel.length / 2)].center;
    const geo = await reverseStreet(mid);
    const n = troncons.length + 1;
    const coords: LineString["coordinates"] = sel.length > 1 ? sel.map((s) => [s.center[1], s.center[0]]) : [[sel[0].center[1], sel[0].center[0]], [sel[0].center[1] + 0.00001, sel[0].center[0]]];
    const t: Troncon = {
      id: `${campaign.id}:troncon:${uid().slice(0, 8)}`,
      campaign_id: campaign.id,
      updated_at: "",
      code: `T${String(n).padStart(2, "0")}`,
      street: geo.street ?? sel[0].street ?? "Voie sans nom",
      side: geo.parity ?? sel[0].side ?? "pair",
      sector_id: sel[0].sector_id ?? sectors[0]?.id ?? null,
      geom: { type: "LineString", coordinates: coords },
      densite_commerciale: null,
    };
    await put("troncons", t);
    await putMany(
      "spots",
      sel.map((s, k) => ({ ...s, troncon_id: t.id, street: s.street ?? t.street, sector_id: t.sector_id ?? s.sector_id ?? null, sort_key: k })),
    );
    setSelection(new Set());
    toast.show(`${t.code} créé : ${t.street} (${sel.length} places${geo.street ? ", nom de voie BAN" : ""})`);
  };

  const fit = () => {
    const bb = boundsOf(spots);
    if (bb && mapRef.current) mapRef.current.fitBounds(bb, { padding: [30, 30], maxZoom: 20 });
  };

  const activeSpots = active ? active.spot_ids.map((id) => spotById.get(id)).filter((s): s is Spot => !!s) : [];
  const unassigned = spots.filter((s) => !circuitOf.has(s.id)).length;

  return (
    <div className="split-map">
      <div className="panel">
        <div>
          <h1 style={{ marginBottom: "0.2rem" }}>Tronçons & circuits</h1>
          <div className="tiny">
            {spots.length} places / sections · {troncons.length} tronçons · {circuits.length} circuits · {unassigned} hors circuit
          </div>
        </div>
        <Tabs
          tabs={[
            { id: "circuits", label: "Circuits" },
            { id: "troncons", label: "Tronçons & secteurs" },
          ]}
          value={tab}
          onChange={(t) => {
            setTab(t);
            setBuild(false);
            setSelection(new Set());
          }}
        />
        {tab === "troncons" ? (
          <TronconPanel
            b={b}
            troncons={troncons}
            sectors={sectors}
            selection={selection}
            editable={editable}
            onCreate={createTroncon}
            onClear={() => setSelection(new Set())}
            onSelectTroncon={(t) => setSelection(new Set(spots.filter((s) => s.troncon_id === t.id).map((s) => s.id)))}
          />
        ) : (
          <>
            {editable && (
              <div className="row">
                <button onClick={addCircuit}>+ Circuit</button>
                <button onClick={autoSplit} title="Découpe en circuits équilibrés sous le plafond horaire (US-18)">
                  Découpage automatique
                </button>
              </div>
            )}
            {!circuits.length && <Empty>Aucun circuit. Créez-en un puis cliquez les places dans l'ordre de marche.</Empty>}
            {circuits.map((c) => {
              const cs = c.spot_ids.map((id) => spotById.get(id)).filter((s): s is Spot => !!s);
              const w = workload(cs, c.mode, respect);
              const isA = c.id === activeId;
              return (
                <div key={c.id} className="card flat" style={{ borderColor: isA ? c.color : undefined, borderWidth: isA ? 2 : 1, padding: "0.7rem" }}>
                  <div className="row between" style={{ cursor: "pointer" }} onClick={() => setActiveId(c.id)}>
                    <div className="row">
                      <span className="swatch" style={{ background: c.color }} />
                      <strong>{c.name}</strong>
                      <span className="tiny">{cs.length} étapes</span>
                    </div>
                    <span className="tiny">{c.mode === "velo" ? "🚲 vélo" : "🚶 à pied"}</span>
                  </div>
                  <WorkloadGauge w={w} stepMin={stepMin} />
                  {isA && (
                    <CircuitEditor
                      b={b}
                      circuit={c}
                      steps={activeSpots}
                      editable={editable}
                      build={build}
                      setBuild={setBuild}
                      dragIdx={dragIdx}
                      setDragIdx={setDragIdx}
                      onSave={saveCircuit}
                    />
                  )}
                </div>
              );
            })}
          </>
        )}
        {toast.node}
      </div>
      <div className="mapbox">
        <MapView
          center={campaign.center}
          zoom={campaign.zoom}
          onReady={(m) => {
            mapRef.current = m;
            layer.current = L.layerGroup().addTo(m);
            setReady(true);
            setTimeout(fit, 50);
          }}
        >
          <div className="map-toolbar">
            <button className="small" onClick={fit}>
              Recentrer
            </button>
            {tab === "circuits" && active && build && <span className="badge solid">Construction de {active.name} : cliquez places ou tronçons dans l'ordre de marche</span>}
            {tab === "troncons" && <span className="badge solid">Cliquez des places pour les sélectionner ({selection.size})</span>}
          </div>
        </MapView>
      </div>
    </div>
  );
}

function CircuitEditor({
  b,
  circuit: c,
  steps,
  editable,
  build,
  setBuild,
  dragIdx,
  setDragIdx,
  onSave,
}: {
  b: ReturnType<typeof useCampaign>;
  circuit: Circuit;
  steps: Spot[];
  editable: boolean;
  build: boolean;
  setBuild: (v: boolean) => void;
  dragIdx: number | null;
  setDragIdx: (v: number | null) => void;
  onSave: (c: Circuit) => void;
}) {
  const move = (from: number, to: number) => {
    if (to < 0 || to >= c.spot_ids.length || from === to) return;
    const ids = [...c.spot_ids];
    const [x] = ids.splice(from, 1);
    ids.splice(to, 0, x);
    onSave({ ...c, spot_ids: ids });
  };
  const cps = new Map((c.checkpoints ?? []).map((k) => [k.spot_id, k.offset_min] as const));
  const setCheckpoint = (spotId: string) => {
    const cur = cps.get(spotId);
    const v = prompt("Jalon horaire : minutes après le départ du passage (vide pour retirer)", cur != null ? String(cur) : "30");
    if (v === null) return;
    const n = parseInt(v, 10);
    const others = (c.checkpoints ?? []).filter((k) => k.spot_id !== spotId);
    onSave({ ...c, checkpoints: Number.isFinite(n) && n > 0 ? [...others, { spot_id: spotId, offset_min: n }] : others });
  };
  const reverseTroncon = (tid: string) => {
    const idx = c.spot_ids.map((id, i) => ({ id, i })).filter((x) => steps.find((s) => s.id === x.id)?.troncon_id === tid);
    if (idx.length < 2) return;
    const ids = [...c.spot_ids];
    const rev = idx.map((x) => x.id).reverse();
    idx.forEach((x, k) => (ids[x.i] = rev[k]));
    const rt = new Set(c.reversed_troncons ?? []);
    if (rt.has(tid)) rt.delete(tid);
    else rt.add(tid);
    onSave({ ...c, spot_ids: ids, reversed_troncons: [...rt] });
  };
  const tronconsIn = [...new Set(steps.map((s) => s.troncon_id).filter(Boolean))] as string[];

  return (
    <div className="col" style={{ gap: "0.5rem", marginTop: "0.5rem" }}>
      {editable && (
        <div className="form-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label className="field">
            Nom
            <LazyInput value={c.name} onCommit={(v) => onSave({ ...c, name: v || c.name })} />
          </label>
          <label className="field">
            Enquêteur affecté
            <LazyInput value={c.surveyor ?? ""} placeholder="Nom ou créneau" onCommit={(v) => onSave({ ...c, surveyor: v || null })} />
          </label>
          <label className="field">
            Mode de déplacement
            <select value={c.mode} onChange={(e) => onSave({ ...c, mode: e.target.value as Circuit["mode"] })}>
              <option value="pied">À pied</option>
              <option value="velo">À vélo (commandes XXL sur mobile)</option>
            </select>
          </label>
          <div className="field" style={{ justifyContent: "flex-end" }}>
            <button className={build ? "active" : ""} onClick={() => setBuild(!build)}>
              {build ? "✓ Construction en cours" : "✎ Construire sur la carte"}
            </button>
          </div>
        </div>
      )}
      <div className="row">
        {editable && (
          <button className="small" onClick={() => onSave({ ...c, spot_ids: [...c.spot_ids].reverse() })}>
            ⇅ Inverser le sens
          </button>
        )}
        {editable &&
          tronconsIn.map((tid) => {
            const t = b.troncons.find((x) => x.id === tid);
            return (
              <button key={tid} className="small" onClick={() => reverseTroncon(tid)} title="Inverser le sens de parcours de ce tronçon">
                ⇄ {t?.code}
              </button>
            );
          })}
      </div>
      <ol className="col" style={{ gap: 2, margin: 0, paddingLeft: 0, listStyle: "none", maxHeight: 300, overflow: "auto" }}>
        {steps.map((s, i) => (
          <li
            key={s.id}
            draggable={editable}
            onDragStart={() => setDragIdx(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIdx != null) move(dragIdx, i);
              setDragIdx(null);
            }}
            className="row between"
            style={{ padding: "0.2rem 0.4rem", background: dragIdx === i ? "var(--accent)" : "var(--surface-2)", borderRadius: 6, cursor: editable ? "grab" : undefined, flexWrap: "nowrap" }}
          >
            <span>
              <span className="tiny num" style={{ display: "inline-block", width: "1.8rem" }}>
                {i + 1}.
              </span>
              <strong>{s.code}</strong> <span className="tiny">{s.street ?? ""}</span>
              {cps.has(s.id) && <span className="badge">⏱ +{cps.get(s.id)} min</span>}
            </span>
            {editable && (
              <span className="row" style={{ gap: 2, flexWrap: "nowrap" }}>
                <button className="small ghost" aria-label="Monter" onClick={() => move(i, i - 1)}>
                  ↑
                </button>
                <button className="small ghost" aria-label="Descendre" onClick={() => move(i, i + 1)}>
                  ↓
                </button>
                <button className="small ghost" aria-label="Jalon horaire" title="Jalon horaire (US-19)" onClick={() => setCheckpoint(s.id)}>
                  ⏱
                </button>
                <button className="small ghost" aria-label="Retirer" onClick={() => onSave({ ...c, spot_ids: c.spot_ids.filter((x) => x !== s.id) })}>
                  ✕
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>
      <CircuitQr campaign={b.campaign} circuit={c} />
    </div>
  );
}

function TronconPanel({
  b,
  troncons,
  sectors,
  selection,
  editable,
  onCreate,
  onClear,
  onSelectTroncon,
}: {
  b: ReturnType<typeof useCampaign>;
  troncons: Troncon[];
  sectors: Sector[];
  selection: Set<string>;
  editable: boolean;
  onCreate: () => void;
  onClear: () => void;
  onSelectTroncon: (t: Troncon) => void;
}) {
  const [newSector, setNewSector] = useState("");
  const capOf = (t: Troncon) => b.spots.filter((s) => !s.deleted && s.troncon_id === t.id).reduce((x, s) => x + spotCapacity(s), 0);
  const countOf = (t: Troncon) => b.spots.filter((s) => !s.deleted && s.troncon_id === t.id).length;
  return (
    <div className="col">
      {editable && (
        <div className="card flat">
          <div className="row between">
            <span>
              Sélection : <strong>{selection.size}</strong> place(s)
            </span>
            <span className="row">
              <button className="primary small" disabled={!selection.size} onClick={onCreate}>
                Créer un tronçon
              </button>
              <button className="small" disabled={!selection.size} onClick={onClear}>
                Vider
              </button>
            </span>
          </div>
          <div className="tiny">Nom de voie et côté pair/impair proposés par géocodage inverse (Base Adresse Nationale).</div>
        </div>
      )}
      <h3 style={{ marginBottom: 0 }}>Secteurs</h3>
      {sectors.map((s) => (
        <div key={s.id} className="row between">
          <LazyInput value={s.name} disabled={!editable} onCommit={(v) => put("sectors", { ...s, name: v })} aria-label={`Nom du secteur ${s.code}`} />
          <span className="tiny">
            {s.code} · {b.spots.filter((x) => !x.deleted && x.sector_id === s.id).length} places
          </span>
        </div>
      ))}
      {editable && (
        <div className="row">
          <input value={newSector} placeholder="Nouveau secteur (ex. Gare)" onChange={(e) => setNewSector(e.target.value)} />
          <button
            className="small"
            disabled={!newSector.trim()}
            onClick={async () => {
              const code = `S${sectors.length + 1}`;
              await put("sectors", { id: `${b.campaign.id}:sec:${code}:${uid().slice(0, 4)}`, campaign_id: b.campaign.id, updated_at: "", code, name: newSector.trim() } satisfies Sector);
              setNewSector("");
            }}
          >
            Ajouter
          </button>
        </div>
      )}
      <h3 style={{ marginBottom: 0 }}>Tronçons</h3>
      {!troncons.length && <Empty>Sélectionnez des places contiguës d'un même côté de rue puis « Créer un tronçon ».</Empty>}
      {troncons.map((t) => (
        <div key={t.id} className="card flat" style={{ padding: "0.55rem" }}>
          <div className="row between">
            <button className="ghost small" onClick={() => onSelectTroncon(t)} title="Sélectionner ses places">
              <strong>{t.code}</strong>
            </button>
            <span className="tiny">
              {countOf(t)} places · capacité {capOf(t)}
            </span>
          </div>
          <div className="form-grid" style={{ gridTemplateColumns: "2fr 1fr", gap: "0.4rem" }}>
            <LazyInput value={t.street} disabled={!editable} onCommit={(v) => put("troncons", { ...t, street: v })} aria-label="Nom de voie" />
            <select value={t.side} disabled={!editable} onChange={(e) => put("troncons", { ...t, side: e.target.value as Troncon["side"] })} aria-label="Côté">
              <option value="pair">Pair</option>
              <option value="impair">Impair</option>
              <option value="terre_plein">Terre-plein</option>
              <option value="les_deux">Les deux</option>
            </select>
            <select value={t.sector_id ?? ""} disabled={!editable} onChange={(e) => put("troncons", { ...t, sector_id: e.target.value || null })} aria-label="Secteur">
              <option value="">Sans secteur</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select value={t.densite_commerciale ?? ""} disabled={!editable} onChange={(e) => put("troncons", { ...t, densite_commerciale: (e.target.value || null) as Troncon["densite_commerciale"] })} aria-label="Densité commerciale">
              <option value="">Densité —</option>
              {DENSITY_CODES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id}
                </option>
              ))}
            </select>
          </div>
          {editable && (
            <button className="small danger" style={{ marginTop: "0.35rem" }} onClick={() => softDelete("troncons", t.id)}>
              Supprimer le tronçon
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
