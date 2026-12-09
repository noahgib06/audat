import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { niceMax, Tooltip, useWidth } from "../analysis/charts";
import { download, Empty, fr, Kpi, LevelBadge, Tabs, useToast } from "../components/ui";
import { loadBundle } from "../db/local";
import { canWrite, purgeLocalCampaign, put, ROLES, usePendingCount, useCampaigns, useSession, type Role } from "../db/store";
import { apiGet, apiPost, login, logout, useSyncState } from "../db/sync";
import {
  campaignMetrics,
  followUpCsv,
  followUpHtml,
  INDICATORS,
  paidPer1000Level,
  peerGroup,
  sectorNames,
  shortDate,
  trendOf,
  WHOLE,
  type IndicatorDef,
  type Metrics,
} from "../lib/observatory";
import type { Campaign, CampaignBundle, TableName } from "../types";
import { loadScenario } from "./Home";

/* Administration : accès et rôles (US-69), organisations et vue consolidée (US-68), observatoire pluriannuel (US-70). */

type Tab = "acces" | "organisations" | "observatoire";

export default function Admin() {
  const [tab, setTab] = useState<Tab>("acces");
  return (
    <div className="main">
      <div className="page">
        <h1>Administration et observatoire</h1>
        <Tabs
          tabs={[
            { id: "acces", label: "Accès et rôles" },
            { id: "organisations", label: "Organisations et vue consolidée" },
            { id: "observatoire", label: "Observatoire pluriannuel" },
          ]}
          value={tab}
          onChange={setTab}
        />
        <div style={{ marginTop: "1rem" }}>
          {tab === "acces" && <Access />}
          {tab === "organisations" && <Organisations />}
          {tab === "observatoire" && <Observatory />}
        </div>
      </div>
    </div>
  );
}

const roleLabel = (r: string) => ROLES.find((x) => x.id === r)?.label ?? r;

interface ServerUser {
  id: string;
  name: string;
  role: Role;
  tenant_id: string;
  created_at: string;
}
interface Tenant {
  id: string;
  name: string;
  created_at?: string;
}

