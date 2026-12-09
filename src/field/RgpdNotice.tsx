import { Sheet, fmtDate } from "../components/ui";
import { ID_MODES } from "../lib/labels";
import { FRAGMENT_RULES } from "../lib/plate";
import type { Campaign, Circuit } from "../types";

/**
 * Badge numérique d'ordre de mission et notice d'information (US-38, art. 13 RGPD).
 * Entièrement statique et embarqué : s'affiche hors ligne, sans appel réseau.
 */
export function RgpdNotice({ campaign, circuit, surveyor, onClose }: { campaign: Campaign; circuit?: Circuit; surveyor: string; onClose: () => void }) {
  const mode = ID_MODES.find((m) => m.id === campaign.id_mode);
  const rule = FRAGMENT_RULES.find((r) => r.id === (campaign.fragment_rule ?? "first4"));
  const visualOnly = campaign.id_mode === "RGPD_VISUAL_ONLY";
  return (
    <Sheet title="Ordre de mission et information du public" onClose={onClose}>
      {campaign.demo && (
        <div className="notice warn">
          <strong>Document de démonstration</strong> — campagne fictive, sans valeur officielle.
        </div>
      )}
      <div className="card flat" style={{ borderWidth: 2, borderColor: "var(--brand)" }}>
        <div className="row between top">
          <div>
            <div className="tiny">Ordre de mission</div>
            <h2 style={{ margin: "0.1rem 0 0.3rem" }}>Enquête de stationnement — {campaign.commune}</h2>
            <div>{campaign.name}</div>
          </div>
          <div className="seal" aria-label="Enquêteur missionné">
            🛡 Missionné
          </div>
        </div>
        <hr />
        <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "0.25rem 0.8rem", margin: 0 }}>
          <dt className="muted">Enquêteur</dt>
          <dd style={{ margin: 0, fontWeight: 650 }}>{surveyor}</dd>
          {circuit && (
            <>
              <dt className="muted">Circuit</dt>
              <dd style={{ margin: 0 }}>{circuit.name}</dd>
            </>
          )}
          <dt className="muted">Pour le compte de</dt>
          <dd style={{ margin: 0 }}>{campaign.client || "—"}</dd>
          <dt className="muted">Réalisée par</dt>
          <dd style={{ margin: 0 }}>{campaign.operator || "—"}</dd>
          <dt className="muted">Validité</dt>
          <dd style={{ margin: 0 }}>
            du {fmtDate(campaign.date_start)} au {fmtDate(campaign.date_end || campaign.date_start)}
          </dd>
          <dt className="muted">Contact</dt>
          <dd style={{ margin: 0 }}>{campaign.contact || "Service mobilité de la collectivité (coordonnées en mairie)"}</dd>
          <dt className="muted">Référence</dt>
          <dd style={{ margin: 0 }}>
            <code>{campaign.study_id}</code>
          </dd>
        </dl>
      </div>

      <div className="card flat">
        <h3>Ce que nous faisons</h3>
        <div className="row" style={{ gap: "0.4rem", flexWrap: "nowrap", alignItems: "stretch" }} aria-label="Schéma : observation, empreinte anonyme, statistiques">
          {[
            ["👀", "Observation", "Place libre ou occupée, heure du passage"],
            ["🔒", "Empreinte anonyme", visualOnly ? "Catégorie, couleur, modèle approché" : `Catégorie, couleur, ${rule?.example ?? "fragment"} au plus`],
            ["📊", "Statistiques", "Taux d'occupation, rotation, durées"],
          ].map(([i, t, d], k) => (
            <div key={k} className="card flat" style={{ flex: 1, padding: "0.5rem", textAlign: "center" }}>
              <div style={{ fontSize: "1.5rem" }} aria-hidden>
                {i}
              </div>
              <strong style={{ fontSize: "0.9rem" }}>{t}</strong>
              <div className="tiny">{d}</div>
            </div>
          ))}
        </div>
        <ul style={{ margin: "0.7rem 0 0", paddingLeft: "1.1rem" }}>
          <li>
            <strong>Aucune plaque complète enregistrée</strong>
            {visualOnly ? " : aucune lecture de plaque dans cette enquête." : ` : seul un fragment non identifiant est conservé (${rule?.label.toLowerCase()}).`}
          </li>
          <li>
            <strong>Aucune photo conservée</strong> : la caméra n'est utilisée qu'en mémoire, l'image est effacée immédiatement.
          </li>
          <li>Seules des statistiques anonymes et agrégées sont publiées.</li>
        </ul>
      </div>

      <details className="card flat" open>
        <summary>
          <strong>Information des personnes (article 13 du RGPD)</strong>
        </summary>
        <div className="col" style={{ gap: "0.35rem", marginTop: "0.5rem", fontSize: "0.9rem" }}>
          <div>
            <strong>Responsable du traitement</strong> : {campaign.client || "la collectivité commanditaire"}.
          </div>
          <div>
            <strong>Finalité</strong> : étude statistique de l'occupation et de la rotation du stationnement sur voirie (méthode Certu), pour la
            politique de mobilité.
          </div>
          <div>
            <strong>Base légale</strong> : mission d'intérêt public (art. 6-1-e du RGPD).
          </div>
          <div>
            <strong>Données</strong> : {mode?.label}. Position et heure de l'observation. Aucune donnée sur les personnes.
          </div>
          <div>
            <strong>Destinataires</strong> : équipe d'étude ; seuls des résultats agrégés sont diffusés.
          </div>
          <div>
            <strong>Conservation</strong> : {campaign.retention || "observations détaillées supprimées à la fin de l'étude ; seuls les résultats agrégés sont conservés"}.
          </div>
          <div>
            <strong>Vos droits</strong> : accès, opposition, effacement et limitation auprès du responsable du traitement ou de son délégué à la protection
            des données ; réclamation possible auprès de la CNIL (cnil.fr).
          </div>
        </div>
      </details>
      <button className="primary big" onClick={onClose}>
        Fermer
      </button>
    </Sheet>
  );
}
