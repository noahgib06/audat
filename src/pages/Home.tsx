import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { fmtDate, Modal } from "../components/ui";
import { db } from "../db/local";
import { getSession, importBundle, nowIso, purgeLocalCampaign, softDelete, uid, useCampaigns, put } from "../db/store";
import { apiPost, getSyncState, syncNow, useSyncState } from "../db/sync";
import { buildDayDemo, buildJuryDemo, DEMO_DAY_ID, DEMO_DAY_T1_ID, DEMO_JURY_ID } from "../lib/demo";
import { CAMPAIGN_STATUS } from "../lib/labels";
import { DEFAULT_SCHEDULE, generatePasses } from "../lib/schedule";
import type { Campaign, CampaignBundle } from "../types";

/** Recharge un scénario de démonstration (local + serveur), en repartant d'une base propre. */
export async function loadScenario(kind: "jury" | "journee" | "avant_apres"): Promise<{ id: string; ms: number }> {
  const t0 = performance.now();
  const ids = kind === "jury" ? [DEMO_JURY_ID] : kind === "journee" ? [DEMO_DAY_ID] : [DEMO_DAY_ID, DEMO_DAY_T1_ID];
  let stamp = Date.now();
  for (const id of ids) {
    if (getSyncState().server) {
      try {
        const r = await apiPost("/api/sync/reset", { campaign_id: id });
        stamp = Math.max(stamp, Date.parse(r.time ?? "") || 0) + 1000;
      } catch {
        /* serveur indisponible : démo locale */
      }
    }
    await purgeLocalCampaign(id);
  }
  const iso = new Date(stamp).toISOString();
  const bundles: CampaignBundle[] = kind === "jury" ? [buildJuryDemo(iso)] : kind === "journee" ? [buildDayDemo(iso)] : [buildDayDemo(iso, "t0", { weeksBack: 52 }), buildDayDemo(iso, "t1")];
  for (const b of bundles) {
    b.campaign.tenant_id = getSession().tenant_id ?? "default";
    await importBundle(b, { enqueue: true });
  }
  syncNow();
  return { id: ids[ids.length - 1], ms: Math.round(performance.now() - t0) };
}

interface CommuneHit {
  label: string;
  citycode: string;
  lat: number;
  lng: number;
}

