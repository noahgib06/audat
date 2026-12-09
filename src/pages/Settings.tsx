import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MapView } from "../components/MapView";
import { Empty, fmtTime, LazyInput, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { canWrite, importBundle, nowIso, put, uid } from "../db/store";
import { checkDates, fetchSchoolHolidays, ZONES, type Holiday } from "../lib/calendar";
import { ll2lnglat, polygonAreaHa, type LatLng } from "../lib/geo";
import { readGeoFile } from "../lib/importGeo";
import { ACTIVITY_CODES, CAMPAIGN_STATUS, CLIMATE_CODES, DENSITY_CODES, EVENT_KINDS, GENERATORS, ID_MODES, nextRound, nextRoundName, POSITION_CODES, PROTOCOLS } from "../lib/labels";
import { FRAGMENT_RULES } from "../lib/plate";
import { CERTU_SCHEDULE, DEFAULT_SCHEDULE, generatePasses, scheduleWarnings, STEP_OPTIONS } from "../lib/schedule";
import type { Campaign, CampaignBundle, CampaignEvent, Fiche, Polygon, ScheduleConfig } from "../types";
import { TYPOLOGIES } from "../lib/observatory";

/** Paramétrage de la campagne (US-01 à US-06, US-33). */
export default function Settings() {
  const b = useCampaign();
  const c = b.campaign;
  const toast = useToast();
  const editable = canWrite("campaigns") && !c.locked;
  const save = async (p: Partial<Campaign>) => {
    try {
      await put("campaigns", { ...c, ...p });
    } catch (e: any) {
      toast.show(e.message);
    }
  };
  return (
    <div className="page">
      <h1>Paramètres de la campagne</h1>
      <p className="muted">
        Identifiant d'étude <code>{c.study_id}</code>
        {c.parent_study_id ? (
          <>
            {" "}
            · réplique de <code>{c.parent_study_id}</code>
          </>
        ) : null}
        {c.locked ? " · 🔒 verrouillée (lecture seule)" : ""}
      </p>
      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }} className="col">
        <General c={c} save={save} />
        <Perimeter c={c} save={save} />
        <div className="cols-2" style={{ alignItems: "start" }}>
          <Protocols c={c} save={save} />
          <IdMode b={b} save={save} />
        </div>
        <FicheCard c={c} save={save} />
        <ScheduleCard b={b} save={save} />
        <Events c={c} save={save} />
      </fieldset>
      <CloneCard b={b} />
      {toast.node}
    </div>
  );
}

type Save = (p: Partial<Campaign>) => void;

