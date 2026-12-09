import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DurationChart, DurationLegend } from "../analysis/charts";
import { MapView, type BaseId } from "../components/MapView";
import { boundsOf, FAMILY_COLOR, regulationStyle, spotShape } from "../components/spotLayers";
import { fr, LevelBadge } from "../components/ui";
import { useBundle } from "../db/store";
import { analyse, DURATION_CLASSES, ratios, respectRatios, spotCapacity, type Analysis } from "../lib/analysis";
import { datasetHash } from "../lib/certify";
import { centroid, type LatLng } from "../lib/geo";
import { tronconIndicators, type TronconIndicator } from "../lib/indicators";
import { ACTIVITY_CODES, CLIMATE_CODES, DENSITY_CODES, ID_MODES, POSITION_CODES, PROTOCOLS, REG_FAMILIES, REGULATIONS } from "../lib/labels";
import { recommendations, STANDARD_ROTATION, ventouseRanking } from "../lib/recommend";
import type { CampaignBundle, Spot } from "../types";

/** Rapport de synthèse exécutif A4 (US-72) : composé à partir des données locales, imprimable en PDF. */
export default function Report() {
  const { cid } = useParams();
  const b = useBundle(cid);
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.dataset.theme;
    root.dataset.theme = "light";
    return () => {
      if (prev) root.dataset.theme = prev;
      else delete root.dataset.theme;
    };
  }, []);
  if (b === undefined) return <div className="page">Chargement du rapport…</div>;
  if (!b) return <div className="page">Campagne introuvable sur ce poste.</div>;
  return <ReportBody b={b} />;
}

