import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapView } from "../components/MapView";
import { boundsOf, FAMILY_COLOR, regulationStyle, spotShape, spotTooltip, toLatLngs } from "../components/spotLayers";
import { fr, LazyInput, Tabs, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { canWrite, put, putMany, uid } from "../db/store";
import { spotCapacity } from "../lib/analysis";
import { bearing, centroid, destination, fmtM, ll2lnglat, lnglat2ll, nearestOnLine, pointInPolygon, rectangle, rowSlots, sectionCapacity, distance, lineLength, type LatLng } from "../lib/geo";
import {
  codeAllocator,
  DEFAULT_NUMBERING,
  DIMENSIONS,
  duplicateSeries,
  isSection,
  makePlace,
  makeSection,
  nudgeSpot,
  orderForNumbering,
  renumber,
  resizePlace,
  rotateSpot,
  seriesAxis,
  setHeading,
  translateSpot,
  withSectionGeom,
} from "../lib/inventory";
import { isPublicLegal, ORIENTATIONS, REG_FAMILIES, REGULATIONS, regulationOf } from "../lib/labels";
import type { NumberingConfig, Orientation, Regulation, Spot, SpotEquipment, Verification } from "../types";
import { FieldNotebook, RegSelect, SigPanel, type Change, type InvOps } from "./InventoryPanels";

/** Inventaire des places (US-07 à US-15) : édition cartographique sur orthophoto IGN. */

type Tool = "select" | "place" | "row" | "section" | "lasso";
type PanelTab = "edition" | "carnet" | "sig";
type ColorBy = "reglementation" | "verification";

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: "select", label: "Sélection", hint: "Cliquez une place (Maj : ajouter). Poignées : ✥ déplacer, ↻ pivoter. Flèches : décaler, + / − : pivoter de 5°." },
  { id: "place", label: "Place", hint: "Cliquez pour poser une place : elle s'aligne sur la place ou le tronçon le plus proche." },
  { id: "row", label: "Rangée", hint: "Cliquez le début puis la fin de la bande de stationnement (axe des centres), puis validez." },
  { id: "section", label: "Section", hint: "Cliquez les sommets le long du trottoir ; double-clic ou Entrée pour terminer." },
  { id: "lasso", label: "Lasso", hint: "Entourez des places à la souris pour les sélectionner (Maj : ajouter)." },
];

export const VERIF_STYLE = {
  valide: { label: "Validé (bureau ou terrain)", color: "#0aac23", icon: "✓", dash: undefined as string | undefined },
  ia: { label: "Détection IA ≥ 80 %", color: "#257de0", icon: "◆", dash: undefined as string | undefined },
  a_valider: { label: "À valider (IA < 80 % ou saisie)", color: "#fbb315", icon: "!", dash: "5 4" },
};
type VerifCat = keyof typeof VERIF_STYLE;
export const verifCat = (s: Spot): VerifCat =>
  s.verification !== "a_verifier" ? "valide" : s.source === "ia" && (s.confidence ?? 0) >= 0.8 ? "ia" : "a_valider";

function verificationStyle(s: Spot, selected: boolean): L.PathOptions {
  const v = VERIF_STYLE[verifCat(s)];
  return { color: selected ? "#111111" : v.color, weight: selected ? 3 : 2, dashArray: v.dash, fillColor: v.color, fillOpacity: s.occluded ? 0.18 : 0.4 };
}