async function searchCommune(q: string): Promise<CommuneHit[]> {
  const r = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q)}&type=municipality&limit=6`);
  const j = await r.json();
  return (j.features ?? []).map((f: any) => ({
    label: `${f.properties.city ?? f.properties.label} (${f.properties.postcode ?? ""})`,
    citycode: f.properties.citycode,
    lat: f.geometry.coordinates[1],
    lng: f.geometry.coordinates[0],
  }));
}

export default function Home() {
  const campaigns = useCampaigns();
  const nav = useNavigate();
  const sync = useSyncState();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [joinLink, setJoinLink] = useState("");
  const counts = useLiveQuery(async () => {
    const m = new Map<string, { spots: number; obs: number; circuits: number }>();
    for (const c of await db.campaigns.toArray()) {
      m.set(c.id, {
        spots: (await db.spots.where("campaign_id").equals(c.id).toArray()).filter((s) => !s.deleted).length,
        obs: await db.observations.where("campaign_id").equals(c.id).count(),
        circuits: (await db.circuits.where("campaign_id").equals(c.id).toArray()).filter((s) => !s.deleted).length,
      });
    }
    return m;
  }, [campaigns?.length]);

  const demo = async (kind: "jury" | "journee" | "avant_apres") => {
    setBusy(kind);
    try {
      const r = await loadScenario(kind);
      setMsg(`Scénario chargé en ${r.ms} ms.`);
      nav(kind === "jury" ? `/c/${r.id}/demo` : kind === "avant_apres" ? `/c/${r.id}/diagnostic?onglet=avant_apres` : `/c/${r.id}/analyse`);
    } finally {
      setBusy(null);
    }
  };

  const join = () => {
    const m = joinLink.match(/#\/t\/([\w-]+)/) ?? joinLink.match(/^([\w-]{10,})$/);
    if (m) nav(`/t/${m[1]}`);
    else setMsg("Lien non reconnu : collez le lien complet du QR code.");
  };

  return (
    <div className="main">
      <div className="page">
        <div className="row between top">
          <div style={{ maxWidth: 760 }}>
            <h1>Enquêtes de stationnement — occupation, rotation, durées</h1>
            <p className="muted">
              Pré-inventaire des places sur orthophoto IGN, circuits d'enquête, relevé mobile hors-ligne horodaté et géolocalisé, rapprochement des véhicules entre passages,
              grille d'occupation–rotation, durées et ratios selon la méthode CERTU.
            </p>
          </div>
          <div className="col" style={{ minWidth: 260 }}>
            <button className="primary big" onClick={() => demo("jury")} disabled={!!busy}>
              ★ Charger le scénario Démo Jury
            </button>
            <button onClick={() => demo("journee")} disabled={!!busy}>
              Journée type 06 h–20 h (données simulées)
            </button>
            <button onClick={() => demo("avant_apres")} disabled={!!busy} title="Relevé T0 daté 52 semaines plus tôt et relevé T1 après passage de deux rues en payant rotatif">
              Avant / après une réforme (T0 + T1, simulés)
            </button>
            <button onClick={() => setCreating(true)}>+ Nouvelle campagne</button>
          </div>
        </div>
        {msg && <div className="notice" style={{ margin: "0.6rem 0" }}>{msg}</div>}

        <h2 style={{ marginTop: "1.2rem" }}>Campagnes sur cet appareil</h2>
        {!campaigns?.length && <p className="muted">Aucune campagne. Chargez le scénario de démonstration ou créez une campagne.</p>}
        <div className="cols-3">
          {campaigns?.map((c) => {
            const k = counts?.get(c.id);
            return (
              <div key={c.id} className="card">
                <div className="row between">
                  <strong>{c.name || "Sans titre"}</strong>
                  <span className="badge">{c.locked ? "🔒 Validée" : (CAMPAIGN_STATUS.find((s) => s.id === c.status)?.label ?? c.status)}</span>
                </div>
                <div className="tiny" style={{ margin: "0.3rem 0 0.6rem" }}>
                  {c.study_id} · {c.commune} ({c.insee}) · {fmtDate(c.date_start)}
                  {c.date_end !== c.date_start ? ` → ${fmtDate(c.date_end)}` : ""}
                </div>
                <div className="row tiny">
                  <span>{k?.spots ?? "…"} places/sections</span>·<span>{k?.circuits ?? "…"} circuits</span>·<span>{k?.obs ?? "…"} observations</span>
                </div>
                <div className="row" style={{ marginTop: "0.7rem" }}>
                  <Link className="btn primary" to={`/c/${c.id}`}>
                    Ouvrir
                  </Link>
                  <Link className="btn" to={`/c/${c.id}/inventaire`}>
                    Inventaire
                  </Link>
                  <button
                    className="ghost danger"
                    onClick={async () => {
                      if (!confirm(`Supprimer la campagne « ${c.name} » ? Les autres appareils la verront supprimée après synchronisation.`)) return;
                      await softDelete("campaigns", c.id);
                    }}
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="cols-2" style={{ marginTop: "1.4rem" }}>
          <div className="card">
            <h3>Rejoindre un circuit (enquêteur)</h3>
            <p className="tiny">Scannez le QR code affiché par le chargé d'études, ou collez ici le lien reçu.</p>
            <div className="row">
              <input className="grow" placeholder="https://…/#/t/…" value={joinLink} onChange={(e) => setJoinLink(e.target.value)} />
              <button onClick={join}>Ouvrir</button>
            </div>
          </div>
          <div className="card">
            <h3>Serveur de synchronisation</h3>
            {sync.server ? (
              <>
                <p className="tiny">Connecté. Les téléphones sur le même réseau Wi-Fi peuvent ouvrir :</p>
                <ul className="tiny" style={{ margin: 0 }}>
                  {sync.lanUrls.map((u) => (
                    <li key={u}>
                      <code>{u}</code>
                    </li>
                  ))}
                </ul>
                <p className="tiny">Authentification : {sync.auth ? "activée" : "mode atelier (sans compte)"} · Reconnaissance visuelle :{" "}
                  {sync.vision ? `disponible${sync.visionProvider ? ` (${sync.visionProvider === "gemini" ? "Gemini, Google" : "Claude, Anthropic"})` : ""}` : "non configurée"}</p>
              </>
            ) : (
              <p className="tiny">
                Aucun serveur joignable : l'application fonctionne entièrement en local (IndexedDB). Lancez <code>npm start</code> pour la synchronisation multi-appareils.
              </p>
            )}
          </div>
        </div>
      </div>
      {creating && <NewCampaign onClose={() => setCreating(false)} onCreated={(id) => nav(`/c/${id}/parametres`)} />}
    </div>
  );
}

function NewCampaign({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CommuneHit[]>([]);
  const [commune, setCommune] = useState<CommuneHit | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const search = async () => {
    try {
      setHits(await searchCommune(q));
    } catch {
      setErr("Recherche indisponible hors connexion : saisissez le code INSEE dans les paramètres.");
    }
  };

  const create = async () => {
    const id = uid();
    const now = nowIso();
    const year = new Date().getFullYear();
    const sched = { ...DEFAULT_SCHEDULE };
    const c: Campaign = {
      id,
      campaign_id: id,
      updated_at: now,
      created_at: now,
      study_id: `${commune?.citycode ?? "00000"}-${year}-${id.slice(0, 4).toUpperCase()}`,
      name: name || `Enquête ${commune?.label ?? ""}`.trim(),
      commune: commune?.label.replace(/\s*\(.*\)$/, "") ?? "",
      insee: commune?.citycode ?? "",
      client: "",
      operator: "",
      date_start: new Date().toISOString().slice(0, 10),
      date_end: new Date().toISOString().slice(0, 10),
      status: "brouillon",
      protocols: ["occupation_rotation", "inventaire"],
      perimeter: null,
      area_ha: null,
      buffer_m: 250,
      schedule: sched,
      passes: generatePasses(sched),
      id_mode: "RGPD_VISUAL_ONLY",
      fragment_rule: "first4",
      fiche: {},
      events: [],
      center: commune ? [commune.lat, commune.lng] : [43.1245, 5.9281],
      zoom: commune ? 16 : 17,
      numbering: { placePrefix: "P", sectionPrefix: "S", start: 1, step: 1, digits: 2, parity: "none" },
      tenant_id: getSession().tenant_id ?? "default",
    };
    await put("campaigns", c);
    onCreated(id);
  };

  return (
    <Modal title="Nouvelle campagne" onClose={onClose}>
      <div className="col">
        <label className="field">
          Nom de l'étude
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Centre-ville — état initial" />
        </label>
        <label className="field">
          Commune
          <div className="row">
            <input className="grow" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} placeholder="Nom de la commune" />
            <button onClick={search}>Rechercher</button>
          </div>
        </label>
        {hits.length > 0 && (
          <div className="row">
            {hits.map((h) => (
              <button key={h.citycode + h.label} className={commune?.citycode === h.citycode ? "active small" : "small"} onClick={() => setCommune(h)}>
                {h.label} · {h.citycode}
              </button>
            ))}
          </div>
        )}
        {err && <div className="notice warn">{err}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button onClick={onClose}>Annuler</button>
          <button className="primary" onClick={create}>
            Créer
          </button>
        </div>
      </div>
    </Modal>
  );
}
