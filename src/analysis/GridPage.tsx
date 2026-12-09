import { useMemo, useState } from "react";
import { download, Empty, fmtTime, fr, Kpi, Modal, pct, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { canWrite, getSession, nowIso, put, softDelete } from "../db/store";
import { analyse, DURATION_CLASSES, hoursLabel, type GridCell, type GridRow } from "../lib/analysis";
import { gridToCsv } from "../lib/csv";
import { INFRACTIONS, OBS_STATUS, regulationOf, VEHICLE_COLORS, VEHICLE_TYPES } from "../lib/labels";
import { toFragment, type FragmentRule } from "../lib/plate";
import { AMBIGUOUS_MIN, MERGE_THRESHOLD, obsIdentifier, sigLongLabel, type Ambiguity } from "../lib/matching";
import type { MatchDecision, Observation, ObsStatus, VehicleColor, VehicleType } from "../types";

const RULE_LABEL: Record<string, string> = {
  egal: "« = » saisi par l'enquêteur",
  plaque: "fragment de plaque identique",
  empreinte: "empreinte visuelle (score ≥ 0,80)",
  illisible: "continuité d'un illisible (règle 4)",
  decision: "décision de la console",
};

/**
 * Grille occupation–rotation (US-50), places × heures (US-51) et console des cas ambigus (US-48).
 * Recalculée à chaque modification (saisie terrain synchronisée, décision de rapprochement).
 */
export default function GridPage() {
  const b = useCampaign();
  const [circuitId, setCircuitId] = useState("all");
  const [display, setDisplay] = useState<"egal" | "identifiant">("egal");
  const [sel, setSel] = useState<{ row: GridRow; i: number } | null>(null);
  const toast = useToast();
  const a = useMemo(() => analyse(b, { circuitIds: circuitId === "all" ? null : [circuitId], display }), [b, circuitId, display]);
  const step = a.stepMin;
  const decisions = useMemo(() => new Map(b.decisions.filter((d) => !d.deleted).map((d) => [`${d.obs_a}|${d.obs_b}`, d] as const)), [b.decisions]);
  const editable = canWrite("decisions") && !b.campaign.locked;
  const surveyed = a.stats.filter((s) => s.surveyed).length;
  const sessions = a.match.sessions.filter((s) => s.kind !== "hors_case");
  const ambiguities = [...a.match.ambiguities].sort((x, y) => y.score - x.score);

  const decide = async (obsA: string, obsB: string, decision: MatchDecision["decision"]) => {
    const d: MatchDecision = { id: `${b.campaign.id}:dec:${obsA}|${obsB}`, campaign_id: b.campaign.id, updated_at: "", obs_a: obsA, obs_b: obsB, decision, by: null };
    try {
      await put("decisions", { ...d, deleted: false });
      toast.show(decision === "fusionner" ? "Fusionné : même véhicule — durées recalculées" : "Séparé : nouveau véhicule — durées recalculées");
    } catch (e: any) {
      toast.show(e.message);
    }
  };

  const exportGrid = () => {
    const csv = gridToCsv(
      a.rows.map((r) => ({ code: r.spot.code, regulation: regulationOf(r.spot.regulation).label, cells: r.cells.map((c) => (c.kind === "libre" ? "Libre" : c.text)) })),
      a.passes,
      [
        { label: "Occupées", values: a.stats.map((s) => (s.surveyed ? `${s.occupied} / ${s.capacity}` : "")) },
        { label: "Taux d'occupation", values: a.stats.map((s) => (s.surveyed ? pct(s.pct) : "")) },
        { label: "Hors case", values: a.stats.map((s) => (s.surveyed ? String(s.offSpot) : "")) },
        { label: "Entrées", values: a.stats.map((s) => (s.surveyed ? String(s.arrivals) : "")) },
        { label: "Sorties", values: a.stats.map((s) => (s.surveyed ? String(s.departures) : "")) },
      ],
    );
    download(`${b.campaign.study_id}_grille_rotation.csv`, csv, "text/csv;charset=utf-8");
  };

  // places × heures par réglementation, tronçon et classe d'usager (US-51)
  const ph = useMemo(() => {
    const byReg = new Map<string, number>();
    const byTroncon = new Map<string, number>();
    for (const s of a.spots) {
      const v = a.placeHoursBySpot.get(s.id) ?? 0;
      const reg = regulationOf(s.regulation).label;
      byReg.set(reg, (byReg.get(reg) ?? 0) + v);
      const t = b.troncons.find((x) => x.id === s.troncon_id);
      const tk = t ? `${t.code} — ${t.street}` : "Sans tronçon";
      byTroncon.set(tk, (byTroncon.get(tk) ?? 0) + v);
    }
    const byClass = new Map<string, number>();
    for (const s of sessions) {
      const c = a.sessionClass.get(s.id)!;
      const label = DURATION_CLASSES.find((d) => d.id === c)?.short ?? c;
      byClass.set(label, (byClass.get(label) ?? 0) + (s.passes.length * step) / 60);
    }
    return { byReg, byTroncon, byClass };
  }, [a, b.troncons, sessions, step]);

  if (!b.spots.length) return <div className="page"><Empty>Aucune place inventoriée : commencez par l'inventaire.</Empty></div>;

  return (
    <div className="page">
      <div className="row between">
        <div>
          <h1>Grille occupation–rotation</h1>
          <p className="muted">
            Places en lignes, passages en colonnes. « = » : même véhicule qu'au passage précédent ; surlignage : véhicule remplacé sans vacance.
          </p>
        </div>
        <div className="row">
          <select value={circuitId} onChange={(e) => setCircuitId(e.target.value)} aria-label="Circuit">
            <option value="all">Tous les circuits</option>
            {b.circuits.filter((c) => !c.deleted).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="seg" role="group" aria-label="Affichage des cellules">
            <button className={display === "egal" ? "active" : ""} onClick={() => setDisplay("egal")}>
              Notation « = »
            </button>
            <button className={display === "identifiant" ? "active" : ""} onClick={() => setDisplay("identifiant")}>
              Identifiants
            </button>
          </div>
          <button onClick={exportGrid}>⇩ Grille CSV</button>
        </div>
      </div>

      <div className="cols-4" style={{ margin: "0.6rem 0 1rem" }}>
        <Kpi label="Places et sections analysées" value={a.rows.length} sub={`capacité ${a.totalCapacity} places`} />
        <Kpi label="Passages relevés" value={`${surveyed} / ${a.passes.length}`} sub={`pas de ${step} min`} />
        <Kpi label="Stationnements reconstitués" value={sessions.length} sub={`${fr(a.placeHours, 1)} places × heures`} />
        <Kpi label="Cas ambigus à trancher" value={ambiguities.length} sub={ambiguities.length ? "voir la console ci-dessous" : "aucun"} />
      </div>

      <div className="table-wrap" style={{ maxHeight: "70vh" }}>
        <table className="grid-table">
          <thead>
            <tr>
              <th style={{ left: 0, zIndex: 3, position: "sticky" }}>Place / Section</th>
              <th>Réglementation</th>
              {a.passes.map((p, i) => (
                <th key={p.number} style={{ opacity: a.stats[i].surveyed ? 1 : 0.55 }} title={p.label}>
                  {p.hour.replace(":00", " h")}
                </th>
              ))}
              <th title="Occupation cumulée (US-51)">Places × h</th>
            </tr>
          </thead>
          <tbody>
            {a.rows.map((r) => (
              <tr key={r.spot.id}>
                <th>
                  {r.spot.code}
                  {r.spot.kind === "section_non_materialisee" && <span className="tiny"> · section</span>}
                </th>
                <td style={{ textAlign: "left" }} title={regulationOf(r.spot.regulation).label}>
                  {regulationOf(r.spot.regulation).code}
                </td>
                {r.cells.map((c, i) => (
                  <td
                    key={i}
                    className={`${c.kind} ${c.changed ? "changed" : ""}`}
                    title={c.title}
                    onClick={() => c.kind !== "non_releve" && setSel({ row: r, i })}
                    style={{ cursor: c.kind !== "non_releve" ? "pointer" : undefined }}
                  >
                    {cellText(c)}
                  </td>
                ))}
                <td className="num">{fr(a.placeHoursBySpot.get(r.spot.id) ?? 0, 2)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Occupées</th>
              <td />
              {a.stats.map((s) => (
                <td key={s.pass.number}>{s.surveyed ? `${s.occupied} / ${s.capacity}` : ""}</td>
              ))}
              <td className="num">{fr(a.placeHours, 1)}</td>
            </tr>
            <tr>
              <th>Taux</th>
              <td />
              {a.stats.map((s) => (
                <td key={s.pass.number}>{s.surveyed ? pct(s.pct) : ""}</td>
              ))}
              <td />
            </tr>
            <tr>
              <th>Hors case</th>
              <td />
              {a.stats.map((s) => (
                <td key={s.pass.number}>{s.surveyed ? s.offSpot : ""}</td>
              ))}
              <td />
            </tr>
            <tr>
              <th>Entrées / sorties</th>
              <td />
              {a.stats.map((s, i) => (
                <td key={s.pass.number}>{s.surveyed && i > 0 && a.stats[i - 1].surveyed ? `+${s.arrivals} / −${s.departures}` : ""}</td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="legend" style={{ marginTop: "0.5rem" }}>
        <span className="item">
          <span className="swatch" style={{ background: "var(--changed)" }} /> Véhicule remplacé sans vacance
        </span>
        <span className="item">
          <span className="swatch" style={{ background: "var(--hatch)" }} /> Neutralisée / exempté (hors capacité)
        </span>
        <span className="item">↔ véhicule à cheval sur deux places</span>
        <span className="item">ILLISIBLE : compté occupé, exclu des durées s'il est isolé</span>
      </div>

      <h2 style={{ marginTop: "1.6rem" }}>Console des cas ambigus (US-48)</h2>
      <p className="muted">
        Couples consécutifs dont le score d'empreinte est entre {fr(AMBIGUOUS_MIN, 2)} et {fr(MERGE_THRESHOLD - 0.01, 2)}, du plus incertain au moins incertain. Une décision
        prime sur les règles automatiques et recalcule immédiatement durées et graphiques.
      </p>
      {ambiguities.length ? (
        <div className="col">
          {ambiguities.map((amb) => (
            <AmbiguityRow key={amb.a.id + amb.b.id} amb={amb} b={b} editable={editable} onDecide={decide} />
          ))}
        </div>
      ) : (
        <Empty>Aucun cas ambigu : tous les rapprochements sont certains (« = », fragment identique ou score ≥ 0,80) ou exclus.</Empty>
      )}
      {decisions.size > 0 && (
        <details className="card flat" style={{ marginTop: "0.8rem" }}>
          <summary>{decisions.size} décision(s) enregistrée(s)</summary>
          {[...decisions.values()].map((d) => {
            const oa = b.observations.find((o) => o.id === d.obs_a);
            const ob = b.observations.find((o) => o.id === d.obs_b);
            const sp = b.spots.find((s) => s.id === (ob?.spot_id ?? oa?.spot_id));
            return (
              <div key={d.id} className="row between" style={{ padding: "0.3rem 0", borderBottom: "1px dashed var(--line)" }}>
                <span>
                  {sp?.code ?? "?"} · {oa?.pass_hour} → {ob?.pass_hour} : <strong>{d.decision === "fusionner" ? "même véhicule" : "véhicules différents"}</strong>
                </span>
                {editable && (
                  <button className="small" onClick={() => softDelete("decisions", d.id)}>
                    Annuler la décision
                  </button>
                )}
              </div>
            );
          })}
        </details>
      )}

      <h2 style={{ marginTop: "1.6rem" }}>Occupation en places × heures (US-51)</h2>
      <p className="muted">
        Chaque observation d'un véhicule vaut {fr(step / 60, 2)} place × heure (pas de {step} min).
      </p>
      <div className="cols-3">
        <PhTable title="Par réglementation" data={ph.byReg} />
        <PhTable title="Par tronçon" data={ph.byTroncon} />
        <PhTable title="Par classe d'usager (durée)" data={ph.byClass} />
      </div>

      {sel && <CellDetail sel={sel} a={a} b={b} decisions={decisions} editable={editable} onDecide={decide} onClose={() => setSel(null)} />}
      {toast.node}
    </div>
  );
}

function cellText(c: GridCell) {
  if (c.kind === "non_releve") return c.text;
  return c.text;
}

function PhTable({ title, data }: { title: string; data: Map<string, number> }) {
  const rows = [...data.entries()].sort((x, y) => y[1] - x[1]);
  const total = rows.reduce((s, r) => s + r[1], 0);
  return (
    <div className="card flat">
      <h3>{title}</h3>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} style={{ borderBottom: "1px solid var(--line)" }}>
              <td style={{ padding: "0.25rem 0" }}>{k}</td>
              <td className="num" style={{ textAlign: "right" }}>
                {fr(v, 1)}
              </td>
            </tr>
          ))}
          <tr>
            <td style={{ padding: "0.25rem 0", fontWeight: 600 }}>Total</td>
            <td className="num" style={{ textAlign: "right", fontWeight: 600 }}>
              {fr(total, 1)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function obsLine(o: Observation) {
  const id = obsIdentifier(o);
  const sig = sigLongLabel(o.vehicle_sig);
  return [OBS_STATUS[o.status], id && id !== sig ? id : null, sig || null].filter(Boolean).join(" · ");
}

function AmbiguityRow({ amb, b, editable, onDecide }: { amb: Ambiguity; b: ReturnType<typeof useCampaign>; editable: boolean; onDecide: (a: string, b: string, d: MatchDecision["decision"]) => void }) {
  const spot = b.spots.find((s) => s.id === amb.b.spot_id);
  return (
    <div className="card flat row between">
      <div className="row" style={{ gap: "1rem" }}>
        <strong style={{ fontSize: "1.2rem", minWidth: "3.2rem" }}>{spot?.code ?? "?"}</strong>
        <div>
          <div>
            <span className="tiny">{amb.a.pass_hour}</span> {obsLine(amb.a)}
          </div>
          <div>
            <span className="tiny">{amb.b.pass_hour}</span> {obsLine(amb.b)}
          </div>
        </div>
        <div title="Score d'empreinte : 0,45 catégorie + 0,35 couleur + 0,20 modèle">
          <div className="tiny">Score</div>
          <strong className="num">{fr(amb.score, 2)}</strong>
        </div>
      </div>
      {editable && (
        <div className="row">
          <button className="primary" onClick={() => onDecide(amb.a.id, amb.b.id, "fusionner")}>
            Fusionner (même véhicule)
          </button>
          <button onClick={() => onDecide(amb.a.id, amb.b.id, "separer")}>Séparer (nouveau véhicule)</button>
        </div>
      )}
    </div>
  );
}

function CellDetail({
  sel,
  a,
  b,
  decisions,
  editable,
  onDecide,
  onClose,
}: {
  sel: { row: GridRow; i: number };
  a: ReturnType<typeof analyse>;
  b: ReturnType<typeof useCampaign>;
  decisions: Map<string, MatchDecision>;
  editable: boolean;
  onDecide: (a: string, b: string, d: MatchDecision["decision"]) => void;
  onClose: () => void;
}) {
  const { i } = sel;
  // relit la ligne dans l'analyse courante : la fenêtre reflète aussitôt une correction ou un arbitrage
  const row = a.rows.find((r) => r.spot.id === sel.row.spot.id) ?? sel.row;
  const cell = row.cells[i];
  const pass = a.passes[i];
  const prevCell = i > 0 ? row.cells[i - 1] : null;
  const prevVeh = (prevCell?.obs ?? []).filter((o) => o.status === "occupee");
  const curVeh = cell.obs.filter((o) => o.status === "occupee");
  const offspots = b.observations.filter((o) => !o.deleted && o.is_off_spot && o.section_id === row.spot.id && o.pass_number === pass.number);
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Modal title={`${row.spot.code} — ${pass.label}`} onClose={onClose}>
      <div className="col">
        {cell.obs.map((o) => (
          <div key={o.id} className="card flat">
            <div className="row between">
              <strong>{obsLine(o)}</strong>
              <span className="tiny">observé à {fmtTime(o.observed_at)}</span>
            </div>
            <div className="tiny">
              {o.lat != null ? `GPS ${o.lat.toFixed(6)}, ${o.lng?.toFixed(6)} ± ${o.accuracy ?? "?"} m` : "Sans position (centre de la place)"} · saisie {o.input ?? "?"}
              {o.surveyor ? ` par ${o.surveyor}` : ""}
              {o.was_corrected ? ` · corrigée à ${fmtTime(o.corrected_at)}` : ""}
              {o.slot === "B" ? " · 2e véhicule (B)" : ""}
              {o.linked_spot_ids?.length ? " · à cheval sur la place suivante" : ""}
              {o.synced_at ? ` · reçue par le serveur à ${fmtTime(o.synced_at)}` : " · en attente de synchronisation"}
            </div>
            {o.field_value && (
              <div className="tiny" style={{ marginTop: "0.3rem" }}>
                Valeur terrain : <strong>{obsLine({ ...o, ...o.field_value } as Observation)}</strong> · corrigée par {o.corrected_by ?? "?"} le {o.corrected_at ? new Date(o.corrected_at).toLocaleString("fr-FR") : "?"} · motif : « {o.correction_reason} »
              </div>
            )}
            {editable && o.status !== "hors_case" &&
              (editing === o.id ? (
                <CorrectionForm o={o} b={b} onDone={() => setEditing(null)} />
              ) : (
                <button className="small" style={{ marginTop: "0.4rem" }} onClick={() => setEditing(o.id)}>
                  Corriger (back-office)
                </button>
              ))}
          </div>
        ))}
        {cell.sessions.map((s) => {
          const cls = DURATION_CLASSES.find((d) => d.id === a.sessionClass.get(s.id));
          return (
            <div key={s.id} className="notice">
              Stationnement <strong>{s.label || "véhicule"}</strong> : vu {s.passes.length} fois ({a.passes.filter((p) => s.passes.includes(p.number)).map((p) => p.hour).join(", ")}), durée{" "}
              {s.excludeFromDurations ? "exclue (illisible isolé)" : hoursLabel(s.durationMin)} → <strong>{cls?.label}</strong>
              {s.links.length ? <div className="tiny">Liens : {[...new Set(s.links.map((l) => RULE_LABEL[l.rule]))].join(", ")}</div> : null}
            </div>
          );
        })}
        {editable && prevVeh.length > 0 && curVeh.length > 0 && (
          <div className="card flat">
            <h3>Forcer le rapprochement avec {a.passes[i - 1].hour}</h3>
            {prevVeh.map((pa) =>
              curVeh.map((cb) => {
                const d = decisions.get(`${pa.id}|${cb.id}`);
                return (
                  <div key={pa.id + cb.id} className="row between" style={{ padding: "0.25rem 0" }}>
                    <span className="tiny">
                      {obsIdentifier(pa) || "?"} → {obsIdentifier(cb) || "?"}
                      {d ? ` · décision : ${d.decision === "fusionner" ? "même véhicule" : "différents"}` : ""}
                    </span>
                    <span className="row">
                      <button className="small" onClick={() => onDecide(pa.id, cb.id, "fusionner")}>
                        = Même véhicule
                      </button>
                      <button className="small" onClick={() => onDecide(pa.id, cb.id, "separer")}>
                        Véhicules différents
                      </button>
                    </span>
                  </div>
                );
              }),
            )}
          </div>
        )}
        {offspots.length > 0 && (
          <div className="notice warn">
            {offspots.length} hors-case rattaché(s) à {row.spot.code} : {offspots.map((o) => INFRACTIONS.find((x) => x.id === o.infraction)?.label ?? o.infraction).join(", ")}
          </div>
        )}
      </div>
    </Modal>
  );
}

const CORRECTABLE: ObsStatus[] = ["libre", "occupee", "arret_manoeuvre", "neutralisee", "exempte"];

/**
 * Correction en back-office (US-67) : motif obligatoire ; la valeur terrain initiale est figée dans `field_value`
 * à la première correction, l'horodatage d'observation reste celui du terrain ; l'auteur et la date sont tracés
 * (et journalisés par le serveur).
 */
function CorrectionForm({ o, b, onDone }: { o: Observation; b: ReturnType<typeof useCampaign>; onDone: () => void }) {
  const c = b.campaign;
  const [status, setStatus] = useState<ObsStatus>(o.status);
  const [type, setType] = useState<string>(o.vehicle_sig?.type ?? "");
  const [couleur, setCouleur] = useState<string>(o.vehicle_sig?.couleur ?? "");
  const [frag, setFrag] = useState(o.plate_fragment ?? "");
  const [same, setSame] = useState(!!o.is_same_vehicle);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const visualOnly = c.id_mode === "RGPD_VISUAL_ONLY";
  const rule = (c.fragment_rule ?? "first4") as FragmentRule;
  const fragOut = frag.trim() ? toFragment(frag, rule) : null;
  const occ = status === "occupee";
  const save = async () => {
    if (reason.trim().length < 5) return setErr("Le motif de la correction est obligatoire (5 caractères au moins).");
    const field_value: Observation["field_value"] = o.field_value ?? {
      status: o.status,
      vehicle_sig: o.vehicle_sig ?? null,
      plate_fragment: o.plate_fragment ?? null,
      is_same_vehicle: !!o.is_same_vehicle,
      illegible: !!o.illegible,
      respect: o.respect ?? null,
    };
    const next: Observation = {
      ...o,
      status,
      vehicle_sig: occ ? { ...(o.vehicle_sig ?? {}), type: (type || null) as VehicleType | null, couleur: (couleur || null) as VehicleColor | null, source: "manuel" } : null,
      plate_fragment: occ && !visualOnly ? (fragOut?.fragment ?? null) : null,
      illegible: occ ? (fragOut?.fragment ? false : !!o.illegible) : false,
      is_same_vehicle: occ ? same : false,
      same_as_obs_id: occ && same ? (o.same_as_obs_id ?? null) : null,
      was_corrected: true,
      corrected_at: nowIso(),
      corrected_by: getSession().name,
      correction_reason: reason.trim(),
      field_value,
    };
    try {
      await put("observations", next);
      onDone();
    } catch (e) {
      setErr(String((e as Error)?.message ?? e));
    }
  };
  return (
    <div className="col" style={{ gap: "0.45rem", marginTop: "0.5rem", borderTop: "1px solid var(--line)", paddingTop: "0.5rem" }}>
      <div className="form-grid">
        <label className="field">
          État
          <select value={status} onChange={(e) => setStatus(e.target.value as ObsStatus)}>
            {CORRECTABLE.map((k) => (
              <option key={k} value={k}>
                {OBS_STATUS[k]}
              </option>
            ))}
          </select>
        </label>
        {occ && (
          <>
            <label className="field">
              Catégorie
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">—</option>
                {VEHICLE_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Couleur
              <select value={couleur} onChange={(e) => setCouleur(e.target.value)}>
                <option value="">—</option>
                {VEHICLE_COLORS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            {!visualOnly && (
              <label className="field">
                Fragment de plaque
                <input value={frag} onChange={(e) => setFrag(e.target.value)} autoComplete="off" />
                {fragOut && <span className="tiny">{fragOut.fromFullPlate ? `Plaque complète refusée : seul « ${fragOut.fragment} » sera conservé` : `Conservé : ${fragOut.fragment ?? "—"}`}</span>}
              </label>
            )}
          </>
        )}
      </div>
      {occ && (
        <label className="check tiny">
          <input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} /> Même véhicule qu'au passage précédent (« = »)
        </label>
      )}
      <label className="field">
        Motif de la correction (obligatoire)
        <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ex. : erreur de saisie confirmée par la fiche papier témoin" />
      </label>
      {err && <div className="notice warn tiny">{err}</div>}
      <div className="row">
        <button className="primary small" onClick={() => void save()} disabled={reason.trim().length < 5}>
          Enregistrer la correction
        </button>
        <button className="small ghost" onClick={onDone}>
          Annuler
        </button>
        <span className="tiny muted">La valeur terrain initiale est conservée ; l'horodatage d'observation ne change pas.</span>
      </div>
    </div>
  );
}