const OCC_LEVELS = [
  { max: 0.8, color: "#0aac23", icon: "✓", label: "moins de 80 %" },
  { max: 0.95, color: "#fbb315", icon: "!", label: "80 à 95 %" },
  { max: Infinity, color: "#dc3c3d", icon: "✕", label: "plus de 95 %" },
];
const occColor = (v: number) => OCC_LEVELS.find((l) => v < l.max)!.color;
const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)} %`);
const hm = (h?: string | null) => (h ? h.replace(":00", " h").replace(":", " h ") : "—");

function ReportBody({ b }: { b: CampaignBundle }) {
  const t0 = useRef(performance.now());
  const c = b.campaign;
  const a = useMemo(() => analyse(b, { display: "egal" }), [b]);
  const rs = useMemo(() => [...ratios(a, { densite: c.fiche?.densiteCommerciale, areaHa: c.area_ha }), ...(c.protocols.includes("occupation_respect") ? respectRatios(b.observations) : [])], [a, b, c]);
  const ind = useMemo(() => tronconIndicators(b, a), [b, a]);
  const recs = useMemo(() => recommendations(b, a, rs, ind), [b, a, rs, ind]);
  const rank = useMemo(() => ventouseRanking(b, ind).slice(0, 5), [b, ind]);
  const [hash, setHash] = useState<string | null>(null);
  const [maps, setMaps] = useState(0);
  const [elapsed, setElapsed] = useState<number | null>(null);
  useEffect(() => {
    void datasetHash(b).then(setHash);
  }, [b]);
  useEffect(() => {
    if (maps >= 3 && elapsed == null) setElapsed(performance.now() - t0.current);
  }, [maps, elapsed]);
  const surveyed = a.stats.filter((s) => s.surveyed);
  const peak = surveyed.length ? surveyed.reduce((m, s) => (s.pct > m.pct ? s : m), surveyed[0]) : null;
  const spots = b.spots.filter((s) => !s.deleted);
  const fiche = c.fiche ?? {};
  const reg = new Map<string, { n: number; cap: number }>();
  for (const s of spots) {
    const r = reg.get(s.regulation) ?? { n: 0, cap: 0 };
    r.n++;
    r.cap += spotCapacity(s);
    reg.set(s.regulation, r);
  }
  const classes = new Map<string, number>();
  for (const cls of a.sessionClass.values()) classes.set(cls, (classes.get(cls) ?? 0) + 1);
  const totalSessions = [...classes.values()].reduce((m, v) => m + v, 0);
  const edited = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="report">
      <div className="report-bar no-print">
        <Link to={`/c/${c.id}/exports`}>← Retour à la campagne</Link>
        <span className="tiny">{elapsed != null ? `Rapport composé en ${fr(elapsed / 1000, 1)} s` : "Composition des cartes…"}</span>
        <button className="primary" onClick={() => window.print()}>
          🖨 Imprimer / enregistrer en PDF (A4)
        </button>
      </div>

      <section className="sheet cover">
        <div className="tiny" style={{ letterSpacing: "0.08em", textTransform: "uppercase" }}>
          Enquête d'occupation et de rotation du stationnement — méthode CERTU
        </div>
        <h1 style={{ fontSize: "2rem", margin: "18mm 0 4mm" }}>{c.name}</h1>
        <div style={{ fontSize: "1.2rem" }}>
          {c.commune} <span className="muted">(INSEE {c.insee})</span>
        </div>
        <div className="cover-kpis">
          <CoverKpi label="Capacité étudiée" value={`${a.totalCapacity}`} sub={`${spots.filter((s) => s.kind === "place").length} places, ${spots.filter((s) => s.kind !== "place").length} sections`} />
          <CoverKpi label="Occupation de pointe" value={peak ? pct(peak.pct) : "—"} sub={peak ? `à ${hm(peak.pass.hour)}` : "aucun passage"} />
          <CoverKpi label="Rotation" value={rs.find((r) => r.id === "rotation")?.display ?? "—"} sub="véhicules par place" />
          <CoverKpi label="Durée moyenne" value={rs.find((r) => r.id === "duree")?.display ?? "—"} sub="hors ventouses" />
        </div>
        <table className="kv" style={{ marginTop: "14mm" }}>
          <tbody>
            <tr>
              <th>Identifiant d'étude</th>
              <td>
                {c.study_id}
                {c.parent_study_id ? ` (réplique de ${c.parent_study_id})` : ""}
              </td>
            </tr>
            <tr>
              <th>Maîtrise d'ouvrage</th>
              <td>{c.client || "—"}</td>
            </tr>
            <tr>
              <th>Opérateur</th>
              <td>{c.operator || "—"}</td>
            </tr>
            <tr>
              <th>Période d'enquête</th>
              <td>
                du {new Date(c.date_start).toLocaleDateString("fr-FR")} au {new Date(c.date_end).toLocaleDateString("fr-FR")} · {surveyed.length} passage{surveyed.length > 1 ? "s" : ""} relevé
                {surveyed.length > 1 ? "s" : ""} sur {a.passes.length} (pas de {c.schedule.stepMin} min)
              </td>
            </tr>
            <tr>
              <th>Édition</th>
              <td>
                {edited}
                {c.locked ? ` · jeu certifié le ${new Date(c.locked_at!).toLocaleDateString("fr-FR")}` : " · données provisoires (campagne non scellée)"}
              </td>
            </tr>
          </tbody>
        </table>
        {c.demo && <div className="notice" style={{ marginTop: "8mm" }}>Document de démonstration : données simulées, plaques fictives.</div>}
        <div className="cover-foot tiny">Atelier Stationnement · empreinte SHA-256 du jeu de données : {hash ?? "…"}</div>
      </section>

      <section className="sheet">
        <h2>1. Fiche signalétique du secteur</h2>
        <table className="kv">
          <tbody>
            <tr>
              <th>Position dans l'agglomération</th>
              <td>{POSITION_CODES.find((p) => p.id === fiche.position)?.label ?? "—"}</td>
            </tr>
            <tr>
              <th>Densité commerciale</th>
              <td>{DENSITY_CODES.find((p) => p.id === fiche.densiteCommerciale)?.label ?? "—"}</td>
            </tr>
            <tr>
              <th>Étages (moyenne) · population</th>
              <td>
                {fiche.etages ?? "—"} · {fiche.population ? fiche.population.toLocaleString("fr-FR") + " hab." : "—"}
              </td>
            </tr>
            <tr>
              <th>Activités périodiques</th>
              <td>{(fiche.activites ?? []).map((x) => ACTIVITY_CODES.find((k) => k.id === x)?.label ?? x).join(", ") || "—"}</td>
            </tr>
            <tr>
              <th>Générateurs</th>
              <td>{(fiche.generateurs ?? []).join(", ") || "—"}</td>
            </tr>
            <tr>
              <th>Surface du périmètre</th>
              <td>{c.area_ha != null ? `${fr(c.area_ha, 2)} ha` : "—"}</td>
            </tr>
            <tr>
              <th>Protocoles</th>
              <td>{c.protocols.map((p) => PROTOCOLS.find((x) => x.id === p)?.label ?? p).join(", ")}</td>
            </tr>
            <tr>
              <th>Identification des véhicules</th>
              <td>{ID_MODES.find((m) => m.id === c.id_mode)?.label ?? c.id_mode}</td>
            </tr>
            <tr>
              <th>Conditions</th>
              <td>
                {(c.events ?? []).length
                  ? c.events.map((e) => `${new Date(e.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} ${e.kind === "meteo" ? CLIMATE_CODES.find((k) => k.id === e.code)?.label ?? e.code : e.text}`).join(" · ")
                  : "Aucun événement signalé"}
              </td>
            </tr>
          </tbody>
        </table>
        <h3 style={{ marginTop: "6mm" }}>Offre réglementaire</h3>
        <div className="map-static">
          <StaticMap b={b} kind="offre" a={a} ind={ind} peakHour={peak?.pass.hour ?? null} base="plan" onReady={() => setMaps((n) => n + 1)} />
        </div>
        <div className="legend" style={{ marginTop: "2mm" }}>
          {REG_FAMILIES.map((f) => (
            <span key={f.id} className="item">
              <span style={{ width: 14, height: 10, background: FAMILY_COLOR[f.id], borderRadius: 2, opacity: f.id === "interdit" ? 0.5 : 0.85 }} /> {f.label}
            </span>
          ))}
          <span className="item tiny">contour pointillé : à vérifier</span>
        </div>
        <table className="grid-table compact" style={{ marginTop: "3mm" }}>
          <thead>
            <tr>
              <th>Réglementation</th>
              <th className="num">Objets</th>
              <th className="num">Capacité</th>
            </tr>
          </thead>
          <tbody>
            {REGULATIONS.filter((r) => reg.has(r.id)).map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.code}</strong> {r.label}
                </td>
                <td className="num">{reg.get(r.id)!.n}</td>
                <td className="num">{reg.get(r.id)!.cap}</td>
              </tr>
            ))}
            <tr>
              <th>Total</th>
              <th className="num">{spots.length}</th>
              <th className="num">{spots.reduce((m, s) => m + spotCapacity(s), 0)}</th>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="sheet">
        <h2>2. Occupation au fil de la journée</h2>
        <p>
          {peak ? (
            <>
              Pointe à <strong>{hm(peak.pass.hour)}</strong> : {peak.occupied} véhicules pour {peak.capacity} places, soit <strong>{pct(peak.pct)}</strong>. Carte des tronçons à l'heure de pointe.
            </>
          ) : (
            "Aucun passage relevé."
          )}
        </p>
        <div className="map-static">
          <StaticMap b={b} kind="occupation" a={a} ind={ind} peakHour={peak?.pass.hour ?? null} base="plan" onReady={() => setMaps((n) => n + 1)} />
        </div>
        <div className="legend" style={{ marginTop: "2mm" }}>
          {OCC_LEVELS.map((l) => (
            <span key={l.label} className="item">
              <span style={{ width: 14, height: 10, background: l.color, borderRadius: 2 }} /> {l.icon} {l.label}
            </span>
          ))}
        </div>
        <table className="grid-table compact" style={{ marginTop: "3mm" }}>
          <thead>
            <tr>
              <th>Passage</th>
              {a.stats.map((s) => (
                <th key={s.pass.number} className="num">
                  {hm(s.pass.hour)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Occupées</th>
              {a.stats.map((s) => (
                <td key={s.pass.number} className="num">
                  {s.surveyed ? s.occupied : ""}
                </td>
              ))}
            </tr>
            <tr>
              <th>Taux</th>
              {a.stats.map((s) => (
                <td key={s.pass.number} className="num">
                  {s.surveyed ? pct(s.pct) : ""}
                </td>
              ))}
            </tr>
            <tr>
              <th>Hors case</th>
              {a.stats.map((s) => (
                <td key={s.pass.number} className="num">
                  {s.surveyed ? s.offSpot : ""}
                </td>
              ))}
            </tr>
            <tr>
              <th>Entrées / sorties</th>
              {a.stats.map((s) => (
                <td key={s.pass.number} className="num">
                  {s.surveyed ? `+${s.arrivals} / −${s.departures}` : ""}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </section>

      <section className="sheet">
        <h2>3. Durées de stationnement</h2>
        <p className="muted">Véhicules présents à chaque passage, empilés par classe de durée de leur stationnement (du bas vers le haut : ventouses, sorties, entrées, puis des plus longues aux plus courtes).</p>
        <DurationChart a={a} unit="veh" height={330} />
        <DurationLegend />
        <table className="grid-table compact" style={{ marginTop: "4mm" }}>
          <thead>
            <tr>
              <th>Classe</th>
              <th className="num">Stationnements</th>
              <th className="num">Part</th>
            </tr>
          </thead>
          <tbody>
            {DURATION_CLASSES.map((d) => (
              <tr key={d.id}>
                <td>
                  <span className="swatch" style={{ background: `var(--c-${d.id})` }} /> {d.label}
                </td>
                <td className="num">{classes.get(d.id) ?? 0}</td>
                <td className="num">{totalSessions ? pct((classes.get(d.id) ?? 0) / totalSessions) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="sheet">
        <h2>4. Ratios CERTU</h2>
        <table className="grid-table compact">
          <thead>
            <tr>
              <th>Indicateur</th>
              <th className="num">Valeur</th>
              <th>Lecture</th>
            </tr>
          </thead>
          <tbody>
            {rs.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.label}</strong>
                  <div className="tiny muted">{r.formula}</div>
                </td>
                <td className="num">{r.level !== "neutral" ? <LevelBadge level={r.level}>{` ${r.display}`}</LevelBadge> : r.display}</td>
                <td className="tiny">{r.diagnostic}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 style={{ marginTop: "6mm" }}>Tronçons les plus pénalisés par les voitures-ventouses</h3>
        <VentouseTable rank={rank} />
      </section>

      <section className="sheet">
        <h2>5. Points noirs du stationnement hors case</h2>
        <div className="map-static">
          <StaticMap b={b} kind="hors_case" a={a} ind={ind} peakHour={peak?.pass.hour ?? null} base="ortho" onReady={() => setMaps((n) => n + 1)} />
        </div>
        <div className="legend" style={{ marginTop: "2mm" }}>
          <span className="item">
            <span style={{ width: 10, height: 10, borderRadius: 5, background: "#5b2a86" }} /> véhicule hors case relevé (taille : nombre de relevés)
          </span>
        </div>
        <h2 style={{ marginTop: "6mm" }}>6. Recommandations</h2>
        <div className="col" style={{ gap: "2.5mm" }}>
          {recs.map((r, i) => (
            <div key={i} className="rec">
              <LevelBadge level={r.level}>{r.level === "good" ? " Atout" : r.level === "warning" ? " Vigilance" : " Priorité"}</LevelBadge>
              <div>
                <strong>{r.title}</strong>
                <div>{r.text}</div>
              </div>
            </div>
          ))}
        </div>
        <h3 style={{ marginTop: "6mm" }}>Méthode et intégrité</h3>
        <p className="tiny">
          Relevés horaires sur circuits à pied, rapprochement des véhicules entre passages (notation « = », fragments de plaque tronqués ou empreinte visuelle), classes de durée
          et ratios selon le guide CERTU des enquêtes de stationnement. Aucune plaque complète ni image n'est conservée. Empreinte SHA-256 du jeu de données : <code>{hash ?? "…"}</code>
          {c.lock_hash ? (c.lock_hash === hash ? " — conforme au scellement." : " — différente du scellement : données modifiées depuis la certification.") : "."}
        </p>
      </section>
    </div>
  );
}

function CoverKpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="cover-kpi">
      <div className="tiny muted">{label}</div>
      <div style={{ fontSize: "1.6rem", fontWeight: 700 }}>{value}</div>
      <div className="tiny">{sub}</div>
    </div>
  );
}

export function VentouseTable({ rank }: { rank: ReturnType<typeof ventouseRanking> }) {
  if (!rank.length) return <p className="muted">Aucun tronçon relevé.</p>;
  return (
    <table className="grid-table compact">
      <thead>
        <tr>
          <th>Tronçon</th>
          <th>Densité commerciale</th>
          <th className="num">Capacité</th>
          <th className="num">Places immobilisées</th>
          <th className="num">Part</th>
          <th className="num">Clients potentiels / jour</th>
        </tr>
      </thead>
      <tbody>
        {rank.map((r) => (
          <tr key={r.ind.troncon_id ?? r.ind.troncon}>
            <td>
              <strong>{r.ind.troncon}</strong> {r.ind.rue}
            </td>
            <td>{r.densite ? `${r.densite}${r.commercial ? " (commerçant)" : ""}` : "—"}</td>
            <td className="num">{r.ind.capacite}</td>
            <td className="num">{r.immobilised}</td>
            <td className="num">{r.share > 0.3 ? <LevelBadge level="critical">{` ${pct(r.share)}`}</LevelBadge> : pct(r.share)}</td>
            <td className="num">+{r.lostClients}</td>
          </tr>
        ))}
      </tbody>
      <caption className="tiny" style={{ captionSide: "bottom", textAlign: "left", paddingTop: 4 }}>
        Places immobilisées : ventouses (présentes du premier au dernier passage) et stationnements de plus de 8 h. Clients potentiels : ces places tournant à {STANDARD_ROTATION}{" "}
        véhicules par jour au lieu d'un.
      </caption>
    </table>
  );
}

function StaticMap({ b, kind, a, ind, peakHour, base, onReady }: { b: CampaignBundle; kind: "offre" | "occupation" | "hors_case"; a: Analysis; ind: TronconIndicator[]; peakHour: string | null; base: BaseId; onReady: () => void }) {
  const done = useRef(false);
  return (
    <MapView
      center={b.campaign.center}
      zoom={b.campaign.zoom}
      base={base}
      showBaseSwitch={false}
      interactive={false}
      onReady={(m) => {
        const spots = b.spots.filter((s) => !s.deleted);
        const g = L.layerGroup().addTo(m);
        const occT = new Map(ind.map((r) => [r.troncon_id ?? "", peakHour ? r.occupation[peakHour] : r.taux_moyen] as const));
        for (const s of spots) {
          if (kind === "offre") {
            const sh = spotShape(s, regulationStyle(s));
            if (spots.length <= 150) sh.bindTooltip(s.code, { permanent: true, direction: "center", className: "spot-label" });
            sh.addTo(g);
          } else if (kind === "occupation") {
            const v = occT.get(s.troncon_id ?? "") ?? null;
            const color = v == null ? "#8a908c" : occColor(v);
            spotShape(s, { color, weight: 2, fillColor: color, fillOpacity: v == null ? 0.15 : 0.6 }).addTo(g);
          } else spotShape(s, { color: "#ffffff", weight: 1.5, fillColor: "#ffffff", fillOpacity: 0.25 }).addTo(g);
        }
        if (kind === "occupation") {
          for (const t of b.troncons.filter((x) => !x.deleted)) {
            const v = occT.get(t.id);
            if (v == null) continue;
            const pts = t.geom.coordinates.map(([x, y]) => [y, x] as LatLng);
            const mid = centroid(t.geom);
            L.polyline(pts, { color: occColor(v), weight: 4, opacity: 0.5 }).addTo(g);
            L.marker(mid, { icon: L.divIcon({ className: "spot-label", html: `<span>${t.code} · ${Math.round(v * 100)} %</span>`, iconSize: [80, 14] }) }).addTo(g);
          }
        }
        if (kind === "hors_case") {
          const groups = new Map<string, { p: LatLng; n: number }>();
          for (const o of a.match.sessions.filter((s) => s.kind === "hors_case").flatMap((s) => s.obs)) {
            const sp = spots.find((s) => s.id === (o.section_id ?? o.spot_id));
            const p: LatLng | null = o.lat != null && o.lng != null ? [o.lat, o.lng] : sp ? sp.center : null;
            if (!p) continue;
            const k = sp?.id ?? `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
            const cur = groups.get(k) ?? { p, n: 0 };
            cur.n++;
            groups.set(k, cur);
          }
          for (const { p, n } of groups.values())
            L.circleMarker(p, { radius: 5 + Math.min(10, n * 1.5), color: "#ffffff", weight: 2, fillColor: "#5b2a86", fillOpacity: 0.85 })
              .bindTooltip(String(n), { permanent: true, direction: "center", className: "spot-label" })
              .addTo(g);
        }
        const bb = boundsOf(spots as Spot[]);
        if (bb) m.fitBounds(bb, { padding: [24, 24], maxZoom: 20 });
        m.whenReady(() => {
          if (done.current) return;
          done.current = true;
          setTimeout(onReady, 400);
        });
      }}
    />
  );
}
