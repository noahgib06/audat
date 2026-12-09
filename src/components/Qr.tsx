import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { put, uid } from "../db/store";
import { useSyncState } from "../db/sync";
import type { Campaign, Circuit } from "../types";

/** QR code SVG (aucun appel réseau). */
export function Qr({ text, size = 168 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(text, { type: "svg", margin: 1, width: size, errorCorrectionLevel: "M" }).then(setSvg, () => setSvg(""));
  }, [text, size]);
  return <div className="qr" style={{ width: size + 20, height: size + 20 }} aria-label={`QR code : ${text}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Adresse à laquelle un téléphone du réseau local peut joindre ce poste. */
export function usePhoneBase(): { base: string; https: boolean; note: string | null } {
  const s = useSyncState();
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  if (!local) return { base: location.origin + location.pathname.replace(/index\.html$/, ""), https: location.protocol === "https:", note: null };
  const https = s.lanUrls.find((u) => u.startsWith("https://"));
  if (https) return { base: https + "/", https: true, note: "Le téléphone doit être sur le même réseau Wi-Fi ; acceptez le certificat local à la première ouverture." };
  return { base: location.origin + "/", https: false, note: "Serveur de synchronisation absent : lancez « npm start » pour obtenir une adresse joignable par les téléphones." };
}

export const newToken = () => uid().replace(/-/g, "").slice(0, 14);

/** Attribue un jeton d'accès au circuit (US-21), valable jusqu'au lendemain de la fin de campagne. */
export async function ensureToken(campaign: Campaign, circuit: Circuit, renew = false): Promise<Circuit> {
  if (circuit.token && !renew && (!circuit.token_expires || circuit.token_expires > new Date().toISOString())) return circuit;
  const end = new Date(`${campaign.date_end || campaign.date_start}T23:59:59`);
  end.setDate(end.getDate() + 1);
  const minEnd = Date.now() + 2 * 24 * 3600 * 1000;
  return put("circuits", { ...circuit, token: newToken(), token_expires: new Date(Math.max(end.getTime(), minEnd)).toISOString() });
}

export function CircuitQr({ campaign, circuit }: { campaign: Campaign; circuit: Circuit }) {
  const { base, note } = usePhoneBase();
  const sync = useSyncState();
  const [busy, setBusy] = useState(false);
  const url = circuit.token ? `${base}#/t/${circuit.token}` : null;
  return (
    <div className="card flat col" style={{ alignItems: "center", textAlign: "center" }}>
      <div className="row">
        <span className="swatch" style={{ background: circuit.color }} />
        <strong>{circuit.name}</strong>
        <span className="tiny">{circuit.spot_ids.length} places</span>
      </div>
      {url ? (
        <>
          <Qr text={url} />
          <code style={{ fontSize: "0.72rem", wordBreak: "break-all" }}>{url}</code>
          <div className="tiny">
            {sync.server ? (sync.pending ? "Jeton en cours d'envoi au serveur…" : "Prêt : scannez avec l'appareil photo du téléphone") : "Hors ligne : le jeton sera envoyé au retour du serveur"}
          </div>
        </>
      ) : (
        <div className="tiny">Aucun lien actif pour ce circuit.</div>
      )}
      <button
        className="small"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await ensureToken(campaign, circuit, !!circuit.token);
          } finally {
            setBusy(false);
          }
        }}
      >
        {circuit.token ? "Régénérer le lien (révoque l'ancien)" : "Créer le lien et le QR code"}
      </button>
      {note && <div className="tiny">{note}</div>}
    </div>
  );
}
