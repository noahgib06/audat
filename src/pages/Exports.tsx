import { useEffect, useMemo, useState } from "react";
import { download, fr, Kpi, LevelBadge, useToast } from "../components/ui";
import { useCampaign } from "../context";
import { getSession } from "../db/store";
import { apiUrl, authHeaders, useSyncState } from "../db/sync";
import { analyse } from "../lib/analysis";
import { observationsToCsv } from "../lib/csv";
import { buildPackFiles, datasetFingerprint, joinCheck, rgpdChecks, rgpdSheetHtml, zipPack, type PackFile } from "../lib/exportPack";
import { spotsGeoJSON } from "../lib/geojson";
import { indicatorsCsv, tronconIndicators } from "../lib/indicators";

const MIME: Record<string, string> = { csv: "text/csv;charset=utf-8", geojson: "application/geo+json", json: "application/json", txt: "text/plain;charset=utf-8" };
const mimeOf = (name: string) => MIME[name.split(".").pop() ?? "txt"] ?? "application/octet-stream";
const size = (s: string) => {
  const n = new Blob([s]).size;
  return n < 1024 ? `${n} o` : n < 1048576 ? `${fr(n / 1024, 1)} ko` : `${fr(n / 1048576, 1)} Mo`;
};

/** Exports et diffusion : paquet SIG (US-53, US-15), conformité RGPD (US-39), rapport (US-72), API et open data (US-73). */
export default function Exports() {
  const b = useCampaign();
  const c = b.campaign;
  const toast = useToast();
  const sync = useSyncState();
  const [files, setFiles] = useState<PackFile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [fp, setFp] = useState<{ hash: string; sealed: string | null; intact: boolean | null } | null>(null);
  const [probe, setProbe] = useState<{ path: string; status: number | string; text: string } | null>(null);

  const csv = useMemo(() => observationsToCsv(b), [b]);
  const join = useMemo(() => joinCheck(csv, spotsGeoJSON(b)), [csv, b]);
  const checks = useMemo(() => rgpdChecks(b), [b]);
  const indicators = useMemo(() => tronconIndicators(b, analyse(b)), [b]);
  useEffect(() => {
    let alive = true;
    void datasetFingerprint(b).then((r) => alive && setFp(r));
    return () => {
      alive = false;
    };
  }, [b]);
  useEffect(() => setFiles(null), [b]);

  const sid = c.study_id || c.id.slice(0, 8);
  const joinPct = join.rows ? join.matched / join.rows : 1;
  const okChecks = checks.filter((k) => k.ok).length;

  const buildZip = async () => {
    setBusy(true);
    const t0 = performance.now();
    try {
      const r = await buildPackFiles(b);
      const all = [...r.files, { name: "indicateurs_troncons.csv", content: indicatorsCsv(indicators), label: "Indicateurs agrégés par tronçon (open data)" }];
      setFiles(all);
      const blob = await zipPack(all);
      download(`${sid}_export.zip`, blob, "application/zip");
      toast.show(`Paquet de ${all.length} fichiers généré en ${fr((performance.now() - t0) / 1000, 1)} s`);
    } catch (e: any) {
      toast.show(`Export impossible : ${e.message}`);
    } finally {
      setBusy(false);
    }
  };
  const showFiles = async () => {
    const r = await buildPackFiles(b);
    setFiles([...r.files, { name: "indicateurs_troncons.csv", content: indicatorsCsv(indicators), label: "Indicateurs agrégés par tronçon (open data)" }]);
  };
  const printRgpd = async () => {
    const f = fp ?? (await datasetFingerprint(b));
    const w = window.open("", "_blank");
    if (!w) return toast.show("Autorisez l'ouverture de fenêtres pour imprimer la fiche.");
    w.document.write(rgpdSheetHtml(b, checks, f));
    w.document.close();
  };

  const endpoints = [
    { path: `/api/v1/campaigns/${c.id}`, label: "Campagne (fiche, paramètres)" },
    { path: `/api/v1/campaigns/${c.id}/spots`, label: "Places et sections, GeoJSON WGS84 (`?crs=2154` pour Lambert-93)" },
    { path: `/api/v1/campaigns/${c.id}/observations?format=csv`, label: "Observations, CSV normalisé" },
    { path: `/api/v1/campaigns/${c.id}/observations?anonymise=1`, label: "Observations anonymisées (open data)" },
    { path: `/api/v1/campaigns/${c.id}/ratios`, label: "Ratios CERTU avec formules et diagnostics" },
    { path: `/api/v1/campaigns/${c.id}/troncons`, label: "Indicateurs agrégés par tronçon (`?format=csv`)" },
    { path: `/api/v1/campaigns/${c.id}/grid`, label: "Grille occupation–rotation" },
  ];
  const test = async (path: string) => {
    setProbe({ path, status: "…", text: "" });
    try {
      const r = await fetch(apiUrl(path), { headers: authHeaders() });
      const t = await r.text();
      setProbe({ path, status: r.status, text: t.slice(0, 1200) + (t.length > 1200 ? "\n…" : "") });
    } catch (e: any) {
      setProbe({ path, status: "erreur", text: e.message });
    }
  };

  return (
    <div className="page">
      <h1>Exports et diffusion</h1>
      <div className="cols-4">
        <Kpi label="Lignes d'observation" value={join.rows} sub={`${b.spots.filter((s) => !s.deleted).length} places et sections`} />
        <Kpi
          label="Jointure CSV ↔ GeoJSON"
          value={<LevelBadge level={joinPct === 1 ? "good" : "critical"}>{` ${fr(joinPct * 100, 1)} %`}</LevelBadge>}
          sub={`${join.matched} / ${join.rows} lignes · ${join.offSpotMatched} / ${join.offSpot} hors case`}
        />
        <Kpi label="Contrôles RGPD" value={<LevelBadge level={okChecks === checks.length ? "good" : "warning"}>{` ${okChecks} / ${checks.length}`}</LevelBadge>} sub="minimisation et information" />
        <Kpi
          label="Empreinte SHA-256"
          value={<code style={{ fontSize: "0.85rem" }}>{fp ? `${fp.hash.slice(0, 12)}…` : "calcul…"}</code>}
          sub={fp?.sealed ? (fp.intact ? "✓ conforme au scellement" : "✕ modifié depuis le scellement") : "jeu non scellé"}
        />
      </div>

      <div className="cols-2" style={{ alignItems: "start", marginTop: "1rem" }}>
        <div className="card">
          <h2>Paquet SIG complet</h2>
          <p className="muted">
            CSV normalisé (séparateur « ; », UTF-8 avec BOM), couche places_sections en WGS84 et Lambert-93 avec la même clé, tronçons, circuits, positions GPS, grille, ratios, fiche
            signalétique, contrôles RGPD et indicateurs open data, dans un seul zip avec LISEZMOI et empreinte.
          </p>
          <div className="row">
            <button className="primary" onClick={() => void buildZip()} disabled={busy}>
              {busy ? "Génération…" : "⬇ Télécharger le paquet (.zip)"}
            </button>
            {!files && (
              <button onClick={() => void showFiles()} disabled={busy}>
                Fichiers un par un
              </button>
            )}
          </div>
          {files && (
            <div className="table-wrap" style={{ marginTop: "0.6rem" }}>
              <table className="grid-table">
                <thead>
                  <tr>
                    <th>Fichier</th>
                    <th>Contenu</th>
                    <th className="num">Taille</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {files.map((f) => (
                    <tr key={f.name}>
                      <td>
                        <code>{f.name}</code>
                      </td>
                      <td className="tiny">{f.label}</td>
                      <td className="num tiny">{size(f.content)}</td>
                      <td>
                        <button className="small ghost" onClick={() => download(`${sid}_${f.name}`, f.content, mimeOf(f.name))} aria-label={`Télécharger ${f.name}`}>
                          ⬇
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h2>Jointure dans QGIS</h2>
          <ol className="tiny" style={{ paddingLeft: "1.1rem" }}>
            <li>Charger places_sections.geojson (ou la version Lambert-93) puis observations.csv (texte délimité « ; », sans géométrie).</li>
            <li>Propriétés de places_sections → Jointures → « + » : couche observations, champ de jointure « id_place_ou_section », champ cible « id ».</li>
            <li>Les véhicules hors case portent l'identifiant de leur place ou section de rattachement : ils se joignent aussi.</li>
          </ol>
          {join.unmatched.length ? (
            <>
              <div className="notice crit">
                ✕ {join.unmatched.length} ligne{join.unmatched.length > 1 ? "s" : ""} sans correspondance dans la couche :
              </div>
              <ul className="tiny">
                {join.unmatched.slice(0, 12).map((u) => (
                  <li key={u.line}>
                    ligne {u.line} — circuit {u.circuit || "?"}, {u.heure} : « {u.id || "vide"} »
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="notice">
              ✓ {join.rows} ligne{join.rows > 1 ? "s" : ""} sur {join.rows} rattachée{join.rows > 1 ? "s" : ""} à la couche (100 %), dont {join.offSpot} hors case.
            </div>
          )}
        </div>
      </div>

      <div className="cols-2" style={{ alignItems: "start", marginTop: "1rem" }}>
        <div className="card">
          <h2>Conformité RGPD</h2>
          <div className="col" style={{ gap: "0.35rem" }}>
            {checks.map((k) => (
              <div key={k.id} className="row" style={{ alignItems: "flex-start", gap: "0.5rem" }}>
                <LevelBadge level={k.ok ? "good" : "warning"}>{k.ok ? " conforme" : " à corriger"}</LevelBadge>
                <div>
                  <strong className="tiny">{k.label}</strong>
                  <div className="tiny muted">{k.detail}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: "0.7rem" }}>
            <button onClick={() => void printRgpd()}>🖨 Fiche de conformité (PDF)</button>
          </div>
          <p className="tiny muted">La fiche s'ouvre au format A4 ; « Enregistrer au format PDF » dans la boîte d'impression. Elle reprend les contrôles, les mesures techniques et l'empreinte du jeu de données.</p>
        </div>
        <div className="card">
          <h2>Rapport de synthèse</h2>
          <p className="muted">
            Page de garde, fiche signalétique CERTU, cartes de l'offre, de l'occupation et des points noirs hors case, graphique des durées, ratios et recommandations, mis en page en
            A4.
          </p>
          <a className="btn primary" href={`#/rapport/${c.id}`} target="_blank" rel="noreferrer">
            Ouvrir le rapport imprimable
          </a>
          <h3 style={{ marginTop: "1rem" }}>Indicateurs par tronçon</h3>
          <div className="table-wrap">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>Tronçon</th>
                  <th className="num">Cap.</th>
                  <th className="num">Taux moyen</th>
                  <th className="num">Pointe</th>
                  <th className="num">Rotation</th>
                  <th className="num">Durée moy.</th>
                  <th className="num">Ventouses</th>
                  <th className="num">Hors case</th>
                </tr>
              </thead>
              <tbody>
                {indicators.map((r) => (
                  <tr key={r.troncon_id ?? "-"}>
                    <td>
                      <strong>{r.troncon}</strong> <span className="tiny">{r.rue}</span>
                    </td>
                    <td className="num">{r.capacite}</td>
                    <td className="num">{r.taux_moyen != null ? `${Math.round(r.taux_moyen * 100)} %` : "—"}</td>
                    <td className="num">{r.taux_max != null ? `${Math.round(r.taux_max * 100)} % (${r.heure_pointe?.replace(":00", " h")})` : "—"}</td>
                    <td className="num">{r.rotation != null ? fr(r.rotation, 2) : "—"}</td>
                    <td className="num">{r.duree_moyenne_min != null ? `${Math.floor(r.duree_moyenne_min / 60)} h ${String(r.duree_moyenne_min % 60).padStart(2, "0")}` : "—"}</td>
                    <td className="num">{r.ventouses}</td>
                    <td className="num">{r.hors_case}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: "1rem" }}>
        <div className="row between">
          <h2 style={{ margin: 0 }}>API REST et open data</h2>
          <a className="btn small" href={apiUrl("/api/docs")} target="_blank" rel="noreferrer">
            Documentation OpenAPI
          </a>
        </div>
        <p className="tiny muted">
          {sync.auth ? "Le serveur exige un jeton : en-tête « Authorization: Bearer <jeton> »." : "Serveur local sans authentification (AUTH=off) : toutes les routes sont ouvertes sur le réseau local."}{" "}
          Les élus reçoivent toujours des observations sans fragment de plaque ; le paramètre « anonymise=1 » produit la version publiable.
        </p>
        <div className="table-wrap">
          <table className="grid-table">
            <tbody>
              {endpoints.map((e) => (
                <tr key={e.path}>
                  <td>
                    <span className="badge">GET</span>
                  </td>
                  <td>
                    <code className="tiny">{e.path.replace(c.id, "{id}")}</code>
                  </td>
                  <td className="tiny">{e.label}</td>
                  <td>
                    <button className="small" onClick={() => void test(e.path)} disabled={!sync.server}>
                      Tester
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!sync.server && <div className="tiny muted">Serveur injoignable : l'API sera disponible une fois le poste connecté.</div>}
        {probe && (
          <div style={{ marginTop: "0.6rem" }}>
            <div className="tiny">
              <code>{probe.path}</code> → {probe.status}
            </div>
            <pre className="tiny" style={{ maxHeight: 220, overflow: "auto", background: "var(--surface-2)", padding: "0.5rem", borderRadius: 6 }}>
              {probe.text}
            </pre>
          </div>
        )}
        {getSession().token && (
          <button className="small" style={{ marginTop: "0.4rem" }} onClick={() => void navigator.clipboard?.writeText(getSession().token!).then(() => toast.show("Jeton copié"))}>
            Copier mon jeton d'accès
          </button>
        )}
      </div>
      {toast.node}
    </div>
  );
}
