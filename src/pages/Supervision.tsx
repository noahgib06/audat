import L from "leaflet";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MapView } from "../components/MapView";
import { OfflineMapButton } from "../components/OfflineMap";
import { boundsOf, spotShape } from "../components/spotLayers";
import { Empty, fmtDate, fmtTime, Modal, pct, useNow, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { db } from "../db/local";
import { getSession, put } from "../db/store";
import { apiGet, onWs, useSyncState } from "../db/sync";
import { analyse } from "../lib/analysis";
import { datasetHash } from "../lib/certify";
import { OBS_STATUS } from "../lib/labels";
import { latestObservations } from "../lib/matching";
import { fmtDuration, hm2min } from "../lib/schedule";
import type { CampaignBundle } from "../types";

interface Presence {
  device_id: string;
  campaign_id: string;
  circuit_id: string;
  circuit_code: string;
  pass_number: number;
  pass_hour: string;
  index: number;
  total: number;
  done: number;
  spot_code: string;
  name: string;
  lat: number | null;
  lng: number | null;
  simulated?: boolean;
  at: string;
}

interface Alert {
  level: "warning" | "critical";
  title: string;
  detail: string;
  link?: string;
}

/** Alertes de dérive horaire, d'oubli et d'incohérence (US-66). */
export function computeAlerts(b: CampaignBundle, now: number): Alert[] {
  const out: Alert[] = [];
  const step = b.campaign.schedule.stepMin || 60;
  const maxMin = step + 5; // 65 min pour un pas horaire
  const today = new Date(now).toISOString().slice(0, 10);
  for (const r of b.passruns.filter((x) => !x.deleted)) {
    const c = b.circuits.find((x) => x.id === r.circuit_id);
    if (!c) continue;
    const dur = r.status === "en_cours" && r.started_at ? (now - Date.parse(r.started_at)) / 60000 : r.duration_s != null ? r.duration_s / 60 : null;
    if (dur != null && dur > maxMin)
      out.push({ level: "critical", title: `Dérive horaire — ${c.name}, passage ${r.pass_hour}`, detail: `Boucle de ${Math.round(dur)} min pour un pas de ${step} min (seuil ${maxMin} min).`, link: `/terrain/${b.campaign.id}/${c.id}` });
    if (r.started_at) {
      const d = new Date(r.started_at);
      const late = d.getHours() * 60 + d.getMinutes() - hm2min(r.pass_hour);
      if (late > 15 && r.started_at.slice(0, 10) === today && !b.campaign.demo)
        out.push({ level: "warning", title: `Départ tardif — ${c.name}, passage ${r.pass_hour}`, detail: `Démarré à ${fmtTime(r.started_at)}, soit ${late} min de retard sur le cadencement.` });
    }
  }
  // tronçon oublié : passage terminé sans aucune observation sur un tronçon du circuit
  const obs = latestObservations(b.observations, b.spots);
  for (const r of b.passruns.filter((x) => !x.deleted && x.status === "termine")) {
    const c = b.circuits.find((x) => x.id === r.circuit_id);
    if (!c) continue;
    const seen = new Set(obs.filter((o) => o.circuit_id === c.id && o.pass_number === r.pass_number).map((o) => o.spot_id));
    const byT = new Map<string, string[]>();
    for (const id of c.spot_ids) {
      const s = b.spots.find((x) => x.id === id);
      if (s?.troncon_id) byT.set(s.troncon_id, [...(byT.get(s.troncon_id) ?? []), id]);
    }
    for (const [tid, ids] of byT) {
      if (ids.some((id) => seen.has(id))) continue;
      const t = b.troncons.find((x) => x.id === tid);
      out.push({ level: "critical", title: `Tronçon oublié — ${t?.code ?? "?"} ${t?.street ?? ""}`, detail: `${c.name}, passage ${r.pass_hour} clôturé sans aucune observation sur ce tronçon.`, link: "../grille" });
    }
  }
  // rupture brutale : ≥ 95 % puis 0 % sur un tronçon, sans événement déclaré
  const a = analyse(b);
  const events = b.campaign.events ?? [];
  for (const t of b.troncons.filter((x) => !x.deleted)) {
    const rows = a.rows.filter((r) => r.spot.troncon_id === t.id);
    if (!rows.length) continue;
    const cap = rows.reduce((s, r) => s + Math.max(1, r.spot.capacity_override ?? r.spot.capacity), 0);
    let prev: number | null = null;
    a.passes.forEach((p, i) => {
      if (!a.stats[i].surveyed) return void (prev = null);
      const occ = rows.reduce((s, r) => s + r.cells[i].sessions.length, 0) / cap;
      const declared = events.some((e) => e.at.slice(11, 13) === p.hour.slice(0, 2));
      if (prev != null && prev >= 0.95 && occ === 0 && !declared)
        out.push({ level: "warning", title: `Rupture brutale — ${t.code} ${t.street}`, detail: `${pct(prev)} puis 0 % à ${p.hour} sans événement déclaré (travaux, manifestation…).`, link: "../grille" });
      prev = occ;
    });
  }
  return out;
}

/** Cockpit de supervision (US-65), alertes (US-66), contrôle qualité et gel des données (US-67). */
export default function Supervision() {
  const b = useCampaign();
  const { campaign } = b;
  const sync = useSyncState();
  const now = useNow(5000);
  const toast = useToast();
  const [presence, setPresence] = useState<Map<string, Presence>>(new Map());
  const [lockOpen, setLockOpen] = useState(false);
  const session = getSession();
  const circuits = b.circuits.filter((c) => !c.deleted).sort((x, y) => x.code.localeCompare(y.code));
  const obs = useMemo(() => latestObservations(b.observations, b.spots), [b.observations, b.spots]);
  const alerts = useMemo(() => computeAlerts(b, now), [b, now]);

  useEffect(() => {
    const merge = (list: Presence[]) =>
      setPresence((m) => {
        const n = new Map(m);
        for (const p of list) if (p.campaign_id === campaign.id) n.set(p.device_id, p);
        return n;
      });
    apiGet("/api/presence").then(merge, () => undefined);
    return onWs((msg) => {
      if (msg.type === "presence" || msg.type === "hello") merge(msg.presence ?? []);
    });
  }, [campaign.id]);

  const progress = (circuitId: string, passNo: number) => {
    const c = circuits.find((x) => x.id === circuitId)!;
    const seen = new Set<string>();
    for (const o of obs) if (o.circuit_id === circuitId && o.pass_number === passNo && o.spot_id) {
      seen.add(o.spot_id);
      o.linked_spot_ids?.forEach((l) => seen.add(l));
    }
    return { done: c.spot_ids.filter((id) => seen.has(id)).length, total: c.spot_ids.length };
  };

  /* ---------- carte ---------- */
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const livePass = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of circuits) {
      const runs = b.passruns.filter((r) => r.circuit_id === c.id && !r.deleted && r.started_at).sort((x, y) => (y.started_at ?? "").localeCompare(x.started_at ?? ""));
      if (runs[0]) m.set(c.id, runs[0].pass_number);
    }
    return m;
  }, [b.passruns, circuits]);

  useEffect(() => {
    const g = layer.current;
    if (!ready || !g) return;
    g.clearLayers();
    const circuitOf = new Map<string, (typeof circuits)[number]>();
    for (const c of circuits) for (const id of c.spot_ids) circuitOf.set(id, c);
    const doneSet = new Set(obs.filter((o) => o.spot_id && livePass.get(o.circuit_id) === o.pass_number).map((o) => o.spot_id!));
    for (const s of b.spots.filter((x) => !x.deleted)) {
      const c = circuitOf.get(s.id);
      const done = doneSet.has(s.id);
      spotShape(s, { color: c?.color ?? "#8a908c", weight: 1.5, fillColor: done ? (c?.color ?? "#8a908c") : "#ffffff", fillOpacity: done ? 0.7 : 0.3 })
        .bindTooltip(`${s.code} — ${done ? "relevée au passage en cours" : "à relever"}`)
        .addTo(g);
    }
    for (const o of obs) {
      if (!(o.is_off_spot || o.status === "hors_case") || o.lat == null || o.lng == null) continue;
      if (livePass.get(o.circuit_id) !== o.pass_number) continue;
      L.circleMarker([o.lat, o.lng], { radius: 6, color: "#fff", weight: 2, fillColor: "#d02f2f", fillOpacity: 1 }).bindTooltip(`Hors-case ${o.infraction ?? ""}`).addTo(g);
    }
    for (const p of presence.values()) {
      if (p.lat == null || p.lng == null) continue;
      const c = circuits.find((x) => x.id === p.circuit_id);
      const stale = now - Date.parse(p.at) > 60000;
      L.marker([p.lat, p.lng], {
        icon: L.divIcon({
          className: "",
          html: `<div style="background:${c?.color ?? "#257de0"};color:#fff;border:2px solid #fff;border-radius:999px;padding:1px 7px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.4);opacity:${stale ? 0.5 : 1}">${p.circuit_code} · ${p.spot_code}</div>`,
          iconAnchor: [20, 10],
        }),
      })
        .bindTooltip(`${p.name} — ${p.done}/${p.total}${p.simulated ? " (position simulée)" : ""} · vu à ${fmtTime(p.at)}`)
        .addTo(g);
    }
  }, [ready, b.spots, circuits, obs, presence, livePass, now]);

  return (
    <div className="page">
      <div className="row between">
        <div>
          <h1>Supervision terrain</h1>
          <p className="muted">
            Avancement en direct ({sync.server ? "temps réel par WebSocket" : "serveur absent : données de ce poste uniquement"}) · {campaign.locked ? "campagne verrouillée" : "campagne ouverte"}
          </p>
        </div>
        <div className="row">
          {campaign.locked ? (
            <span className="seal" title={`Empreinte SHA-256 : ${campaign.lock_hash ?? "—"}`}>
              🔒 Données certifiées · {fmtDate(campaign.locked_at)}
            </span>
          ) : null}
          <button onClick={() => setLockOpen(true)}>{campaign.locked ? "Certification…" : "Contrôle qualité et verrouillage"}</button>
        </div>
      </div>

      <div className="table-wrap" style={{ margin: "0.6rem 0 1rem" }}>
        <table className="grid-table">
          <thead>
            <tr>
              <th style={{ left: 0, position: "sticky", zIndex: 3 }}>Circuit</th>
              {campaign.passes.map((p) => (
                <th key={p.number}>{p.hour.replace(":00", " h")}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {circuits.map((c) => (
              <tr key={c.id}>
                <th>
                  <span className="swatch" style={{ background: c.color }} /> {c.name}
                  <div className="tiny">{c.surveyor ?? "non affecté"}</div>
                </th>
                {campaign.passes.map((p) => {
                  const r = b.passruns.find((x) => x.circuit_id === c.id && x.pass_number === p.number && !x.deleted);
                  const pr = progress(c.id, p.number);
                  const ratio = pr.total ? pr.done / pr.total : 0;
                  const st = r?.status ?? (pr.done ? "en_cours" : "a_faire");
                  const color = st === "termine" ? "var(--ok)" : st === "en_cours" ? "var(--warn)" : "var(--line-2)";
                  const el = r?.status === "en_cours" && r.started_at ? (now - Date.parse(r.started_at)) / 1000 : r?.duration_s;
                  return (
                    <td key={p.number} style={{ minWidth: 110, textAlign: "left" }} title={r?.started_at ? `Départ ${fmtTime(r.started_at)}` : "Non démarré"}>
                      <div className="tiny num">
                        {pr.done}/{pr.total} ({Math.round(ratio * 100)} %)
                      </div>
                      <div style={{ height: 6, background: "var(--surface-2)", borderRadius: 3, overflow: "hidden" }}>
                        <div style={{ width: `${ratio * 100}%`, height: "100%", background: color }} />
                      </div>
                      <div className="tiny">
                        {st === "termine" ? "✓ " : st === "en_cours" ? "● " : ""}
                        {r?.started_at ? fmtTime(r.started_at).slice(0, 5) : ""}
                        {el ? ` · ${fmtDuration(el)}` : ""}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="cols-2" style={{ alignItems: "start" }}>
        <div className="col">
          <div className="map-wrap" style={{ height: 460 }}>
            <MapView
              center={campaign.center}
              zoom={campaign.zoom}
              onReady={(m) => {
                mapRef.current = m;
                layer.current = L.layerGroup().addTo(m);
                const bb = boundsOf(b.spots.filter((s) => !s.deleted));
                if (bb) m.fitBounds(bb, { padding: [30, 30], maxZoom: 20 });
                setReady(true);
              }}
            />
          </div>
          <div className="legend">
            <span className="item">Place pleine = relevée au passage en cours du circuit ; vide = à relever</span>
            <span className="item">
              <span className="swatch" style={{ background: "#d02f2f", borderRadius: "50%" }} /> Hors-case
            </span>
            <span className="item">Étiquette = enquêteur (circuit · place en cours)</span>
          </div>
          <OfflineMapButton spots={b.spots.filter((s) => !s.deleted)} label="Précharger le fond de carte du périmètre (hors ligne)" />
        </div>
        <div className="col">
          <div className="card">
            <h2>Enquêteurs connectés</h2>
            {presence.size ? (
              [...presence.values()].map((p) => {
                const stale = now - Date.parse(p.at) > 60000;
                return (
                  <div key={p.device_id} className="row between" style={{ padding: "0.3rem 0", borderBottom: "1px dashed var(--line)" }}>
                    <span>
                      <strong>{p.name}</strong> · circuit {p.circuit_code} · passage {p.pass_hour} · place {p.spot_code} ({p.done}/{p.total})
                    </span>
                    <span className={`badge ${stale ? "warning" : "good"}`}>{stale ? `vu à ${fmtTime(p.at)}` : "en ligne"}</span>
                  </div>
                );
              })
            ) : (
              <Empty>Aucun téléphone connecté pour le moment.</Empty>
            )}
          </div>
          <div className="card">
            <h2>Alertes ({alerts.length})</h2>
            {alerts.length ? (
              alerts.map((a, i) => (
                <div key={i} className={`notice ${a.level === "critical" ? "crit" : "warn"}`} style={{ marginBottom: "0.4rem" }}>
                  <strong>
                    {a.level === "critical" ? "✕" : "!"} {a.title}
                  </strong>
                  <div className="tiny">{a.detail}</div>
                  {a.link && (
                    <Link to={a.link} className="tiny">
                      Ouvrir →
                    </Link>
                  )}
                </div>
              ))
            ) : (
              <Empty>Aucune dérive horaire, aucun tronçon oublié, aucune rupture brutale.</Empty>
            )}
          </div>
        </div>
      </div>

      <AuditLog b={b} />
      {lockOpen && <LockDialog b={b} onClose={() => setLockOpen(false)} role={session.role} onDone={(t) => toast.show(t)} />}
      {toast.node}
    </div>
  );
}

function AuditLog({ b }: { b: CampaignBundle }) {
  const sync = useSyncState();
  const local = useLiveQuery(() => db.audit.where("campaign_id").equals(b.campaign.id).reverse().limit(200).toArray(), [b.campaign.id]) ?? [];
  const [server, setServer] = useState<any[] | null>(null);
  const [onlyCorr, setOnlyCorr] = useState(true);
  useEffect(() => {
    if (sync.server) apiGet(`/api/v1/campaigns/${encodeURIComponent(b.campaign.id)}/audit?limit=300`).then(setServer, () => setServer(null));
  }, [sync.server, b.campaign.id, b.observations.length]);
  const rows: { at: string; user: string; role: string; table: string; record_id: string; action: string; before?: any; after?: any; src: string }[] = server
    ? server.map((r) => ({ at: r.at, user: r.user, role: r.role, table: r.tbl ?? r.table, record_id: r.record_id, action: r.action, before: r.before, after: r.after, src: "serveur" }))
    : local.map((r) => ({ ...r, table: r.table, src: "local" }));
  const shown = rows.filter((r) => !onlyCorr || r.after?.was_corrected || r.action === "delete" || r.table === "decisions" || r.table === "campaigns").slice(0, 120);
  const describe = (o: any) => (o ? [OBS_STATUS[o.status as keyof typeof OBS_STATUS] ?? o.status, o.plate_fragment, o.vehicle_sig?.type, o.vehicle_sig?.couleur].filter(Boolean).join(" · ") : "—");
  return (
    <div className="card" style={{ marginTop: "1rem" }}>
      <div className="row between">
        <h2 style={{ margin: 0 }}>Journal d'audit {server ? "(serveur)" : "(ce poste)"}</h2>
        <label className="check">
          <input type="checkbox" checked={onlyCorr} onChange={(e) => setOnlyCorr(e.target.checked)} /> Corrections, suppressions et décisions uniquement
        </label>
      </div>
      <p className="tiny">Chaque correction conserve la valeur terrain initiale, l'auteur, la date et le motif.</p>
      {shown.length ? (
        <div className="table-wrap" style={{ maxHeight: 320 }}>
          <table className="grid-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Auteur</th>
                <th>Objet</th>
                <th>Action</th>
                <th>Avant (valeur terrain)</th>
                <th>Après</th>
                <th>Motif</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={i}>
                  <th className="tiny">
                    {fmtDate(r.at)} {fmtTime(r.at)}
                  </th>
                  <td>
                    {r.user} <span className="tiny">({r.role})</span>
                  </td>
                  <td className="tiny" style={{ textAlign: "left" }}>
                    {r.table} · {String(r.record_id).split(":").slice(-3).join(":")}
                  </td>
                  <td>{r.action}</td>
                  <td className="tiny">{r.table === "observations" ? describe(r.before) : r.before ? "…" : "—"}</td>
                  <td className="tiny">{r.table === "observations" ? describe(r.after) : r.after?.decision ?? (r.after?.locked ? "verrouillage" : "…")}</td>
                  <td className="tiny">{r.after?.correction_reason ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Aucune entrée.</Empty>
      )}
    </div>
  );
}

function LockDialog({ b, onClose, role, onDone }: { b: CampaignBundle; onClose: () => void; role: string; onDone: (t: string) => void }) {
  const { campaign } = b;
  const [hash, setHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const corrected = b.observations.filter((o) => !o.deleted && o.was_corrected).length;
  const unsynced = b.observations.filter((o) => !o.deleted && !o.synced_at).length;
  const pending = b.passruns.filter((r) => !r.deleted && r.status === "en_cours").length;
  const a = useMemo(() => analyse(b), [b]);
  useEffect(() => {
    datasetHash(b).then(setHash);
  }, [b]);
  const lock = async () => {
    setBusy(true);
    try {
      const h = await datasetHash(b);
      await put("campaigns", { ...campaign, locked: true, locked_at: new Date().toISOString(), locked_by: getSession().name, lock_hash: h, status: "cloturee" });
      onDone("Campagne verrouillée : données certifiées");
      onClose();
    } catch (e: any) {
      onDone(e.message);
    } finally {
      setBusy(false);
    }
  };
  const unlock = async () => {
    setBusy(true);
    try {
      await put("campaigns", { ...campaign, locked: false, locked_at: null, locked_by: null, lock_hash: null });
      onDone("Campagne déverrouillée");
      onClose();
    } catch (e: any) {
      onDone(e.message);
    } finally {
      setBusy(false);
    }
  };
  const intact = campaign.lock_hash && hash ? campaign.lock_hash === hash : null;
  return (
    <Modal title="Contrôle qualité et gel des données (US-67)" onClose={onClose}>
      <div className="col">
        <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
          <li>
            {a.stats.filter((s) => s.surveyed).length} passage(s) relevé(s) sur {a.passes.length}
          </li>
          <li>{pending ? `⚠ ${pending} passage(s) encore en cours` : "✓ Aucun passage en cours"}</li>
          <li>{unsynced ? `⚠ ${unsynced} observation(s) pas encore reçue(s) par le serveur` : "✓ Toutes les observations sont synchronisées"}</li>
          <li>{a.match.ambiguities.length ? `⚠ ${a.match.ambiguities.length} cas ambigu(s) non tranché(s) (console de la grille)` : "✓ Aucun cas ambigu en suspens"}</li>
          <li>{corrected} observation(s) corrigée(s), tracées dans le journal d'audit</li>
        </ul>
        <div className="tiny">
          Empreinte SHA-256 du jeu de données : <code style={{ wordBreak: "break-all" }}>{hash ?? "calcul…"}</code>
        </div>
        {campaign.locked ? (
          <>
            <div className={`notice ${intact === false ? "crit" : ""}`}>
              🔒 Verrouillée le {fmtDate(campaign.locked_at)} à {fmtTime(campaign.locked_at)} par {campaign.locked_by}.{" "}
              {intact === null ? "" : intact ? "✓ Empreinte identique : données intactes." : "✕ L'empreinte a changé depuis le verrouillage."}
            </div>
            {role === "admin" ? (
              <button className="danger" disabled={busy} onClick={unlock}>
                Déverrouiller (administrateur)
              </button>
            ) : (
              <div className="tiny">Seul un administrateur peut déverrouiller une campagne certifiée.</div>
            )}
          </>
        ) : (
          <>
            <p className="tiny">
              Le verrouillage passe la campagne au statut « Clôturée », bloque toute modification (sur ce poste comme sur le serveur) et appose le sceau « Données
              certifiées » sur les tableaux de bord et les exports.
            </p>
            <button className="primary" disabled={busy || !hash} onClick={lock}>
              Verrouiller et certifier
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