/** Comptes et organisations du serveur, pour l'administrateur. */
function useDirectory() {
  const s = useSession();
  const sync = useSyncState();
  const [dir, setDir] = useState<{ users: ServerUser[]; tenants: Tenant[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const allowed = sync.server && s.role === "admin" && (!sync.auth || !!s.token);
  useEffect(() => {
    if (!allowed) return setDir(null);
    let live = true;
    apiGet("/api/admin/users")
      .then((r) => live && (setDir(r), setError(null)))
      .catch((e) => live && setError(String(e?.message ?? e)));
    return () => {
      live = false;
    };
  }, [allowed, tick, s.token]);
  return { dir, error, allowed, reload: () => setTick((t) => t + 1) };
}

/* ======================= US-69 — accès et rôles ======================= */

function Access() {
  const s = useSession();
  const sync = useSyncState();
  const toast = useToast();
  const pending = usePendingCount();
  const campaigns = useCampaigns();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mode = !sync.server
    ? "Serveur non joignable : l'appareil travaille hors ligne avec le rôle choisi en haut de page."
    : sync.auth
      ? "Serveur avec authentification : chaque requête porte un jeton signé, et le serveur filtre chaque lecture et chaque écriture."
      : "Mode atelier : le serveur n'exige pas d'authentification (lancer avec AUTH=on pour l'imposer). Le rôle se simule en haut de page.";
  const doLogin = async () => {
    setBusy(true);
    setErr(null);
    try {
      const u = await login(name.trim(), pin);
      toast.show(`Connecté : ${u.name}, ${roleLabel(u.role)}`);
      setPin("");
    } catch (e) {
      setErr(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };
  const purge = async () => {
    if (pending) return;
    if (!confirm("Effacer toutes les campagnes stockées sur cet appareil ? Les données synchronisées restent sur le serveur.")) return;
    for (const c of campaigns ?? []) await purgeLocalCampaign(c.id);
    toast.show("Données locales effacées");
  };
  return (
    <div className="col" style={{ gap: "1rem" }}>
      <div className="cols-2" style={{ alignItems: "start" }}>
        <div className="card col" style={{ gap: "0.6rem" }}>
          <h2>Session</h2>
          <table className="kv">
            <tbody>
              <tr>
                <th>Identité</th>
                <td>{s.name}</td>
              </tr>
              <tr>
                <th>Rôle</th>
                <td>
                  {roleLabel(s.role)} <span className="tiny muted">— {ROLES.find((r) => r.id === s.role)?.hint}</span>
                </td>
              </tr>
              <tr>
                <th>Organisation</th>
                <td>{s.scope ? "Accès limité à un circuit (QR code)" : s.token ? (s.tenant_id ?? "default") : "— (pas de session serveur)"}</td>
              </tr>
            </tbody>
          </table>
          <p className="tiny muted">{mode}</p>
          {sync.server && sync.auth && !s.token && (
            <div className="col" style={{ gap: "0.4rem" }}>
              <div className="row">
                <input placeholder="Identifiant" value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" />
                <input placeholder="Code PIN" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void doLogin()} autoComplete="current-password" />
                <button className="primary" disabled={busy || !name.trim() || !pin} onClick={() => void doLogin()}>
                  Se connecter
                </button>
              </div>
              {err && <div className="notice warn tiny">{err}</div>}
            </div>
          )}
          {s.token && (
            <div className="row">
              <button onClick={() => void logout().then(() => toast.show("Session fermée"))}>Se déconnecter</button>
              <button className="ghost" disabled={pending > 0} onClick={() => void purge()} title={pending ? `${pending} modification(s) pas encore envoyée(s) au serveur` : "Recommandé sur un poste partagé"}>
                Effacer les données de cet appareil
              </button>
            </div>
          )}
        </div>
        <Users />
      </div>
      <RightsMatrix />
      {toast.node}
    </div>
  );
}

const TABLE_LABELS: [TableName, string][] = [
  ["campaigns", "Campagne : paramètres, périmètre, calendrier"],
  ["spots", "Inventaire des places et sections"],
  ["troncons", "Tronçons de voie"],
  ["sectors", "Secteurs"],
  ["circuits", "Circuits et QR codes"],
  ["observations", "Observations terrain"],
  ["passruns", "Début et fin des passages"],
  ["papers", "Saisie des feuilles papier"],
  ["decisions", "Arbitrages de rapprochement"],
  ["surveys", "Autres enquêtes CERTU"],
];

function RightsMatrix() {
  const cell = (ok: boolean | string) =>
    ok === true ? (
      <span aria-label="autorisé">✓</span>
    ) : ok === false ? (
      <span className="muted" aria-label="refusé">
        —
      </span>
    ) : (
      <span className="tiny">{ok}</span>
    );
  const extra: [string, (r: Role) => boolean | string][] = [
    ["Tableaux de bord, simulateurs, rapport", () => true],
    ["Voir les fragments de plaque", (r) => r !== "elu"],
    ["Périmètre des données", (r) => (r === "admin" ? "toutes organisations" : r === "enqueteur" ? "son circuit (QR code)" : "son organisation")],
    ["Verrouiller et certifier une campagne", (r) => r === "admin" || r === "charge_etudes"],
    ["Comptes et organisations", (r) => r === "admin"],
  ];
  return (
    <div className="card">
      <h2>Matrice des droits</h2>
      <p className="tiny muted">
        Les mêmes règles s'appliquent dans l'interface (boutons et formulaires désactivés) et sur le serveur, ligne par ligne, à chaque synchronisation et à chaque appel d'API : organisation de la campagne,
        campagne et circuit du QR code, table et type d'enregistrement. Les élus reçoivent des observations sans fragment de plaque.
      </p>
      <div className="table-wrap">
        <table className="grid-table">
          <thead>
            <tr>
              <th>Droit</th>
              {ROLES.map((r) => (
                <th key={r.id} className="num">
                  {r.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TABLE_LABELS.map(([t, label]) => (
              <tr key={t}>
                <td>{label}</td>
                {ROLES.map((r) => (
                  <td key={r.id} className="num">
                    {cell(t === "surveys" && r.id === "enqueteur" ? "recherche, cordon" : canWrite(t, r.id))}
                  </td>
                ))}
              </tr>
            ))}
            {extra.map(([label, f]) => (
              <tr key={label}>
                <td>
                  <strong>{label}</strong>
                </td>
                {ROLES.map((r) => (
                  <td key={r.id} className="num">
                    {cell(f(r.id))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Users() {
  const { dir, error, allowed, reload } = useDirectory();
  const sync = useSyncState();
  const toast = useToast();
  const [f, setF] = useState<{ name: string; role: Role; pin: string; tenant_id: string }>({ name: "", role: "enqueteur", pin: "", tenant_id: "default" });
  if (!allowed)
    return (
      <div className="card">
        <h2>Comptes</h2>
        <Empty>{!sync.server ? "La gestion des comptes passe par le serveur, injoignable pour l'instant." : "Réservé à l'administrateur connecté."}</Empty>
      </div>
    );
  const save = async () => {
    try {
      await apiPost("/api/admin/users", f);
      toast.show(`Compte ${f.name} enregistré`);
      setF({ ...f, name: "", pin: "" });
      reload();
    } catch (e) {
      toast.show(String((e as Error)?.message ?? e));
    }
  };
  const remove = async (u: ServerUser) => {
    if (!confirm(`Supprimer le compte ${u.name} ?`)) return;
    try {
      await apiPost("/api/admin/users/remove", { id: u.id });
      reload();
    } catch (e) {
      toast.show(String((e as Error)?.message ?? e));
    }
  };
  const pinOk = /^\d{4,8}$/.test(f.pin);
  return (
    <div className="card col" style={{ gap: "0.6rem" }}>
      <h2>Comptes</h2>
      {!sync.auth && <div className="notice tiny">Authentification désactivée : les comptes créés ici ne seront exigés qu'au prochain démarrage du serveur avec AUTH=on.</div>}
      {error && <div className="notice warn tiny">{error}</div>}
      {dir?.users.length ? (
        <div className="table-wrap">
          <table className="grid-table">
            <thead>
              <tr>
                <th>Identifiant</th>
                <th>Rôle</th>
                <th>Organisation</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {dir.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{roleLabel(u.role)}</td>
                  <td>{dir.tenants.find((t) => t.id === u.tenant_id)?.name ?? u.tenant_id}</td>
                  <td>
                    <button className="small ghost" onClick={() => void remove(u)} aria-label={`Supprimer ${u.name}`}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Aucun compte.</Empty>
      )}
      <div className="form-grid">
        <label className="field">
          Identifiant
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        <label className="field">
          Rôle
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Code PIN (4 à 8 chiffres)
          <input type="password" inputMode="numeric" value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value })} autoComplete="new-password" />
        </label>
        <label className="field">
          Organisation
          <select value={f.tenant_id} onChange={(e) => setF({ ...f, tenant_id: e.target.value })}>
            {(dir?.tenants ?? [{ id: "default", name: "Organisation par défaut" }]).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button className="primary" disabled={!f.name.trim() || !pinOk} onClick={() => void save()}>
        Créer ou mettre à jour le compte
      </button>
      <p className="tiny muted">Les enquêteurs n'ont pas besoin de compte : le QR code d'un circuit leur donne un jeton limité à ce circuit, valable 3 jours.</p>
      {toast.node}
    </div>
  );
}

/* ======================= Métriques de plusieurs campagnes ======================= */

const metricCache = new Map<string, Metrics>();

/** Charge les campagnes demandées et calcule leurs indicateurs (mis en cache tant que les données ne changent pas). */
function useMetrics(ids: string[], sector: string, population: number | null) {
  const [state, setState] = useState<{ bundles: Map<string, CampaignBundle>; metrics: Map<string, Metrics>; done: number; total: number }>({ bundles: new Map(), metrics: new Map(), done: 0, total: 0 });
  const key = ids.join("|");
  useEffect(() => {
    let live = true;
    (async () => {
      const bundles = new Map<string, CampaignBundle>();
      const metrics = new Map<string, Metrics>();
      setState({ bundles, metrics, done: 0, total: ids.length });
      let done = 0;
      for (const id of ids) {
        const b = await loadBundle(id);
        if (!live) return;
        if (b) {
          bundles.set(id, b);
          const stamp = b.observations.reduce((m, o) => (o.updated_at > m ? o.updated_at : m), b.campaign.updated_at);
          const k = `${id}|${sector}|${population ?? ""}|${b.observations.length}|${b.spots.length}|${stamp}`;
          let m = metricCache.get(k);
          if (!m) {
            await new Promise((r) => setTimeout(r, 0)); // laisse l'interface respirer entre deux analyses
            m = campaignMetrics(b, { sector, population });
            metricCache.set(k, m);
          }
          metrics.set(id, m);
        }
        done++;
        if (live) setState({ bundles: new Map(bundles), metrics: new Map(metrics), done, total: ids.length });
      }
    })();
    return () => {
      live = false;
    };
  }, [key, sector, population]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

const byDate = (x: Campaign, y: Campaign) => x.date_start.localeCompare(y.date_start) || x.created_at.localeCompare(y.created_at);

/* ======================= US-68 — organisations ======================= */

function Organisations() {
  const s = useSession();
  const campaigns = useCampaigns();
  const { dir, allowed, reload } = useDirectory();
  const toast = useToast();
  const [newName, setNewName] = useState("");
  const [latestOnly, setLatestOnly] = useState(true);
  const tenants: Tenant[] = useMemo(() => {
    const m = new Map<string, Tenant>((dir?.tenants ?? []).map((t) => [t.id, t]));
    for (const c of campaigns ?? []) {
      const id = c.tenant_id ?? "default";
      if (!m.has(id)) m.set(id, { id, name: id === "default" ? "Organisation par défaut" : id });
    }
    return [...m.values()];
  }, [dir, campaigns]);
  const list = useMemo(() => {
    const all = (campaigns ?? []).filter((c) => c.demo !== "jury").sort(byDate);
    if (!latestOnly) return all;
    const last = new Map<string, Campaign>();
    for (const c of all) last.set(c.insee || c.commune, c);
    return [...last.values()];
  }, [campaigns, latestOnly]);
  const { metrics, done, total } = useMetrics(
    list.map((c) => c.id),
    WHOLE,
    null,
  );
  const groups = useMemo(() => {
    const g = new Map<string, Campaign[]>();
    for (const c of list) g.set(peerGroup(c.fiche), [...(g.get(peerGroup(c.fiche)) ?? []), c]);
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
  }, [list]);
  const admin = s.role === "admin";
  const createTenant = async () => {
    try {
      const r = await apiPost("/api/admin/tenants", { id: newName, name: newName });
      toast.show(`Organisation « ${newName} » créée (${r.id})`);
      setNewName("");
      reload();
    } catch (e) {
      toast.show(String((e as Error)?.message ?? e));
    }
  };
  const assign = async (c: Campaign, tenant_id: string) => {
    try {
      await put("campaigns", { ...c, tenant_id });
      toast.show(`${c.name} rattachée à ${tenants.find((t) => t.id === tenant_id)?.name ?? tenant_id}`);
    } catch (e) {
      toast.show(String((e as Error)?.message ?? e));
    }
  };
  const cols: IndicatorDef[] = INDICATORS.filter((d) => ["payantes_1000", "part_payante", "occupation", "pointe", "rotation", "duree_min", "part_ventouses", "respect"].includes(d.id));
  return (
    <div className="col" style={{ gap: "1rem" }}>
      <div className="cols-2" style={{ alignItems: "start" }}>
        <div className="card col" style={{ gap: "0.6rem" }}>
          <h2>Organisations</h2>
          <p className="tiny muted">
            Une organisation par commune ou intercommunalité. Un compte rattaché à une organisation ne reçoit que ses campagnes ; l'administrateur de l'agence voit tous les territoires.
          </p>
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Organisation</th>
                  <th className="num">Campagnes visibles</th>
                  <th className="num">Comptes</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t) => (
                  <tr key={t.id}>
                    <td>
                      {t.name} <span className="tiny muted">({t.id})</span>
                    </td>
                    <td className="num">{(campaigns ?? []).filter((c) => (c.tenant_id ?? "default") === t.id).length}</td>
                    <td className="num">{dir ? dir.users.filter((u) => u.tenant_id === t.id).length : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {allowed ? (
            <div className="row">
              <input placeholder="Nom de la commune ou de l'EPCI" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <button disabled={!newName.trim()} onClick={() => void createTenant()}>
                Ajouter
              </button>
            </div>
          ) : (
            <p className="tiny muted">Création d'organisations : administrateur connecté au serveur.</p>
          )}
        </div>
        <div className="card col" style={{ gap: "0.6rem" }}>
          <h2>Rattachement des campagnes</h2>
          {campaigns?.length ? (
            <div className="table-wrap" style={{ maxHeight: 320 }}>
              <table className="grid-table">
                <thead>
                  <tr>
                    <th>Campagne</th>
                    <th>Commune</th>
                    <th>Organisation</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link to={`/c/${c.id}/parametres`}>{c.name}</Link>
                      </td>
                      <td>{c.commune}</td>
                      <td>
                        <select
                          aria-label={`Organisation de ${c.name}`}
                          value={c.tenant_id ?? "default"}
                          disabled={!admin || !!c.locked}
                          title={c.locked ? "Campagne verrouillée" : !admin ? "Réservé à l'administrateur" : undefined}
                          style={{ maxWidth: 200 }}
                          onChange={(e) => void assign(c, e.target.value)}
                        >
                          {tenants.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>Aucune campagne visible.</Empty>
          )}
        </div>
      </div>

      <div className="card col" style={{ gap: "0.6rem" }}>
        <div className="row between">
          <h2>Vue consolidée : ratios normalisés entre communes comparables</h2>
          <label className="check tiny">
            <input type="checkbox" checked={latestOnly} onChange={(e) => setLatestOnly(e.target.checked)} /> Dernière campagne de chaque commune
          </label>
        </div>
        <p className="tiny muted">
          Communes regroupées par typologie (fiche signalétique de la campagne) ou, à défaut, par classe de population. Ratios rapportés à la capacité : ils se comparent d'une commune à l'autre quelle que soit la
          taille du périmètre.{done < total ? ` Calcul en cours : ${done} / ${total}.` : ""}
        </p>
        {groups.length ? (
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Commune</th>
                  <th>Campagne</th>
                  {cols.map((d) => (
                    <th key={d.id} className="num" title={d.ref ? `${d.label} (${d.ref})` : d.label}>
                      {d.short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map(([g, cs]) => {
                  const ms = cs.map((c) => metrics.get(c.id)).filter((m): m is Metrics => !!m);
                  const mean = (k: IndicatorDef["id"]) => {
                    const v = ms.map((m) => m[k]).filter((x): x is number => x != null);
                    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
                  };
                  return [
                    <tr key={g} className="group-row">
                      <td colSpan={2}>
                        <strong>{g}</strong> <span className="tiny muted">— moyenne de {cs.length} commune{cs.length > 1 ? "s" : ""}</span>
                      </td>
                      {cols.map((d) => {
                        const v = mean(d.id);
                        return (
                          <td key={d.id} className="num">
                            <strong>{v == null ? "—" : d.fmt(v)}</strong>
                          </td>
                        );
                      })}
                    </tr>,
                    ...cs.map((c) => {
                      const m = metrics.get(c.id);
                      return (
                        <tr key={c.id}>
                          <td>
                            {c.commune} <span className="tiny muted">{c.insee}</span>
                          </td>
                          <td className="tiny">
                            {shortDate(c.date_start)} · {c.study_id}
                          </td>
                          {cols.map((d) => (
                            <td key={d.id} className="num">
                              {m ? (m[d.id] == null ? "—" : d.fmt(m[d.id] as number)) : "…"}
                            </td>
                          ))}
                        </tr>
                      );
                    }),
                  ];
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Aucune campagne à comparer.</Empty>
        )}
      </div>
      {toast.node}
    </div>
  );
}

/* ======================= US-70 — observatoire ======================= */

function Observatory() {
  const campaigns = useCampaigns();
  const nav = useNavigate();
  const toast = useToast();
  const communes = useMemo(() => {
    const m = new Map<string, { insee: string; commune: string; n: number }>();
    for (const c of campaigns ?? []) {
      const k = c.insee || c.commune;
      const e = m.get(k) ?? { insee: k, commune: c.commune, n: 0 };
      e.n++;
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || a.commune.localeCompare(b.commune, "fr"));
  }, [campaigns]);
  const [insee, setInsee] = useState<string | null>(null);
  const sel = insee ?? communes[0]?.insee ?? null;
  const ofCommune = useMemo(() => (campaigns ?? []).filter((c) => (c.insee || c.commune) === sel).sort(byDate), [campaigns, sel]);
  const [excluded, setExcluded] = useState<Set<string> | null>(null);
  const ex = excluded ?? new Set(ofCommune.filter((c) => c.demo === "jury").map((c) => c.id));
  const included = ofCommune.filter((c) => !ex.has(c.id));
  const popKey = `obs_pop:${sel}`;
  const defaultPop = [...included].reverse().find((c) => c.fiche?.population)?.fiche.population ?? null;
  const [popText, setPopText] = useState<string | null>(null);
  const popStr = popText ?? (sel ? localStorage.getItem(popKey) : null) ?? (defaultPop ? String(defaultPop) : "");
  const population = Number(popStr) > 0 ? Number(popStr) : null;
  const [sector, setSector] = useState(WHOLE);
  const { bundles, metrics, done, total } = useMetrics(
    included.map((c) => c.id),
    sector,
    population,
  );
  const sectors = useMemo(() => [...new Set([...bundles.values()].flatMap(sectorNames))].sort((a, b) => a.localeCompare(b, "fr")), [bundles]);
  const series = included.map((c) => metrics.get(c.id)).filter((m): m is Metrics => !!m);
  const ready = done >= total && series.length === included.length;
  const last = series[series.length - 1];
  const communeName = communes.find((c) => c.insee === sel)?.commune ?? "";
  const printSheet = () => {
    const w = window.open("", "_blank");
    if (!w) return toast.show("Autorisez l'ouverture de fenêtres pour imprimer la fiche.");
    w.document.write(followUpHtml(communeName, sector, included, series, sector === WHOLE ? population : null));
    w.document.close();
  };
  const loadDemo = async () => {
    const r = await loadScenario("avant_apres");
    toast.show(`Démo pluriannuelle chargée en ${r.ms} ms`);
    setInsee(null);
    setExcluded(null);
  };
  if (!campaigns) return <div>Chargement…</div>;
  if (!communes.length)
    return (
      <Empty>
        Aucune campagne. <button onClick={() => void loadDemo()}>Charger la démo pluriannuelle</button>
      </Empty>
    );
  const kpi = (id: IndicatorDef["id"]) => {
    const d = INDICATORS.find((x) => x.id === id)!;
    const t = trendOf(d, series);
    return { d, t, v: last?.[id] ?? null };
  };
  const p1000 = kpi("payantes_1000");
  const lvl = paidPer1000Level(p1000.v as number | null);
  const resp = kpi("respect");
  const dens = kpi("densite_ha");
  const trendText = (t: ReturnType<typeof trendOf>, d: IndicatorDef) =>
    t.delta == null ? (series.length < 2 ? "une seule campagne" : "—") : t.direction === "flat" ? `stable depuis ${shortDate(series[0].date)}` : `${d.delta(t.delta)} depuis ${shortDate(series[0].date)}`;
  return (
    <div className="col" style={{ gap: "1rem" }}>
      <div className="card row" style={{ gap: "1rem", alignItems: "end", flexWrap: "wrap" }}>
        <label className="field">
          Commune
          <select
            value={sel ?? ""}
            onChange={(e) => {
              setInsee(e.target.value);
              setExcluded(null);
              setPopText(null);
              setSector(WHOLE);
            }}
          >
            {communes.map((c) => (
              <option key={c.insee} value={c.insee}>
                {c.commune} ({c.insee}) — {c.n} campagne{c.n > 1 ? "s" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Secteur
          <select value={sector} onChange={(e) => setSector(e.target.value)}>
            <option value={WHOLE}>{WHOLE}</option>
            {sectors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Population de l'unité urbaine
          <input
            type="number"
            min={0}
            value={popStr}
            onChange={(e) => {
              setPopText(e.target.value);
              if (sel) localStorage.setItem(popKey, e.target.value);
            }}
            style={{ width: "9rem" }}
          />
        </label>
        <span className="spacer" />
        <button disabled={!ready || !series.length} onClick={printSheet}>
          🖶 Fiche de suivi
        </button>
        <button disabled={!ready || !series.length} onClick={() => download(`suivi_${sel}_${sector === WHOLE ? "perimetre" : sector.replace(/\W+/g, "_")}.csv`, followUpCsv(included, series), "text/csv;charset=utf-8")}>
          CSV
        </button>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Campagnes de la série</h3>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {ofCommune.map((c) => (
            <label key={c.id} className="check tiny">
              <input
                type="checkbox"
                checked={!ex.has(c.id)}
                onChange={(e) => {
                  const n = new Set(ex);
                  if (e.target.checked) n.delete(c.id);
                  else n.add(c.id);
                  setExcluded(n);
                }}
              />
              {shortDate(c.date_start)} — {c.name}
            </label>
          ))}
        </div>
        {included.length < 2 && (
          <div className="notice tiny" style={{ marginTop: "0.5rem" }}>
            Il faut au moins deux campagnes de la même commune pour lire une évolution. Dupliquez la campagne (Campagne → Évaluation avant / après) au moment du relevé suivant, ou{" "}
            <button className="small" onClick={() => void loadDemo()}>
              chargez la démo T0 / T1
            </button>
            .
          </div>
        )}
        {!ready && <p className="tiny muted">Calcul des indicateurs : {done} / {total}…</p>}
      </div>

      {last && (
        <div className="cols-4">
          <Kpi
            label="Places payantes pour 1 000 habitants"
            value={p1000.v != null ? p1000.d.fmt(p1000.v as number) : "—"}
            sub={
              p1000.v != null ? (
                <>
                  Niveau {lvl} (repères : moins de 5 faible, plus de 12 élevé) · {trendText(p1000.t, p1000.d)}
                </>
              ) : sector !== WHOLE ? (
                "indicateur communal : choisir le périmètre d'étude"
              ) : (
                "renseigner la population"
              )
            }
          />
          <Kpi label="Offre payante / gratuite" value={`${fr(last.payantes)} / ${fr(last.gratuites)}`} sub={last.part_payante != null ? `${Math.round(last.part_payante * 100)} % de l'offre licite est payante` : undefined} />
          <Kpi
            label="Taux de respect"
            value={resp.v != null ? <LevelBadge level={(resp.v as number) >= 0.7 ? "good" : (resp.v as number) >= 0.6 ? "warning" : "critical"}>{` ${resp.d.fmt(resp.v as number)}`}</LevelBadge> : "—"}
            sub={resp.v != null ? trendText(resp.t, resp.d) : "pas de relevé occupation–respect"}
          />
          <Kpi label="Densité de places licites" value={dens.v != null ? dens.d.fmt(dens.v as number) : "—"} sub={dens.v != null ? trendText(dens.t, dens.d) : sector !== WHOLE ? "surface connue pour le périmètre seulement" : "surface du périmètre non définie"} />
        </div>
      )}

      {series.length > 0 && (
        <div className="cols-2">
          {INDICATORS.filter((d) => series.some((m) => m[d.id] != null)).map((d) => (
            <TrendChart key={d.id} def={d} series={series} campaigns={included} />
          ))}
        </div>
      )}

      {series.length > 0 && (
        <div className="card">
          <h2>Fiche de suivi — {sector}</h2>
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Indicateur</th>
                  {included.map((c) => (
                    <th key={c.id} className="num">
                      {shortDate(c.date_start)}
                      <div className="tiny muted">{c.study_id}</div>
                    </th>
                  ))}
                  <th className="num">Évolution</th>
                </tr>
              </thead>
              <tbody>
                {INDICATORS.map((d) => {
                  const t = trendOf(d, series);
                  return (
                    <tr key={d.id}>
                      <td>
                        {d.label}
                        {d.ref && <div className="tiny muted">{d.ref}</div>}
                      </td>
                      {series.map((m) => (
                        <td key={m.campaign_id} className="num">
                          {m[d.id] == null ? "—" : d.fmt(m[d.id] as number)}
                        </td>
                      ))}
                      <td className="num">
                        {t.delta == null ? "—" : t.direction === "better" ? <LevelBadge level="good">{` ${d.delta(t.delta)}`}</LevelBadge> : t.direction === "worse" ? <LevelBadge level="warning">{` ${d.delta(t.delta)}`}</LevelBadge> : d.delta(t.delta)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="tiny muted">
            Indicateurs recalculés à partir des observations de chaque campagne (mêmes règles d'appariement et de classes de durée). Les évolutions supposent des périmètres et des jours de relevé
            comparables ; vérifier les événements notés dans chaque campagne.
          </p>
        </div>
      )}
      {sel && (
        <p className="tiny muted">
          Ouvrir une campagne :{" "}
          {included.map((c, i) => (
            <span key={c.id}>
              {i > 0 && " · "}
              <a href={`#/c/${c.id}/analyse`} onClick={(e) => (e.preventDefault(), nav(`/c/${c.id}/analyse`))}>
                {shortDate(c.date_start)}
              </a>
            </span>
          ))}
        </p>
      )}
      {toast.node}
    </div>
  );
}

/**
 * Évolution d'un indicateur : un graphique par indicateur (petits multiples, un seul axe chacun), abscisse en temps réel
 * pour respecter l'écart entre campagnes. Une série : pas de légende, valeur nommée au dernier point.
 */
function TrendChart({ def, series, campaigns }: { def: IndicatorDef; series: Metrics[]; campaigns: Campaign[] }) {
  const { ref, w } = useWidth<HTMLDivElement>(440);
  const [hi, setHi] = useState<number | null>(null);
  const h = 170;
  const M = { l: 52, r: 64, t: 14, b: 26 };
  const iw = Math.max(10, w - M.l - M.r);
  const ih = h - M.t - M.b;
  const pts = series.map((m, i) => ({ i, t: Date.parse(`${m.date}T12:00:00`), v: m[def.id] as number | null }));
  const ts = pts.map((p) => p.t);
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const x = (t: number) => (t1 > t0 ? M.l + ((t - t0) / (t1 - t0)) * iw : M.l + iw / 2);
  const vals = pts.map((p) => p.v).filter((v): v is number => v != null);
  const isShare = def.fmt(0.5).includes("%");
  const { max, step } = isShare ? niceMax(Math.max(1, ...vals), 4) : niceMax(Math.max(...vals, 0) * 1.1 || 1, 4);
  const y = (v: number) => M.t + ih - (v / max) * ih;
  let d = "";
  let pen = false;
  for (const p of pts) {
    if (p.v == null) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
    pen = true;
  }
  const lastPt = [...pts].reverse().find((p) => p.v != null);
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, k) => k * step);
  const tickLabel = (v: number) => (isShare ? `${Math.round(v * 100)} %` : v.toLocaleString("fr-FR", { maximumFractionDigits: step < 1 ? 1 : 0 }));
  return (
    <div className="card" ref={ref} style={{ position: "relative" }}>
      <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{def.label}</div>
      <div className="tiny muted">{def.ref ?? "\u00a0"}</div>
      <svg
        width={w - 2}
        height={h}
        viewBox={`0 0 ${w - 2} ${h}`}
        role="img"
        aria-label={`Évolution : ${def.label}`}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = e.clientX - box.left;
          let best: number | null = null;
          let bd = Infinity;
          for (const p of pts) {
            const dd = Math.abs(x(p.t) - px);
            if (dd < bd) {
              bd = dd;
              best = p.i;
            }
          }
          setHi(best);
        }}
        onMouseLeave={() => setHi(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={M.l + iw} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
            <text x={M.l - 6} y={y(v) + 3} textAnchor="end" fontSize={10} fill="var(--ink-2)">
              {tickLabel(v)}
            </text>
          </g>
        ))}
        {pts.map((p) => (
          <text key={p.i} x={x(p.t)} y={h - 8} textAnchor="middle" fontSize={10} fill="var(--ink-2)">
            {shortDate(series[p.i].date)}
          </text>
        ))}
        {hi != null && <line x1={x(pts[hi].t)} x2={x(pts[hi].t)} y1={M.t} y2={M.t + ih} stroke="var(--axis)" />}
        <path d={d} fill="none" stroke="var(--s1)" strokeWidth={2} strokeLinejoin="round" />
        {pts.map((p) => (p.v != null ? <circle key={p.i} cx={x(p.t)} cy={y(p.v)} r={hi === p.i ? 5 : 4} fill="var(--s1)" stroke="var(--surface)" strokeWidth={2} /> : null))}
        {lastPt && lastPt.v != null && (
          <text x={x(lastPt.t) + 8} y={y(lastPt.v) + 4} fontSize={11} fontWeight={600} fill="var(--ink)">
            {def.fmt(lastPt.v)}
          </text>
        )}
      </svg>
      {hi != null && (
        <Tooltip x={x(pts[hi].t)} y={M.t + 30} containerW={w}>
          <strong>{shortDate(series[hi].date)}</strong>
          <div className="tiny muted">{campaigns[hi]?.name}</div>
          <div className="r">
            <span>{def.label}</span>
            <span className="num">{pts[hi].v != null ? def.fmt(pts[hi].v!) : "non mesuré"}</span>
          </div>
        </Tooltip>
      )}
    </div>
  );
}