const handleIcon = (glyph: string, title: string) =>
  L.divIcon({ className: "inv-handle", html: `<span title="${title}">${glyph}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] });

const VERIFICATIONS: { id: Verification; label: string }[] = [
  { id: "a_verifier", label: "Pré-inventaire — à vérifier" },
  { id: "valide", label: "Validé au bureau" },
  { id: "verifie_terrain", label: "Vérifié sur terrain" },
];

const EQUIPMENT: { id: keyof Omit<SpotEquipment, "note">; label: string }[] = [
  { id: "bateau", label: "Bateau (entrée charretière)" },
  { id: "potelets", label: "Potelets" },
  { id: "irve", label: "Borne IRVE" },
  { id: "arceaux_velo", label: "Arceaux vélos" },
  { id: "horodateur", label: "Horodateur" },
];

export default function Inventory() {
  const b = useCampaign();
  const c = b.campaign;
  const toast = useToast();
  const editable = canWrite("spots") && !c.locked;
  const spots = useMemo(() => b.spots.filter((s) => !s.deleted), [b.spots]);
  const byId = useMemo(() => new Map(spots.map((s) => [s.id, s] as const)), [spots]);
  const troncons = useMemo(() => b.troncons.filter((t) => !t.deleted).sort((x, y) => x.code.localeCompare(y.code, "fr", { numeric: true })), [b.troncons]);
  const numbering = c.numbering ?? DEFAULT_NUMBERING;
  const hasObs = useMemo(() => b.observations.some((o) => !o.deleted), [b.observations]);

  const [tool, setTool] = useState<Tool>("select");
  const [tab, setTab] = useState<PanelTab>("edition");
  const [colorBy, setColorBy] = useState<ColorBy>("reglementation");
  const [showDims, setShowDims] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [draft, setDraft] = useState<LatLng[]>([]);
  const [orientation, setOrientation] = useState<Orientation>("creneau");
  const [rowMode, setRowMode] = useState<"pitch" | "count">("pitch");
  const [pitch, setPitch] = useState(5);
  const [count, setCount] = useState(6);
  const [newReg, setNewReg] = useState<Regulation>("payant_rotatif");
  const [sectionCap, setSectionCap] = useState("");
  const [zoom, setZoom] = useState(c.zoom);
  const [gps, setGps] = useState<{ p: LatLng; acc: number } | null>(null);
  const selSet = useMemo(() => new Set(sel), [sel]);
  const selected = useMemo(() => sel.map((id) => byId.get(id)).filter((s): s is Spot => !!s), [sel, byId]);

  /* ---------- historique Annuler / Rétablir (US-10) ---------- */
  const undoStack = useRef<Change[][]>([]);
  const redoStack = useRef<Change[][]>([]);
  const [, setHist] = useState(0);
  const write = async (recs: Spot[]) => {
    try {
      await putMany("spots", recs);
      return true;
    } catch (e: any) {
      toast.show(e.message);
      return false;
    }
  };
  const commit = async (changes: Change[]) => {
    const ch = changes.filter((x) => x.before || x.after);
    if (!ch.length || !editable) return false;
    const ok = await write(ch.map((x) => x.after ?? { ...x.before!, deleted: true }));
    if (ok) {
      undoStack.current.push(ch);
      if (undoStack.current.length > 200) undoStack.current.shift();
      redoStack.current = [];
      setHist((h) => h + 1);
    }
    return ok;
  };
  const undo = async () => {
    const ch = undoStack.current.pop();
    if (!ch) return;
    if (await write(ch.map((x) => x.before ?? { ...x.after!, deleted: true }))) {
      redoStack.current.push(ch);
      toast.show(`Annulé : ${ch.length} objet${ch.length > 1 ? "s" : ""}`);
    } else undoStack.current.push(ch);
    setHist((h) => h + 1);
  };
  const redo = async () => {
    const ch = redoStack.current.pop();
    if (!ch) return;
    if (await write(ch.map((x) => x.after ?? { ...x.before!, deleted: true }))) undoStack.current.push(ch);
    else redoStack.current.push(ch);
    setHist((h) => h + 1);
  };

  const newId = () => `${c.id}:spot:${uid()}`;
  const alloc = () => codeAllocator(spots.map((s) => s.code), numbering);
  const nextSort = () => spots.reduce((m, s) => Math.max(m, s.sort_key ?? 0), 0) + 1;
  const update = (fn: (s: Spot) => Spot, list: Spot[] = selected) => commit(list.map((s) => ({ before: s, after: fn(s) })));

  /* ---------- carte ---------- */
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const handles = useRef<L.LayerGroup | null>(null);
  const shapes = useRef(new Map<string, L.Polyline>());
  const [ready, setReady] = useState(false);
  const onMapClick = useRef<(p: LatLng) => void>(() => undefined);
  const onMapDbl = useRef<() => void>(() => undefined);
  const onSpotClick = useRef<(s: Spot, shift: boolean) => void>(() => undefined);
  const spotsRef = useRef(spots);
  spotsRef.current = spots;

  const fit = () => {
    const bb = boundsOf(spots);
    if (bb) mapRef.current?.fitBounds(bb, { padding: [30, 30], maxZoom: 20 });
  };
  const flyTo = (s: Spot) => mapRef.current?.flyTo([s.center[0], s.center[1]], Math.max(mapRef.current.getZoom(), 20), { duration: 0.5 });

  /** Alignement automatique d'une place posée seule : place voisine (< 10 m), sinon tronçon (< 15 m). */
  const autoHeading = (p: LatLng): { heading: number; orientation: Orientation } => {
    let best: Spot | null = null;
    let bd = 10;
    for (const s of spots) {
      if (isSection(s)) continue;
      const d = distance(s.center, p);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    if (best) return { heading: best.heading, orientation: best.orientation };
    const o = ORIENTATIONS.find((x) => x.id === orientation)!;
    for (const t of troncons) {
      const n = nearestOnLine(p, t.geom.coordinates);
      if (n.dist < 15) return { heading: (n.segBearing + o.angle + 360) % 360, orientation };
    }
    return { heading: o.angle, orientation };
  };

  onMapClick.current = (p) => {
    if (tool === "select") return setSel([]);
    if (!editable) return;
    if (tool === "place") {
      const h = autoHeading(p);
      const s = makePlace({ id: newId(), campaign_id: c.id, code: alloc()("place"), center: p, heading: h.heading, orientation: h.orientation, regulation: newReg, extra: { sort_key: nextSort() } });
      void commit([{ before: null, after: s }]).then((ok) => ok && setSel([s.id]));
    } else if (tool === "row") setDraft((d) => (d.length >= 2 ? [p] : [...d, p]));
    else if (tool === "section") setDraft((d) => [...d, p]);
  };
  onMapDbl.current = () => {
    if (tool === "section") finishSection();
  };
  onSpotClick.current = (s, shift) => {
    setSel((cur) => {
      if (!shift) return cur.length === 1 && cur[0] === s.id ? [] : [s.id];
      return cur.includes(s.id) ? cur.filter((x) => x !== s.id) : [...cur, s.id];
    });
  };

  // outils : double-clic réservé au tracé des sections, glisser désactivé pour le lasso
  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m) return;
    setDraft([]);
    if (tool === "section") m.doubleClickZoom.disable();
    else m.doubleClickZoom.enable();
    if (tool !== "lasso") return;
    m.dragging.disable();
    let pts: LatLng[] | null = null;
    let line: L.Polyline | null = null;
    const down = (e: L.LeafletMouseEvent) => {
      pts = [[e.latlng.lat, e.latlng.lng]];
      line = L.polyline(pts, { color: "#111111", weight: 1.5, dashArray: "4 4", interactive: false }).addTo(m);
    };
    const move = (e: L.LeafletMouseEvent) => {
      if (!pts) return;
      pts.push([e.latlng.lat, e.latlng.lng]);
      line?.setLatLngs(pts);
    };
    const up = (e: L.LeafletMouseEvent) => {
      if (!pts) return;
      if (pts.length > 2) {
        const poly = { type: "Polygon" as const, coordinates: [[...pts, pts[0]].map(ll2lnglat)] };
        const hit = spotsRef.current.filter((s) => pointInPolygon(s.center, poly)).map((s) => s.id);
        setSel((cur) => (e.originalEvent.shiftKey ? [...new Set([...cur, ...hit])] : hit));
      }
      line?.remove();
      pts = null;
      line = null;
    };
    m.on("mousedown", down);
    m.on("mousemove", move);
    m.on("mouseup", up);
    return () => {
      m.off("mousedown", down);
      m.off("mousemove", move);
      m.off("mouseup", up);
      line?.remove();
      m.dragging.enable();
    };
  }, [ready, tool]);

  // couche principale : tronçons, places, brouillon
  useEffect(() => {
    const g = layer.current;
    if (!ready || !g) return;
    g.clearLayers();
    shapes.current.clear();
    for (const t of troncons) {
      L.polyline(toLatLngs(t.geom), t.masque ? { color: "#f47230", weight: 4, dashArray: "6 6", opacity: 0.95, interactive: false } : { color: "#5d6360", weight: 7, opacity: 0.18, interactive: false }).addTo(g);
    }
    const labels = zoom >= 19 || (zoom >= 18 && spots.length <= 250);
    for (const s of spots) {
      const isSel = selSet.has(s.id);
      const style = colorBy === "reglementation" ? regulationStyle(s, isSel) : verificationStyle(s, isSel);
      const shape = spotShape(s, { ...style, interactive: tool === "select", bubblingMouseEvents: false }) as L.Polyline;
      if (labels) {
        const dims = showDims ? (isSection(s) ? `<br>${fr(s.length_m, 1)} m · ${spotCapacity(s)} pl.` : `<br>${fr(s.length_m, 2)}×${fr(s.width_m, 2)}`) : "";
        shape.bindTooltip(`${s.code}${s.occluded ? " ◐" : ""}${dims}`, { permanent: true, direction: "center", className: "spot-label" });
      } else shape.bindTooltip(spotTooltip(s) + (s.occluded ? "<br>◐ masque aérien" : "") + (s.source === "ia" ? `<br>IA ${Math.round((s.confidence ?? 0) * 100)} %` : ""));
      shape.on("click", (e) => onSpotClick.current(s, (e as L.LeafletMouseEvent).originalEvent.shiftKey));
      shape.addTo(g);
      shapes.current.set(s.id, shape);
    }
    if (gps) {
      L.circle(gps.p, { radius: gps.acc, color: "#257de0", weight: 1, fillOpacity: 0.08, interactive: false }).addTo(g);
      L.circleMarker(gps.p, { radius: 6, color: "#ffffff", weight: 2, fillColor: "#257de0", fillOpacity: 1, interactive: false }).addTo(g);
    }
    // brouillons
    if (tool === "row" && draft.length) {
      draft.forEach((p) => L.circleMarker(p, { radius: 5, color: "#257de0", weight: 2, fillOpacity: 1, interactive: false }).addTo(g));
      if (draft.length === 2) {
        const dims = DIMENSIONS[orientation];
        const slots = rowSlots(draft[0], draft[1], orientation, rowMode === "count" ? { count } : { pitch });
        L.polyline(draft, { color: "#257de0", weight: 1, dashArray: "2 4", interactive: false }).addTo(g);
        for (const sl of slots) L.polygon(toLatLngs(rectangle(sl.center, sl.heading, dims.length, dims.width)), { color: "#ffffff", weight: 1.5, dashArray: "3 3", fillColor: "#257de0", fillOpacity: 0.4, interactive: false }).addTo(g);
      }
    }
    if (tool === "section" && draft.length) {
      L.polyline(draft, { color: "#257de0", weight: 6, opacity: 0.8, interactive: false }).addTo(g);
      draft.forEach((p) => L.circleMarker(p, { radius: 4, color: "#ffffff", weight: 2, fillColor: "#257de0", fillOpacity: 1, interactive: false }).addTo(g));
    }
  }, [ready, spots, troncons, selSet, colorBy, showDims, zoom, tool, draft, orientation, rowMode, count, pitch, gps]);

  // poignées de manipulation directe (US-10) : déplacer, pivoter, modifier le tracé d'une section
  useEffect(() => {
    const g = handles.current;
    if (!ready || !g) return;
    g.clearLayers();
    if (tool !== "select" || !editable || !selected.length) return;
    const live = (list: Spot[]) => list.forEach((s) => shapes.current.get(s.id)?.setLatLngs(toLatLngs(s.geom)));
    const pivot: LatLng = selected.length === 1 ? selected[0].center : centroid({ type: "LineString", coordinates: selected.map((s) => ll2lnglat(s.center)) });
    const move = L.marker(pivot, { draggable: true, icon: handleIcon("✥", "Déplacer"), zIndexOffset: 1000 });
    const delta = (e: L.LeafletEvent) => {
      const ll = (e.target as L.Marker).getLatLng();
      return [ll.lat - pivot[0], ll.lng - pivot[1]] as const;
    };
    move.on("drag", (e) => live(selected.map((s) => translateSpot(s, ...delta(e)))));
    move.on("dragend", (e) => {
      const [dLat, dLng] = delta(e);
      void commit(selected.map((s) => ({ before: s, after: translateSpot(s, dLat, dLng) })));
    });
    move.addTo(g);
    const first = selected[0];
    const reach = selected.length === 1 ? (isSection(first) ? 4 : first.length_m / 2 + 1.8) : 8;
    const h0 = selected.length === 1 ? first.heading : 0;
    const rotPos = (h: number) => L.latLng(...destination(pivot, h, reach));
    const rot = L.marker(rotPos(h0), { draggable: true, icon: handleIcon("↻", "Pivoter"), zIndexOffset: 1000 });
    const angle = (e: L.LeafletEvent) => {
      const ll = (e.target as L.Marker).getLatLng();
      return bearing(pivot, [ll.lat, ll.lng]) - h0;
    };
    const turned = (d: number) => selected.map((s) => rotateSpot(s, d, selected.length === 1 ? s.center : pivot));
    rot.on("drag", (e) => live(turned(angle(e))));
    rot.on("dragend", (e) => {
      const d = Math.round(angle(e) * 10) / 10;
      void commit(selected.map((s, i) => ({ before: s, after: turned(d)[i] })));
    });
    rot.addTo(g);
    if (selected.length === 1 && first.geom.type === "LineString") {
      const coords = first.geom.coordinates;
      coords.forEach((c0, k) => {
        const v = L.marker(lnglat2ll(c0), { draggable: true, icon: handleIcon("•", "Sommet"), zIndexOffset: 900 });
        const reshaped = (e: L.LeafletEvent) => {
          const ll = (e.target as L.Marker).getLatLng();
          return withSectionGeom(first, coords.map((x, j) => (j === k ? [ll.lng, ll.lat] : x)));
        };
        v.on("drag", (e) => live([reshaped(e)]));
        v.on("dragend", (e) => void commit([{ before: first, after: reshaped(e) }]));
        v.addTo(g);
      });
    }
  }, [ready, selected, tool, editable]);

  /* ---------- opérations ---------- */
  const createRow = async () => {
    if (draft.length < 2) return;
    const slots = rowSlots(draft[0], draft[1], orientation, rowMode === "count" ? { count } : { pitch });
    const a = alloc();
    const rowId = uid();
    let k = nextSort();
    const created = slots.map((sl) =>
      makePlace({ id: newId(), campaign_id: c.id, code: a("place"), center: sl.center, heading: sl.heading, orientation, regulation: newReg, extra: { row_id: rowId, sort_key: k++ } }),
    );
    if (await commit(created.map((s) => ({ before: null, after: s })))) {
      setSel(created.map((s) => s.id));
      setDraft([]);
      toast.show(`${created.length} places créées (${created[0].code} à ${created[created.length - 1].code})`);
    }
  };
  function finishSection() {
    if (draft.length < 2) return toast.show("Tracez au moins deux sommets.");
    const override = sectionCap.trim() ? Math.round(Number(sectionCap)) : null;
    const s = makeSection({ id: newId(), campaign_id: c.id, code: alloc()("section_non_materialisee"), points: draft, regulation: newReg, capacityOverride: override, extra: { sort_key: nextSort() } });
    if (!(spotCapacity(s) > 0)) return toast.show(`Section de ${fmtM(s.length_m)} : capacité nulle. Saisissez une capacité retenue (> 0).`);
    void commit([{ before: null, after: s }]).then((ok) => {
      if (!ok) return;
      setSel([s.id]);
      setDraft([]);
      setSectionCap("");
    });
  }
  const removeSelected = async () => {
    if (!selected.length) return;
    const n = selected.length;
    if (await commit(selected.map((s) => ({ before: s, after: null })))) {
      setSel([]);
      toast.show(`${n} objet${n > 1 ? "s" : ""} supprimé${n > 1 ? "s" : ""} — Ctrl+Z pour annuler`);
    }
  };
  const rotateSel = (d: number) => update((s) => rotateSpot(s, d));
  const nudge = (north: number, east: number) => update((s) => nudgeSpot(s, north, east));

  // raccourcis clavier
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable=true]")) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z" && !e.shiftKey) {
        e.preventDefault();
        void undo();
      } else if (mod && (k === "y" || (k === "z" && e.shiftKey))) {
        e.preventDefault();
        void redo();
      } else if (mod && k === "a" && tab === "edition") {
        e.preventDefault();
        setSel(spots.map((s) => s.id));
      } else if (!editable) return;
      else if ((e.key === "Delete" || e.key === "Backspace") && sel.length) {
        e.preventDefault();
        void removeSelected();
      } else if (e.key === "Escape") {
        if (draft.length) setDraft([]);
        else setSel([]);
      } else if (e.key === "Enter" && tool === "section") finishSection();
      else if (e.key === "Enter" && tool === "row" && draft.length === 2) void createRow();
      else if (e.key.startsWith("Arrow") && sel.length) {
        e.preventDefault();
        const st = e.shiftKey ? 1 : 0.2;
        nudge(e.key === "ArrowUp" ? st : e.key === "ArrowDown" ? -st : 0, e.key === "ArrowRight" ? st : e.key === "ArrowLeft" ? -st : 0);
      } else if ((e.key === "+" || e.key === "=") && sel.length) rotateSel(e.altKey ? 1 : 5);
      else if (e.key === "-" && sel.length) rotateSel(e.altKey ? -1 : -5);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ---------- légende et compteurs par catégorie (US-13) ---------- */
  const stats = useMemo(() => {
    const reg = new Map<Regulation, { n: number; cap: number }>();
    const ver = new Map<VerifCat, number>();
    let places = 0;
    let sections = 0;
    let cap = 0;
    let legal = 0;
    for (const s of spots) {
      const r = reg.get(s.regulation) ?? { n: 0, cap: 0 };
      r.n++;
      r.cap += spotCapacity(s);
      reg.set(s.regulation, r);
      ver.set(verifCat(s), (ver.get(verifCat(s)) ?? 0) + 1);
      if (isSection(s)) sections++;
      else places++;
      cap += spotCapacity(s);
      if (isPublicLegal(s.regulation)) legal += spotCapacity(s);
    }
    return { reg, ver, places, sections, cap, legal, terrain: spots.filter((s) => s.verification === "verifie_terrain").length, masked: spots.filter((s) => s.occluded).length };
  }, [spots]);

  const ops: InvOps = {
    commit,
    newId,
    alloc,
    select: (ids) => {
      setSel(ids);
      setTool("select");
    },
    flyTo,
    map: () => mapRef.current,
    toast: (m) => toast.show(m),
    gps,
    setGps,
    fit,
  };

  const scaleDen = Math.round(((156543.03392 * Math.cos((c.center[0] * Math.PI) / 180)) / 2 ** zoom) / 0.00028);
  const activeTool = TOOLS.find((t) => t.id === tool)!;

  return (
    <div className="split-map">
      <div className="panel">
        <div className="row between">
          <h1 style={{ margin: 0, fontSize: "1.2rem" }}>Inventaire</h1>
          <div className="row" style={{ gap: 4 }}>
            <button className="small" onClick={() => void undo()} disabled={!undoStack.current.length} title="Annuler (Ctrl+Z)">
              ↶ Annuler
            </button>
            <button className="small" onClick={() => void redo()} disabled={!redoStack.current.length} title="Rétablir (Ctrl+Y)">
              ↷ Rétablir
            </button>
          </div>
        </div>
        <div className="tiny">
          {stats.places} places · {stats.sections} sections · capacité {stats.cap} véh. (dont {stats.legal} licites banalisées) · {stats.terrain} vérifiées sur terrain
          {stats.masked ? ` · ${stats.masked} sous masque aérien` : ""}
        </div>
        {c.locked && <div className="notice">🔒 Campagne verrouillée : inventaire en lecture seule.</div>}
        <Tabs
          tabs={[
            { id: "edition", label: "Édition" },
            { id: "carnet", label: "Carnet de terrain" },
            { id: "sig", label: "SIG et IA" },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === "edition" && (
          <>
            <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }} className="col">
              <div className="seg" role="toolbar" aria-label="Outils">
                {TOOLS.map((t) => (
                  <button key={t.id} className={tool === t.id ? "active" : ""} onClick={() => setTool(t.id)}>
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="tiny">{activeTool.hint}</div>
              {(tool === "place" || tool === "row" || tool === "section") && (
                <div className="card col" style={{ gap: "0.45rem", padding: "0.6rem" }}>
                  <label className="field">
                    Réglementation des nouveaux objets
                    <RegSelect value={newReg} onChange={setNewReg} />
                  </label>
                  {tool !== "section" && (
                    <label className="field">
                      Implantation
                      <select
                        value={orientation}
                        onChange={(e) => {
                          const o = e.target.value as Orientation;
                          setOrientation(o);
                          setPitch(ORIENTATIONS.find((x) => x.id === o)!.pitch);
                        }}
                      >
                        {ORIENTATIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label} — {fr(DIMENSIONS[o.id].length, 2)} × {fr(DIMENSIONS[o.id].width, 2)} m
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {tool === "row" && (
                    <>
                      <div className="row">
                        <div className="seg">
                          <button className={rowMode === "pitch" ? "active" : ""} onClick={() => setRowMode("pitch")}>
                            Pas
                          </button>
                          <button className={rowMode === "count" ? "active" : ""} onClick={() => setRowMode("count")}>
                            Nombre
                          </button>
                        </div>
                        {rowMode === "pitch" ? (
                          <label className="row tiny">
                            <input type="number" min={1} step={0.1} value={pitch} onChange={(e) => setPitch(Number(e.target.value))} style={{ width: "5rem" }} /> m entre centres
                          </label>
                        ) : (
                          <label className="row tiny">
                            <input type="number" min={1} max={80} value={count} onChange={(e) => setCount(Number(e.target.value))} style={{ width: "5rem" }} /> places
                          </label>
                        )}
                      </div>
                      {draft.length === 2 ? (
                        <div className="row between">
                          <span className="tiny">
                            {rowSlots(draft[0], draft[1], orientation, rowMode === "count" ? { count } : { pitch }).length} places sur {fmtM(distance(draft[0], draft[1]))}
                          </span>
                          <span className="row" style={{ gap: 4 }}>
                            <button className="primary small" onClick={() => void createRow()}>
                              Créer la rangée
                            </button>
                            <button className="small" onClick={() => setDraft([])}>
                              Annuler
                            </button>
                          </span>
                        </div>
                      ) : (
                        <div className="tiny muted">{draft.length ? "Cliquez la fin de la rangée." : "Cliquez le début de la rangée."}</div>
                      )}
                    </>
                  )}
                  {tool === "section" && (
                    <>
                      {draft.length >= 2 ? (
                        <SectionDraftInfo points={draft} />
                      ) : (
                        <div className="tiny muted">Ratio CERTU : 5,00 m par véhicule en créneau, arrondi à l'entier inférieur.</div>
                      )}
                      <label className="row tiny">
                        Capacité retenue (si bateaux, potelets…)
                        <input type="number" min={1} value={sectionCap} onChange={(e) => setSectionCap(e.target.value)} style={{ width: "5rem" }} placeholder="auto" />
                      </label>
                      {draft.length >= 2 && (
                        <div className="row" style={{ gap: 4 }}>
                          <button className="primary small" onClick={finishSection}>
                            Terminer la section
                          </button>
                          <button className="small" onClick={() => setDraft((d) => d.slice(0, -1))}>
                            Retirer le dernier sommet
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </fieldset>
            <div className="row">
              <select
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) return;
                  setTool("select");
                  setSel(id === "*" ? spots.map((s) => s.id) : spots.filter((s) => (id === "-" ? !s.troncon_id : s.troncon_id === id)).map((s) => s.id));
                }}
                aria-label="Sélection par tronçon"
              >
                <option value="">Sélectionner…</option>
                <option value="*">Tout l'inventaire (Ctrl+A)</option>
                {troncons.map((t) => (
                  <option key={t.id} value={t.id}>
                    Tronçon {t.code} — {t.street}
                  </option>
                ))}
                <option value="-">Objets hors tronçon</option>
              </select>
              {sel.length > 0 && (
                <button className="small ghost" onClick={() => setSel([])}>
                  Vider la sélection ({sel.length})
                </button>
              )}
            </div>
            {selected.length === 1 && <SpotProps s={selected[0]} spots={spots} b={b} editable={editable} update={update} toast={toast.show} onDuplicate={(n, p) => {
              const s = selected[0];
              const a = alloc();
              const copies = duplicateSeries(s, n, p, () => ({ id: newId(), code: a("place") }));
              void commit(copies.map((x) => ({ before: null, after: x }))).then((ok) => ok && setSel([s.id, ...copies.map((x) => x.id)]));
            }} />}
            {selected.length > 1 && <BulkProps list={selected} b={b} editable={editable} update={update} />}
            {selected.length > 0 && editable && (
              <div className="row" style={{ gap: 4 }}>
                <button className="small" onClick={() => rotateSel(-5)} title="Touche −">
                  ↺ −5°
                </button>
                <button className="small" onClick={() => rotateSel(5)} title="Touche +">
                  ↻ +5°
                </button>
                <button className="small" onClick={() => rotateSel(90)}>
                  ⟳ 90°
                </button>
                <button className="small danger" onClick={() => void removeSelected()} title="Suppr">
                  Supprimer ({selected.length})
                </button>
              </div>
            )}
            <NumberingBox
              cfg={numbering}
              editable={editable}
              hasObs={hasObs}
              selCount={sel.length}
              onApply={async (cfg, scope, order) => {
                const list = scope === "selection" ? selected : spots;
                if (!list.length) return;
                const ordered = order === "clic" ? list : orderForNumbering(list, troncons);
                const ids = new Set(list.map((s) => s.id));
                const { codes, skipped } = renumber(ordered, spots.filter((s) => !ids.has(s.id)), cfg);
                const base = scope === "selection" ? Math.min(...list.map((s) => s.sort_key ?? 0)) : 0;
                const ok = await commit(ordered.map((s, i) => ({ before: s, after: { ...s, code: codes.get(s.id)!, sort_key: base + i } })));
                if (ok) {
                  await put("campaigns", { ...c, numbering: cfg });
                  toast.show(`${ordered.length} objets renumérotés${skipped ? ` (${skipped} numéros déjà pris sautés)` : ""}`);
                }
              }}
            />
          </>
        )}
        {tab === "carnet" && <FieldNotebook b={b} spots={spots} troncons={troncons} editable={editable} ops={ops} selected={selected} />}
        {tab === "sig" && <SigPanel b={b} spots={spots} troncons={troncons} editable={editable} ops={ops} />}
        {toast.node}
      </div>
      <div className="mapbox">
        <MapView
          center={c.center}
          zoom={c.zoom}
          onReady={(m) => {
            mapRef.current = m;
            layer.current = L.layerGroup().addTo(m);
            handles.current = L.layerGroup().addTo(m);
            m.on("click", (e) => onMapClick.current([e.latlng.lat, e.latlng.lng]));
            m.on("dblclick", () => onMapDbl.current());
            m.on("zoomend", () => setZoom(m.getZoom()));
            setReady(true);
            setTimeout(() => {
              const bb = boundsOf(spotsRef.current);
              if (bb) m.fitBounds(bb, { padding: [30, 30], maxZoom: 20 });
            }, 50);
          }}
        >
          <div className="map-toolbar">
            <button className="small" onClick={fit}>
              Recentrer
            </button>
            <div className="seg" style={{ boxShadow: "var(--shadow)" }}>
              <button className={colorBy === "reglementation" ? "active" : ""} onClick={() => setColorBy("reglementation")}>
                Réglementation
              </button>
              <button className={colorBy === "verification" ? "active" : ""} onClick={() => setColorBy("verification")}>
                Vérification
              </button>
            </div>
            <label className="btn small" style={{ boxShadow: "var(--shadow)" }}>
              <input type="checkbox" checked={showDims} onChange={(e) => setShowDims(e.target.checked)} /> Cotes
            </label>
            <span className="badge solid" title="Échelle d'affichage (pixel standard de 0,28 mm)">
              1:{scaleDen.toLocaleString("fr-FR")}
            </span>
            {tool !== "select" && editable && <span className="badge solid">{activeTool.label} : {activeTool.hint.split(" ;")[0].split(", puis")[0]}</span>}
          </div>
          <div className="map-legend" aria-label="Légende">
            {colorBy === "reglementation" ? (
              <>
                <strong className="tiny">Réglementation · objets / capacité</strong>
                {REG_FAMILIES.map((f) => {
                  const regs = REGULATIONS.filter((r) => r.family === f.id && stats.reg.has(r.id));
                  if (!regs.length) return null;
                  return regs.map((r) => {
                    const st = stats.reg.get(r.id)!;
                    return (
                      <button key={r.id} className="item ghost" style={{ width: "100%", padding: "1px 2px", justifyContent: "flex-start" }} onClick={() => ops.select(spots.filter((s) => s.regulation === r.id).map((s) => s.id))} title="Sélectionner cette catégorie">
                        <span style={{ width: 14, height: 10, borderRadius: 2, background: FAMILY_COLOR[f.id], opacity: f.id === "interdit" ? 0.5 : 0.85, flex: "none", outline: f.id === "interdit" ? "1px dashed #555" : undefined }} />
                        <span style={{ flex: 1, textAlign: "left" }}>
                          <strong>{r.code}</strong> {r.label}
                        </span>
                        <span className="num">
                          {st.n} / {st.cap}
                        </span>
                      </button>
                    );
                  });
                })}
                <div className="tiny" style={{ marginTop: 3 }}>
                  Pointillés : à vérifier · ◐ masque aérien
                </div>
              </>
            ) : (
              <>
                <strong className="tiny">Vérification du pré-inventaire</strong>
                {(Object.keys(VERIF_STYLE) as VerifCat[]).map((k) => (
                  <div key={k} className="item">
                    <span style={{ width: 14, height: 10, borderRadius: 2, background: VERIF_STYLE[k].color, flex: "none", outline: VERIF_STYLE[k].dash ? "1px dashed #555" : undefined }} />
                    <span style={{ flex: 1 }}>
                      {VERIF_STYLE[k].icon} {VERIF_STYLE[k].label}
                    </span>
                    <span className="num">{stats.ver.get(k) ?? 0}</span>
                  </div>
                ))}
                <div className="tiny" style={{ marginTop: 3 }}>
                  Tronçons en pointillés orange : masque aérien (canopée, ombre)
                </div>
              </>
            )}
          </div>
        </MapView>
      </div>
    </div>
  );
}

function SectionDraftInfo({ points }: { points: LatLng[] }) {
  const len = lineLength({ type: "LineString", coordinates: points.map(ll2lnglat) });
  return (
    <div className="tiny">
      Longueur {fmtM(len)} → capacité théorique <strong>{sectionCapacity(len)}</strong> véhicule{sectionCapacity(len) > 1 ? "s" : ""} (⌊{fr(len, 1)} / 5,00⌋)
    </div>
  );
}

function SpotProps({
  s,
  spots,
  b,
  editable,
  update,
  toast,
  onDuplicate,
}: {
  s: Spot;
  spots: Spot[];
  b: ReturnType<typeof useCampaign>;
  editable: boolean;
  update: (fn: (s: Spot) => Spot, list?: Spot[]) => Promise<boolean>;
  toast: (m: string) => void;
  onDuplicate: (n: number, pitch: number) => void;
}) {
  const [dupN, setDupN] = useState(3);
  const [dupPitch, setDupPitch] = useState(ORIENTATIONS.find((o) => o.id === s.orientation)?.pitch ?? 5);
  const set = (p: Partial<Spot>) => update((x) => ({ ...x, ...p }), [s]);
  const section = isSection(s);
  const reg = regulationOf(s.regulation);
  const theo = section ? sectionCapacity(s.length_m) : 1;
  return (
    <fieldset disabled={!editable} className="card col" style={{ gap: "0.45rem", padding: "0.6rem", margin: 0 }}>
      <div className="row between">
        <strong>
          {section ? "Section sans marquage" : "Place"} {s.code}
        </strong>
        <span className="tiny">
          {reg.code} · {s.source === "ia" ? `IA ${Math.round((s.confidence ?? 0) * 100)} %` : s.source}
        </span>
      </div>
      <div className="form-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <label className="field">
          Code (unique)
          <LazyInput
            value={s.code}
            onCommit={(v) => {
              const code = v.trim().toUpperCase();
              if (!code || code === s.code) return;
              if (spots.some((o) => o.id !== s.id && o.code === code)) return toast(`Le code ${code} est déjà attribué : chaque objet garde un identifiant unique.`);
              void set({ code });
            }}
          />
        </label>
        <label className="field">
          Vérification
          <select value={s.verification} onChange={(e) => void set({ verification: e.target.value as Verification })}>
            {VERIFICATIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field" style={{ gridColumn: "1 / -1" }}>
          Réglementation
          <RegSelect value={s.regulation} onChange={(r) => void set({ regulation: r })} />
        </label>
        {!section && (
          <label className="field">
            Implantation
            <select
              value={s.orientation}
              onChange={(e) => {
                const o = e.target.value as Orientation;
                const ang = ORIENTATIONS.find((x) => x.id === o)!.angle;
                void update((x) => resizePlace(setHeading({ ...x, orientation: o }, seriesAxis(x) + ang), DIMENSIONS[o].length, DIMENSIONS[o].width), [s]);
              }}
            >
              {ORIENTATIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          Azimut (°)
          <LazyInput value={String(Math.round(s.heading * 10) / 10)} inputMode="decimal" onCommit={(v) => Number.isFinite(Number(v)) && void update((x) => setHeading(x, Number(v)), [s])} />
        </label>
        {!section ? (
          <>
            <label className="field">
              Longueur (m)
              <LazyInput value={String(s.length_m)} inputMode="decimal" onCommit={(v) => Number(v.replace(",", ".")) > 0 && void update((x) => resizePlace(x, Number(v.replace(",", ".")), x.width_m), [s])} />
            </label>
            <label className="field">
              Largeur (m)
              <LazyInput value={String(s.width_m)} inputMode="decimal" onCommit={(v) => Number(v.replace(",", ".")) > 0 && void update((x) => resizePlace(x, x.length_m, Number(v.replace(",", "."))), [s])} />
            </label>
          </>
        ) : (
          <>
            <div className="field">
              Longueur tracée
              <span className="num">
                {fmtM(s.length_m)} → {theo} pl. théoriques
              </span>
            </div>
            <label className="field">
              Capacité retenue (&gt; 0)
              <LazyInput
                value={s.capacity_override != null ? String(s.capacity_override) : ""}
                placeholder={String(theo)}
                inputMode="numeric"
                onCommit={(v) => {
                  if (!v.trim()) {
                    if (theo <= 0) return toast("Capacité obligatoire : la section mesure moins de 5 m.");
                    return void set({ capacity_override: null });
                  }
                  const n = Math.round(Number(v));
                  if (!(n > 0)) return toast("La capacité d'une section doit être supérieure à 0.");
                  void set({ capacity_override: n });
                }}
              />
            </label>
          </>
        )}
        <label className="field">
          Tronçon
          <select value={s.troncon_id ?? ""} onChange={(e) => {
            const t = b.troncons.find((x) => x.id === e.target.value);
            void set({ troncon_id: t?.id ?? null, street: s.street ?? t?.street ?? null, sector_id: t?.sector_id ?? s.sector_id ?? null });
          }}>
            <option value="">—</option>
            {b.troncons.filter((t) => !t.deleted).map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} — {t.street}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Côté
          <select value={s.side ?? ""} onChange={(e) => void set({ side: (e.target.value || null) as Spot["side"] })}>
            <option value="">—</option>
            <option value="pair">Pair</option>
            <option value="impair">Impair</option>
            <option value="terre_plein">Terre-plein</option>
          </select>
        </label>
        <label className="field" style={{ gridColumn: "1 / -1" }}>
          Rue
          <LazyInput value={s.street ?? ""} onCommit={(v) => void set({ street: v || null })} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={!!s.occluded} onChange={(e) => void set({ occluded: e.target.checked, verification: e.target.checked && s.verification === "valide" ? "a_verifier" : s.verification })} /> Masquée sur l'orthophoto (canopée, ombre) — à vérifier sur place
      </label>
      <div className="row" style={{ gap: "0.2rem 0.7rem" }}>
        {EQUIPMENT.map((q) => (
          <label key={q.id} className="check tiny">
            <input type="checkbox" checked={!!s.equipment?.[q.id]} onChange={(e) => void set({ equipment: { ...s.equipment, [q.id]: e.target.checked } })} /> {q.label}
          </label>
        ))}
      </div>
      <label className="field">
        Notes
        <LazyInput value={s.notes ?? ""} onCommit={(v) => void set({ notes: v })} />
      </label>
      {!section && (
        <div className="row tiny">
          Dupliquer en série
          <input type="number" min={1} max={50} value={dupN} onChange={(e) => setDupN(Number(e.target.value))} style={{ width: "4rem" }} /> ×, pas
          <input type="number" min={1} step={0.1} value={dupPitch} onChange={(e) => setDupPitch(Number(e.target.value))} style={{ width: "4.5rem" }} /> m
          <button className="small" onClick={() => dupN > 0 && dupPitch > 0 && onDuplicate(Math.round(dupN), dupPitch)}>
            Dupliquer
          </button>
        </div>
      )}
    </fieldset>
  );
}

function BulkProps({ list, b, editable, update }: { list: Spot[]; b: ReturnType<typeof useCampaign>; editable: boolean; update: (fn: (s: Spot) => Spot, list?: Spot[]) => Promise<boolean> }) {
  const same = <K extends keyof Spot>(k: K) => (list.every((s) => s[k] === list[0][k]) ? list[0][k] : undefined);
  const reg = same("regulation");
  const ver = same("verification");
  const places = list.filter((s) => !isSection(s));
  const cap = list.reduce((m, s) => m + spotCapacity(s), 0);
  return (
    <fieldset disabled={!editable} className="card col" style={{ gap: "0.45rem", padding: "0.6rem", margin: 0 }}>
      <strong>
        {list.length} objets sélectionnés · capacité {cap}
      </strong>
      <label className="field">
        Réglementation (en masse)
        <RegSelect value={reg ?? ""} mixed={!reg} onChange={(r) => void update((s) => ({ ...s, regulation: r }), list)} />
      </label>
      <div className="form-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <label className="field">
          Vérification
          <select value={ver ?? ""} onChange={(e) => e.target.value && void update((s) => ({ ...s, verification: e.target.value as Verification }), list)}>
            {!ver && <option value="">— multiples —</option>}
            {VERIFICATIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Tronçon
          <select
            value={same("troncon_id") ?? ""}
            onChange={(e) => {
              const t = b.troncons.find((x) => x.id === e.target.value);
              void update((s) => ({ ...s, troncon_id: t?.id ?? null, street: s.street ?? t?.street ?? null, sector_id: t?.sector_id ?? s.sector_id ?? null }), list);
            }}
          >
            <option value="">—</option>
            {b.troncons.filter((t) => !t.deleted).map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} — {t.street}
              </option>
            ))}
          </select>
        </label>
        {places.length > 0 && (
          <label className="field">
            Implantation ({places.length} places)
            <select
              value={places.every((s) => s.orientation === places[0].orientation) ? places[0].orientation : ""}
              onChange={(e) => {
                const o = e.target.value as Orientation;
                if (!o) return;
                const ang = ORIENTATIONS.find((x) => x.id === o)!.angle;
                void update((x) => resizePlace(setHeading({ ...x, orientation: o }, seriesAxis(x) + ang), DIMENSIONS[o].length, DIMENSIONS[o].width), places);
              }}
            >
              <option value="">— multiples —</option>
              {ORIENTATIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          Côté
          <select value={same("side") ?? ""} onChange={(e) => void update((s) => ({ ...s, side: (e.target.value || null) as Spot["side"] }), list)}>
            <option value="">—</option>
            <option value="pair">Pair</option>
            <option value="impair">Impair</option>
            <option value="terre_plein">Terre-plein</option>
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={list.every((s) => s.occluded)} onChange={(e) => void update((s) => ({ ...s, occluded: e.target.checked }), list)} /> Masquées sur l'orthophoto
      </label>
    </fieldset>
  );
}

function NumberingBox({
  cfg,
  editable,
  hasObs,
  selCount,
  onApply,
}: {
  cfg: NumberingConfig;
  editable: boolean;
  hasObs: boolean;
  selCount: number;
  onApply: (cfg: NumberingConfig, scope: "selection" | "tout", order: "projection" | "clic") => Promise<void>;
}) {
  const [d, setD] = useState<NumberingConfig>(cfg);
  const [scope, setScope] = useState<"selection" | "tout">("tout");
  const [order, setOrder] = useState<"projection" | "clic">("projection");
  useEffect(() => setD(cfg), [cfg]);
  useEffect(() => setScope(selCount ? "selection" : "tout"), [selCount > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const ex = (n: number) => `${d.placePrefix}${String(n).padStart(Math.max(1, d.digits), "0")}`;
  const seqStart = d.parity === "pair" ? (d.start % 2 ? d.start + 1 : d.start) : d.parity === "impair" ? (d.start % 2 ? d.start : d.start + 1) : d.start;
  const step = d.parity !== "none" ? (d.step % 2 ? d.step + 1 : d.step) : d.step;
  return (
    <details className="card" style={{ padding: "0.6rem" }}>
      <summary>
        <strong>Numérotation séquentielle</strong> <span className="tiny">— ex. {ex(seqStart)}, {ex(seqStart + step)}, {ex(seqStart + 2 * step)}…</span>
      </summary>
      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: "0.5rem 0 0" }} className="col">
        <div className="form-grid" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
          <label className="field">
            Préfixe places
            <input value={d.placePrefix} onChange={(e) => setD({ ...d, placePrefix: e.target.value })} placeholder="P ou NAP-" />
          </label>
          <label className="field">
            Préfixe sections
            <input value={d.sectionPrefix} onChange={(e) => setD({ ...d, sectionPrefix: e.target.value })} />
          </label>
          <label className="field">
            Chiffres
            <input type="number" min={1} max={5} value={d.digits} onChange={(e) => setD({ ...d, digits: Number(e.target.value) })} />
          </label>
          <label className="field">
            Départ
            <input type="number" min={0} value={d.start} onChange={(e) => setD({ ...d, start: Number(e.target.value) })} />
          </label>
          <label className="field">
            Pas
            <input type="number" min={1} value={d.step} onChange={(e) => setD({ ...d, step: Number(e.target.value) })} />
          </label>
          <label className="field">
            Parité
            <select value={d.parity} onChange={(e) => setD({ ...d, parity: e.target.value as NumberingConfig["parity"] })}>
              <option value="none">Continue</option>
              <option value="pair">Pairs (côté pair)</option>
              <option value="impair">Impairs (côté impair)</option>
            </select>
          </label>
        </div>
        <div className="row">
          <div className="seg">
            <button className={scope === "tout" ? "active" : ""} onClick={() => setScope("tout")}>
              Tout
            </button>
            <button className={scope === "selection" ? "active" : ""} onClick={() => setScope("selection")} disabled={!selCount}>
              Sélection ({selCount})
            </button>
          </div>
          <div className="seg">
            <button className={order === "projection" ? "active" : ""} onClick={() => setOrder("projection")} title="Par tronçon, dans le sens de tracé de l'axe">
              Le long de l'axe
            </button>
            <button className={order === "clic" ? "active" : ""} onClick={() => setOrder("clic")} disabled={scope !== "selection"} title="Ordre de sélection au clic">
              Ordre de clic
            </button>
          </div>
        </div>
        {hasObs && <div className="notice warn tiny">! Des observations existent : les codes changeront dans les exports et la feuille de route.</div>}
        <button className="primary" onClick={() => void onApply(d, scope, scope === "selection" ? order : "projection")}>
          Renuméroter
        </button>
        <div className="tiny muted">Un numéro déjà porté par un objet hors du périmètre renuméroté est sauté : aucune collision d'identifiant n'est possible.</div>
      </fieldset>
    </details>
  );
}