function General({ c, save }: { c: Campaign; save: Save }) {
  const [zone, setZone] = useState<string>(() => localStorage.getItem("school_zone") ?? "Zone B");
  const [holidays, setHolidays] = useState<Holiday[] | null>(null);
  useEffect(() => {
    localStorage.setItem("school_zone", zone);
    const y = Number((c.date_start || "").slice(0, 4)) || new Date().getFullYear();
    let alive = true;
    fetchSchoolHolidays(zone, y).then(
      (h) => alive && setHolidays(h.length ? h : null),
      () => alive && setHolidays(null),
    );
    return () => {
      alive = false;
    };
  }, [zone, c.date_start]);
  const checks = useMemo(() => checkDates(c.date_start, c.date_end, holidays, zone), [c.date_start, c.date_end, holidays, zone]);
  return (
    <div className="card">
      <h2>Identité de l'étude</h2>
      <div className="form-grid">
        <label className="field">
          Nom de l'étude
          <LazyInput value={c.name} onCommit={(v) => save({ name: v })} />
        </label>
        <label className="field">
          Commune
          <LazyInput value={c.commune} onCommit={(v) => save({ commune: v })} />
        </label>
        <label className="field">
          Code INSEE
          <LazyInput value={c.insee} onCommit={(v) => save({ insee: v })} inputMode="numeric" />
        </label>
        <label className="field">
          Maîtrise d'ouvrage
          <LazyInput value={c.client} onCommit={(v) => save({ client: v })} placeholder="Collectivité commanditaire" />
        </label>
        <label className="field">
          Opérateur (bureau d'études, service)
          <LazyInput value={c.operator} onCommit={(v) => save({ operator: v })} />
        </label>
        <label className="field">
          Contact affiché aux riverains
          <LazyInput value={c.contact ?? ""} onCommit={(v) => save({ contact: v || null })} placeholder="Service mobilité, téléphone" />
        </label>
        <label className="field">
          Début de l'enquête
          <input type="date" value={c.date_start} onChange={(e) => save({ date_start: e.target.value, date_end: c.date_end < e.target.value ? e.target.value : c.date_end })} />
        </label>
        <label className="field">
          Fin de l'enquête
          <input type="date" value={c.date_end} min={c.date_start} onChange={(e) => save({ date_end: e.target.value })} />
        </label>
        <label className="field">
          Statut
          <select value={c.status} onChange={(e) => save({ status: e.target.value as Campaign["status"] })}>
            {CAMPAIGN_STATUS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Zone de vacances scolaires
          <select value={zone} onChange={(e) => setZone(e.target.value)}>
            {ZONES.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Conservation des observations
          <LazyInput value={c.retention ?? ""} onCommit={(v) => save({ retention: v || null })} placeholder="ex. supprimées 6 mois après le rendu" />
        </label>
      </div>
      <div className="col" style={{ gap: "0.3rem", marginTop: "0.6rem" }}>
        {checks.map((k, i) => (
          <div key={i} className={`notice ${k.level === "warning" ? "warn" : ""}`}>
            {k.level === "warning" ? "! " : "✓ "}
            {k.text}
          </div>
        ))}
        <div className="tiny">{holidays ? "Calendrier scolaire officiel (data.education.gouv.fr)." : "Calendrier scolaire embarqué (zone B 2025-2026) — connexion indisponible."}</div>
      </div>
    </div>
  );
}

function Perimeter({ c, save }: { c: Campaign; save: Save }) {
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const [drawing, setDrawing] = useState<LatLng[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const drawRef = useRef(drawing);
  drawRef.current = drawing;

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const onClick = (e: L.LeafletMouseEvent) => {
      if (drawRef.current) setDrawing([...drawRef.current, [e.latlng.lat, e.latlng.lng]]);
    };
    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [ready]);

  useEffect(() => {
    const g = layer.current;
    if (!ready || !g) return;
    g.clearLayers();
    if (c.perimeter && !drawing) {
      const ring = c.perimeter.coordinates[0].map(([x, y]) => [y, x] as [number, number]);
      L.polygon(ring, { color: "#0f4d45", weight: 2, fillOpacity: 0.08 }).addTo(g);
    }
    if (drawing?.length) {
      L.polyline(drawing, { color: "#257de0", weight: 2, dashArray: "4 4" }).addTo(g);
      drawing.forEach((p) => L.circleMarker(p, { radius: 4, color: "#257de0" }).addTo(g));
    }
  }, [ready, c.perimeter, drawing]);

  const finish = () => {
    if (!drawing || drawing.length < 3) return setErr("Au moins 3 sommets.");
    const ring = [...drawing.map(ll2lnglat), ll2lnglat(drawing[0])];
    const poly: Polygon = { type: "Polygon", coordinates: [ring] };
    save({ perimeter: poly, area_ha: polygonAreaHa(poly) });
    setDrawing(null);
    setErr(null);
  };
  const importFile = async (f: File) => {
    try {
      const { features } = await readGeoFile(f);
      const g = features.find((x) => x.geometry?.type === "Polygon" || x.geometry?.type === "MultiPolygon")?.geometry;
      if (!g) throw new Error("Aucun polygone dans le fichier.");
      const poly: Polygon = g.type === "Polygon" ? g : { type: "Polygon", coordinates: g.coordinates[0] };
      save({ perimeter: poly, area_ha: polygonAreaHa(poly) });
      const ring = poly.coordinates[0].map(([x, y]) => [y, x] as [number, number]);
      mapRef.current?.fitBounds(L.latLngBounds(ring), { padding: [20, 20] });
      setErr(null);
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <div className="card">
      <div className="row between">
        <h2 style={{ margin: 0 }}>Périmètre d'étude</h2>
        <div className="row">
          <span className="badge">{c.area_ha != null ? `${c.area_ha.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha` : "non défini"}</span>
          {drawing ? (
            <>
              <button className="primary small" onClick={finish}>
                Terminer ({drawing.length} sommets)
              </button>
              <button className="small" onClick={() => setDrawing(null)}>
                Annuler
              </button>
            </>
          ) : (
            <button className="small" onClick={() => setDrawing([])}>
              ✎ Dessiner
            </button>
          )}
          <label className="btn small">
            Importer GeoJSON / Shapefile zippé
            <input type="file" accept=".geojson,.json,.zip" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
          </label>
          <label className="row tiny">
            Couronne tampon (avant/après)
            <input type="number" min={0} step={50} value={c.buffer_m ?? 250} onChange={(e) => save({ buffer_m: Number(e.target.value) })} style={{ width: "5rem" }} /> m
          </label>
        </div>
      </div>
      {err && <div className="notice warn" style={{ marginTop: "0.4rem" }}>{err}</div>}
      <div className="map-wrap" style={{ height: 320, marginTop: "0.6rem" }}>
        <MapView
          center={c.center}
          zoom={c.zoom}
          onReady={(m) => {
            mapRef.current = m;
            layer.current = L.layerGroup().addTo(m);
            if (c.perimeter) m.fitBounds(L.latLngBounds(c.perimeter.coordinates[0].map(([x, y]) => [y, x] as [number, number])), { padding: [20, 20] });
            m.on("moveend", () => {
              const ctr = m.getCenter();
              localStorage.setItem(`view:${c.id}`, JSON.stringify([ctr.lat, ctr.lng, m.getZoom()]));
            });
            setReady(true);
          }}
        >
          {drawing && <div className="map-toolbar"><span className="badge solid">Cliquez les sommets du périmètre puis « Terminer »</span></div>}
        </MapView>
      </div>
      <div className="row" style={{ marginTop: "0.4rem" }}>
        <button
          className="small"
          onClick={() => {
            const m = mapRef.current;
            if (!m) return;
            const ctr = m.getCenter();
            save({ center: [ctr.lat, ctr.lng], zoom: m.getZoom() });
          }}
        >
          Utiliser cette vue comme vue par défaut
        </button>
      </div>
    </div>
  );
}

function Protocols({ c, save }: { c: Campaign; save: Save }) {
  return (
    <div className="card">
      <h2>Protocoles</h2>
      <div className="col" style={{ gap: "0.35rem" }}>
        {PROTOCOLS.map((p) => (
          <label key={p.id} className="check" title={p.hint}>
            <input
              type="checkbox"
              checked={c.protocols.includes(p.id)}
              onChange={(e) => save({ protocols: e.target.checked ? [...c.protocols, p.id] : c.protocols.filter((x) => x !== p.id) })}
            />
            <span>
              {p.label} <span className="tiny">— {p.hint}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="tiny" style={{ marginTop: "0.5rem" }}>
        Le relevé mobile n'affiche que les champs utiles : indices de respect si « Occupation–Respect », module livraison sur les aires ZL si « Zones de
        livraison ».
      </p>
    </div>
  );
}

function IdMode({ b, save }: { b: CampaignBundle; save: Save }) {
  const c = b.campaign;
  const hasObs = b.observations.some((o) => !o.deleted && o.input === "telephone");
  return (
    <div className="card">
      <h2>Identification des véhicules (RGPD)</h2>
      {hasObs && <div className="notice warn">Des saisies terrain existent : changer de mode en cours d'enquête rend les passages incomparables.</div>}
      <div className="col" style={{ gap: "0.4rem", marginTop: "0.4rem" }}>
        {ID_MODES.map((m) => (
          <label key={m.id} className="check" style={{ alignItems: "flex-start" }}>
            <input type="radio" name="idmode" checked={c.id_mode === m.id} onChange={() => save({ id_mode: m.id })} />
            <span>
              <strong>{m.label}</strong>
              <div className="tiny">{m.hint}</div>
            </span>
          </label>
        ))}
      </div>
      {c.id_mode !== "RGPD_VISUAL_ONLY" && (
        <label className="field" style={{ marginTop: "0.6rem" }}>
          Règle de troncature du fragment
          <select value={c.fragment_rule ?? "first4"} onChange={(e) => save({ fragment_rule: e.target.value as Campaign["fragment_rule"] })}>
            {FRAGMENT_RULES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} — ex. {r.example}
              </option>
            ))}
          </select>
          <span className="tiny">Une plaque complète (AA-123-BB) est tronquée en mémoire avant tout enregistrement.</span>
        </label>
      )}
    </div>
  );
}

function FicheCard({ c, save }: { c: Campaign; save: Save }) {
  const f = c.fiche ?? {};
  const set = (p: Partial<Fiche>) => save({ fiche: { ...f, ...p } });
  const toggle = (k: "activites" | "generateurs", v: string) => {
    const cur = new Set(f[k] ?? []);
    if (cur.has(v)) cur.delete(v);
    else cur.add(v);
    set({ [k]: [...cur] });
  };
  return (
    <div className="card">
      <h2>Fiche signalétique CERTU</h2>
      <div className="form-grid">
        <label className="field">
          Position dans l'agglomération
          <select value={f.position ?? ""} onChange={(e) => set({ position: (e.target.value || undefined) as Fiche["position"] })}>
            <option value="">—</option>
            {POSITION_CODES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Densité commerciale
          <select value={f.densiteCommerciale ?? ""} onChange={(e) => set({ densiteCommerciale: (e.target.value || undefined) as Fiche["densiteCommerciale"] })}>
            <option value="">—</option>
            {DENSITY_CODES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Nombre moyen d'étages
          <input type="number" min={0} value={f.etages ?? ""} onChange={(e) => set({ etages: e.target.value ? Number(e.target.value) : undefined })} />
        </label>
        <label className="field">
          Population de l'unité urbaine
          <input type="number" min={0} value={f.population ?? ""} onChange={(e) => set({ population: e.target.value ? Number(e.target.value) : undefined })} />
        </label>
        <label className="field">
          Typologie de commune
          <select value={f.typologie ?? ""} onChange={(e) => set({ typologie: (e.target.value || undefined) as Fiche["typologie"] })} title="Sert à comparer des communes de profil comparable dans la vue consolidée (Administration)">
            <option value="">— (classe de population)</option>
            {TYPOLOGIES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row" style={{ marginTop: "0.6rem" }}>
        <span className="tiny">Activités périodiques :</span>
        {ACTIVITY_CODES.map((a) => (
          <label key={a.id} className="check">
            <input type="checkbox" checked={(f.activites ?? []).includes(a.id)} onChange={() => toggle("activites", a.id)} /> {a.label}
          </label>
        ))}
      </div>
      <div className="row" style={{ marginTop: "0.4rem" }}>
        <span className="tiny">Générateurs à proximité :</span>
        {GENERATORS.map((g) => (
          <label key={g} className="check">
            <input type="checkbox" checked={(f.generateurs ?? []).includes(g)} onChange={() => toggle("generateurs", g)} /> {g}
          </label>
        ))}
      </div>
      <label className="field" style={{ marginTop: "0.5rem" }}>
        Notes
        <LazyInput value={f.notes ?? ""} onCommit={(v) => set({ notes: v })} />
      </label>
    </div>
  );
}

function ScheduleCard({ b, save }: { b: CampaignBundle; save: Save }) {
  const c = b.campaign;
  const [s, setS] = useState<ScheduleConfig>(c.schedule);
  useEffect(() => setS(c.schedule), [c.schedule]);
  const passes = generatePasses(s);
  const warn = scheduleWarnings(s);
  const changed = JSON.stringify(s) !== JSON.stringify(c.schedule);
  const used = new Set(b.observations.filter((o) => !o.deleted).map((o) => o.pass_number));
  const lost = [...used].filter((n) => !passes.some((p) => p.number === n && c.passes.find((q) => q.number === n)?.hour === p.hour));
  return (
    <div className="card">
      <div className="row between">
        <h2 style={{ margin: 0 }}>Passages</h2>
        <div className="row">
          <button className="small" onClick={() => setS({ ...DEFAULT_SCHEDULE })}>
            Standard 06 h–20 h
          </button>
          <button className="small" onClick={() => setS({ ...CERTU_SCHEDULE })}>
            CERTU 06 h 30–21 h 30
          </button>
        </div>
      </div>
      <div className="form-grid" style={{ marginTop: "0.6rem" }}>
        <label className="field">
          Premier passage
          <input type="time" value={s.start} onChange={(e) => setS({ ...s, start: e.target.value })} />
        </label>
        <label className="field">
          Dernier passage
          <input type="time" value={s.end} onChange={(e) => setS({ ...s, end: e.target.value })} />
        </label>
        <label className="field">
          Pas entre passages
          <select value={s.stepMin} onChange={(e) => setS({ ...s, stepMin: Number(e.target.value), maxLoopMin: Math.min(s.maxLoopMin, Number(e.target.value)) })}>
            {STEP_OPTIONS.map((o) => (
              <option key={o.min} value={o.min}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Durée maximale d'une boucle (min)
          <input type="number" min={5} value={s.maxLoopMin} onChange={(e) => setS({ ...s, maxLoopMin: Number(e.target.value) })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={s.night} onChange={(e) => setS({ ...s, night: e.target.checked })} /> Passage de nuit 00 h 30 (parc résidentiel)
        </label>
        <label className="check">
          <input type="checkbox" checked={s.lunchBreak} onChange={(e) => setS({ ...s, lunchBreak: e.target.checked })} /> Coupure méridienne 12 h–14 h
        </label>
      </div>
      {warn.map((w) => (
        <div key={w} className="notice warn" style={{ marginTop: "0.4rem" }}>
          ! {w}
        </div>
      ))}
      <div className="row" style={{ marginTop: "0.6rem", gap: "0.3rem" }}>
        {passes.map((p) => (
          <span key={p.number} className="badge">
            {p.label}
            {p.night ? " (nuit)" : ""}
          </span>
        ))}
      </div>
      {changed && (
        <div className="row" style={{ marginTop: "0.6rem" }}>
          {lost.length > 0 && <span className="notice warn">! Des observations existent pour des passages modifiés ({lost.join(", ")}) : elles ne seront plus rattachées.</span>}
          <button className="primary" onClick={() => save({ schedule: s, passes })}>
            Appliquer ({passes.length} passages)
          </button>
          <button onClick={() => setS(c.schedule)}>Annuler</button>
        </div>
      )}
    </div>
  );
}

function Events({ c, save }: { c: Campaign; save: Save }) {
  const [kind, setKind] = useState<CampaignEvent["kind"]>("meteo");
  const [code, setCode] = useState("B");
  const [text, setText] = useState("");
  const [at, setAt] = useState(() => `${c.date_start}T${new Date().toTimeString().slice(0, 5)}`);
  const add = () => {
    const label = kind === "meteo" ? CLIMATE_CODES.find((x) => x.id === code)?.label : EVENT_KINDS.find((x) => x.id === code)?.label;
    const e: CampaignEvent = { id: uid(), at: new Date(at).toISOString(), kind, code, text: text || label || "" };
    save({ events: [...(c.events ?? []), e].sort((x, y) => x.at.localeCompare(y.at)) });
    setText("");
  };
  return (
    <div className="card">
      <h2>Météo et événements exogènes</h2>
      <div className="row">
        <select
          value={kind}
          onChange={(e) => {
            const k = e.target.value as CampaignEvent["kind"];
            setKind(k);
            setCode(k === "meteo" ? "B" : "travaux");
          }}
        >
          <option value="meteo">Météo</option>
          <option value="evenement">Événement</option>
          <option value="incident">Incident</option>
        </select>
        <select value={code} onChange={(e) => setCode(e.target.value)}>
          {(kind === "meteo" ? CLIMATE_CODES : EVENT_KINDS).map((x) => (
            <option key={x.id} value={x.id}>
              {kind === "meteo" ? `${x.id} — ` : ""}
              {x.label}
            </option>
          ))}
        </select>
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        <input className="grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Précision (tronçon concerné, durée…)" />
        <button onClick={add}>Ajouter</button>
      </div>
      {(c.events ?? []).length ? (
        <div className="col" style={{ gap: 2, marginTop: "0.5rem" }}>
          {c.events.map((e) => (
            <div key={e.id} className="row between" style={{ borderBottom: "1px dashed var(--line)", padding: "0.2rem 0" }}>
              <span>
                <span className="badge">{e.kind === "meteo" ? `☁ ${e.code}` : e.kind === "incident" ? "⚠" : "★"}</span> {new Date(e.at).toLocaleDateString("fr-FR")} {fmtTime(e.at).slice(0, 5)} — {e.text}
              </span>
              <button className="small ghost" onClick={() => save({ events: c.events.filter((x) => x.id !== e.id) })} aria-label="Supprimer">
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty>Aucun événement : ils apparaissent en annotation sous le graphique des durées.</Empty>
      )}
    </div>
  );
}

/** Duplication pour une évaluation avant / après (US-06). */
function CloneCard({ b }: { b: CampaignBundle }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const clone = async () => {
    setBusy(true);
    const t0 = performance.now();
    const c = b.campaign;
    const id = uid();
    const now = nowIso();
    const map = new Map<string, string>();
    const nid = (old: string, kind: string) => {
      if (!map.has(old)) map.set(old, `${id}:${kind}:${old.split(":").pop()}:${uid().slice(0, 4)}`);
      return map.get(old)!;
    };
    const sectors = b.sectors.filter((x) => !x.deleted).map((s) => ({ ...s, id: nid(s.id, "sec"), campaign_id: id, updated_at: now }));
    const troncons = b.troncons.filter((x) => !x.deleted).map((t) => ({ ...t, id: nid(t.id, "troncon"), campaign_id: id, updated_at: now, sector_id: t.sector_id ? map.get(t.sector_id) ?? null : null }));
    const spots = b.spots.filter((x) => !x.deleted).map((s) => ({
      ...s,
      id: nid(s.id, "spot"),
      campaign_id: id,
      updated_at: now,
      troncon_id: s.troncon_id ? map.get(s.troncon_id) ?? null : null,
      sector_id: s.sector_id ? map.get(s.sector_id) ?? null : null,
    }));
    const circuits = b.circuits.filter((x) => !x.deleted).map((ci) => ({
      ...ci,
      id: nid(ci.id, "circuit"),
      campaign_id: id,
      updated_at: now,
      token: null,
      token_expires: null,
      spot_ids: ci.spot_ids.map((s) => map.get(s)).filter((x): x is string => !!x),
      checkpoints: (ci.checkpoints ?? []).map((k) => ({ ...k, spot_id: map.get(k.spot_id) ?? k.spot_id })),
      reversed_troncons: (ci.reversed_troncons ?? []).map((t) => map.get(t) ?? t),
    }));
    const year = new Date().getFullYear();
    const campaign: Campaign = {
      ...c,
      id,
      campaign_id: id,
      updated_at: now,
      created_at: now,
      study_id: `${c.insee || "00000"}-${year}-${id.slice(0, 4).toUpperCase()}`,
      parent_study_id: c.study_id,
      name: nextRoundName(c.name),
      status: "preparation",
      locked: false,
      locked_at: null,
      locked_by: null,
      lock_hash: null,
      events: [],
      demo: null,
    };
    await importBundle({ campaign, spots, troncons, sectors, circuits, passruns: [], observations: [], decisions: [], papers: [], surveys: [] }, { enqueue: true });
    setBusy(false);
    nav(`/c/${id}/parametres`);
    console.info(`Duplication en ${Math.round(performance.now() - t0)} ms`);
  };
  return (
    <div className="card" style={{ marginTop: "1rem" }}>
      <h2>Évaluation avant / après</h2>
      <p className="muted">
        Duplique le périmètre, les places, sections, tronçons et circuits ({b.spots.filter((s) => !s.deleted).length} places) dans une nouvelle campagne liée à
        celle-ci, sans aucune observation. Les codes des places inchangées sont conservés pour la comparaison.
      </p>
      <button onClick={clone} disabled={busy}>
        {busy ? "Duplication…" : `Dupliquer pour un relevé T${nextRound(b.campaign.name)}`}
      </button>
    </div>
  );
}
