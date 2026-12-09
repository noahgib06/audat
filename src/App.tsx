import { lazy, Suspense, useEffect, useState } from "react";
import { HashRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { SyncBadge } from "./components/ui";
import { BundleContext } from "./context";
import { getSession, onSession, ROLES, setSession, useBundle, useSession, visibleCampaign, type Role } from "./db/store";
import { joinWithToken } from "./db/sync";
import Home from "./pages/Home";

const FieldApp = lazy(() => import("./field/FieldApp"));
const Settings = lazy(() => import("./pages/Settings"));
const Inventory = lazy(() => import("./pages/Inventory"));
const Circuits = lazy(() => import("./pages/Circuits"));
const GridPage = lazy(() => import("./analysis/GridPage"));
const AnalysisPage = lazy(() => import("./analysis/AnalysisPage"));
const Diagnostics = lazy(() => import("./analysis/Diagnostics"));
const Supervision = lazy(() => import("./pages/Supervision"));
const Exports = lazy(() => import("./pages/Exports"));
const DemoPage = lazy(() => import("./pages/DemoPage"));
const Surveys = lazy(() => import("./pages/Surveys"));
const Admin = lazy(() => import("./pages/Admin"));
const Report = lazy(() => import("./pages/Report"));

export default function App() {
  return (
    <HashRouter>
      <Suspense fallback={<div className="page">Chargement…</div>}>
        <Routes>
          <Route path="/terrain/:cid/:circuitId" element={<FieldApp />} />
          <Route path="/t/:token" element={<Join />} />
          <Route path="/rapport/:cid" element={<Report />} />
          <Route element={<Shell />}>
            <Route path="/" element={<Home />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/c/:cid" element={<CampaignLayout />}>
              <Route index element={<Navigate to="grille" replace />} />
              <Route path="parametres" element={<Settings />} />
              <Route path="inventaire" element={<Inventory />} />
              <Route path="circuits" element={<Circuits />} />
              <Route path="supervision" element={<Supervision />} />
              <Route path="grille" element={<GridPage />} />
              <Route path="analyse" element={<AnalysisPage />} />
              <Route path="diagnostic" element={<Diagnostics />} />
              <Route path="exports" element={<Exports />} />
              <Route path="demo" element={<DemoPage />} />
              <Route path="enquetes" element={<Surveys />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </HashRouter>
  );
}

function RoleSwitch() {
  const [s, setS] = useState(getSession());
  useEffect(() => onSession(() => setS(getSession())), []);
  if (s.token) return <span className="chip" title="Session serveur">{s.name} · {ROLES.find((r) => r.id === s.role)?.label}</span>;
  return (
    <select aria-label="Rôle" value={s.role} onChange={(e) => setSession({ ...s, role: e.target.value as Role })} title="Rôle simulé en mode atelier (US-69)">
      {ROLES.map((r) => (
        <option key={r.id} value={r.id}>
          {r.label}
        </option>
      ))}
    </select>
  );
}

function Shell() {
  return (
    <div className="app">
      <header className="topbar no-print">
        <Link to="/" className="brand">
          <span aria-hidden>▦</span> Atelier Stationnement
        </Link>
        <span className="spacer" />
        <SyncBadge compact />
        <RoleSwitch />
        <Link to="/admin" className="chip">
          Administration
        </Link>
      </header>
      <Outlet />
    </div>
  );
}

const NAV: { to: string; label: string; icon: string; group: string }[] = [
  { to: "parametres", label: "Campagne", icon: "⚙", group: "Préparer" },
  { to: "inventaire", label: "Inventaire des places", icon: "▭", group: "Préparer" },
  { to: "circuits", label: "Tronçons & circuits", icon: "↝", group: "Préparer" },
  { to: "supervision", label: "Supervision terrain", icon: "◉", group: "Relever" },
  { to: "grille", label: "Grille de rotation", icon: "▦", group: "Analyser" },
  { to: "analyse", label: "Durées, ratios, carte", icon: "▤", group: "Analyser" },
  { to: "diagnostic", label: "Diagnostics", icon: "◎", group: "Analyser" },
  { to: "enquetes", label: "Autres enquêtes CERTU", icon: "☰", group: "Analyser" },
  { to: "exports", label: "Exports & rapport", icon: "⇩", group: "Restituer" },
  { to: "demo", label: "Démo jury", icon: "★", group: "Restituer" },
];

function CampaignLayout() {
  const { cid } = useParams();
  const bundle = useBundle(cid);
  const session = useSession();
  if (bundle === undefined) return <div className="page">Chargement de la campagne…</div>;
  if (bundle === null)
    return (
      <div className="page">
        <p>Campagne introuvable sur cet appareil.</p>
        <Link to="/">Retour à l'accueil</Link>
      </div>
    );
  if (!visibleCampaign(bundle.campaign, session))
    return (
      <div className="page">
        <p>Cette campagne relève d'une autre organisation : elle n'est pas accessible avec votre compte.</p>
        <Link to="/">Retour à l'accueil</Link>
      </div>
    );
  const groups = [...new Set(NAV.map((n) => n.group))];
  return (
    <BundleContext.Provider value={bundle}>
      <div className="layout" style={{ minHeight: 0 }}>
        <nav className="sidenav no-print" aria-label="Navigation de la campagne">
          <div className="title">
            {bundle.campaign.name}
            <div className="tiny">
              {bundle.campaign.study_id} · {bundle.campaign.locked ? "🔒 verrouillée" : bundle.campaign.status}
            </div>
          </div>
          {groups.map((g) => (
            <div key={g}>
              <div className="sep">{g}</div>
              {NAV.filter((n) => n.group === g).map((n) => (
                <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? "active" : "")}>
                  <span aria-hidden style={{ width: "1.1rem", textAlign: "center" }}>
                    {n.icon}
                  </span>
                  {n.label}
                </NavLink>
              ))}
            </div>
          ))}
          <div className="sep">Terrain</div>
          {bundle.circuits.map((c) => (
            <Link key={c.id} to={`/terrain/${bundle.campaign.id}/${c.id}`} style={{ display: "flex", gap: "0.5rem", alignItems: "center", padding: "0.45rem 0.6rem", textDecoration: "none", color: "var(--ink)" }}>
              <span className="swatch" style={{ background: c.color }} />
              {c.name} — saisie mobile
            </Link>
          ))}
        </nav>
        <main className="main">
          <Suspense fallback={<div className="page">Chargement…</div>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </BundleContext.Provider>
  );
}

/** Ouverture d'un circuit par QR code ou lien court (US-21). */
function Join() {
  const { token } = useParams();
  const nav = useNavigate();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const t0 = performance.now();
    joinWithToken(token!)
      .then(({ campaign_id, circuit_id }) => {
        sessionStorage.setItem("join_ms", String(Math.round(performance.now() - t0)));
        nav(`/terrain/${campaign_id}/${circuit_id}`, { replace: true });
      })
      .catch((e) => setErr(e.message));
  }, [token, nav]);
  return (
    <div className="page">
      <h1>Ouverture du circuit…</h1>
      {err ? (
        <div className="notice crit">
          {err}. <Link to="/">Accueil</Link>
        </div>
      ) : (
        <p className="muted">Téléchargement des places et du calendrier des passages.</p>
      )}
    </div>
  );
}
