import { useMemo, useState } from "react";
import { Sheet } from "../components/ui";
import { bearing, destination, distance, distanceToGeom, fmtM, type LatLng } from "../lib/geo";
import { INFRACTIONS } from "../lib/labels";
import type { FragmentRule } from "../lib/plate";
import type { Campaign, InfractionCode, Spot, Troncon } from "../types";
import type { Fix } from "./position";
import { emptyDraft, VehicleForm, type VehicleDraft } from "./VehicleForm";

export interface OffSpotResult {
  attach: Spot | null;
  infraction: InfractionCode;
  opposite: boolean;
  point: LatLng | null;
  accuracy: number | null;
  simulated: boolean;
  draft: VehicleDraft;
}

/** Largeur de chaussée appliquée au point d'un véhicule relevé sur le côté opposé (US-43). */
export const OPPOSITE_OFFSET_M = 7;

/**
 * Relevé hors-case (US-40 à US-43) : position GPS capturée à l'ouverture, rattachement automatique à la place
 * ou section la plus proche du circuit, infraction normalisée CERTU, côté opposé, identification facultative.
 * Le pointeur du circuit n'est pas modifié : l'enquêteur revient exactement sur la place en cours (US-41).
 */
export function OffSpotSheet({
  campaign,
  spots,
  troncons,
  activeSpot,
  initialFix,
  recapture,
  xxl,
  onClose,
  onSave,
}: {
  campaign: Campaign;
  spots: Spot[];
  troncons: Troncon[];
  activeSpot?: Spot;
  initialFix: Fix | null;
  recapture: () => Fix | null;
  xxl?: boolean;
  onClose: () => void;
  onSave: (r: OffSpotResult) => void;
}) {
  const [fix, setFix] = useState<Fix | null>(initialFix);
  const ranked = useMemo(() => {
    if (!fix) return spots.map((s) => ({ s, d: null as number | null }));
    const p: LatLng = [fix.lat, fix.lng];
    return spots.map((s) => ({ s, d: distanceToGeom(p, s.geom) })).sort((a, b) => a.d! - b.d!);
  }, [fix, spots]);
  /** Place la plus proche si le GPS est plausible (≤ 60 m), sinon la place en cours du circuit. */
  const defaultAttach = (f: Fix | null) => {
    if (!f) return activeSpot?.id ?? spots[0]?.id ?? "";
    const p: LatLng = [f.lat, f.lng];
    let best: { id: string; d: number } | null = null;
    for (const s of spots) {
      const d = distanceToGeom(p, s.geom);
      if (!best || d < best.d) best = { id: s.id, d };
    }
    return best && best.d <= 60 ? best.id : (activeSpot?.id ?? best?.id ?? "");
  };
  const [attachId, setAttachId] = useState<string>(() => defaultAttach(initialFix));
  const [infraction, setInfraction] = useState<InfractionCode | null>(null);
  const [opposite, setOpposite] = useState(false);
  const [draft, setDraft] = useState<VehicleDraft>(emptyDraft());
  const [ident, setIdent] = useState(false);
  const attach = spots.find((s) => s.id === attachId) ?? null;
  const troncon = troncons.find((t) => t.id === attach?.troncon_id);
  const dist = fix && attach ? distanceToGeom([fix.lat, fix.lng], attach.geom) : null;

  /** Point enregistré : position GPS, déportée de la largeur de chaussée si côté opposé. */
  const point = (): LatLng | null => {
    const p: LatLng | null = fix ? [fix.lat, fix.lng] : attach ? attach.center : null;
    if (!p || !opposite) return p;
    const ref = attach?.center;
    const b = ref && distance(p, ref) > 1 ? bearing(p, ref) : ((attach?.heading ?? 0) + 90) % 360;
    return destination(p, b, OPPOSITE_OFFSET_M);
  };

  const save = () => {
    if (!infraction) return;
    const pt = point();
    onSave({ attach, infraction, opposite, point: pt, accuracy: fix?.accuracy ?? null, simulated: !!fix?.simulated, draft });
  };

  return (
    <Sheet title="+ Hors-case" onClose={onClose}>
      <div className={xxl ? "xxl col" : "col"} style={{ gap: "0.7rem" }}>
        <div className="card flat" style={{ padding: "0.6rem 0.75rem" }}>
          <div className="row between">
            <div>
              {fix ? (
                <>
                  📍 Position {fix.simulated ? "simulée (démo)" : "GPS"} · précision {fix.accuracy} m
                </>
              ) : (
                <>📍 Position indisponible : rattachement à la place en cours</>
              )}
            </div>
            <button
              className="small"
              onClick={() => {
                const f = recapture();
                setFix(f);
                setAttachId(defaultAttach(f));
              }}
            >
              Actualiser
            </button>
          </div>
          <label className="field" style={{ marginTop: "0.4rem" }}>
            Rattaché à (place ou section la plus proche)
            <select value={attachId} onChange={(e) => setAttachId(e.target.value)}>
              {ranked.map(({ s, d }) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.street ?? "voie"}
                  {d != null ? ` · ${fmtM(d)}` : ""}
                </option>
              ))}
            </select>
          </label>
          {attach && (
            <div className="tiny" style={{ marginTop: "0.25rem" }}>
              {troncon ? `Tronçon ${troncon.code} — ${troncon.street}` : "Tronçon non renseigné"}
              {dist != null ? ` · à ${fmtM(dist)}` : ""}
            </div>
          )}
        </div>

        <div>
          <h3 style={{ marginBottom: "0.4rem" }}>Infraction (code CERTU)</h3>
          <div className="choice-grid four" role="radiogroup" aria-label="Type d'infraction">
            {INFRACTIONS.map((i) => (
              <button key={i.id} role="radio" aria-checked={infraction === i.id} className={infraction === i.id ? "active" : ""} onClick={() => setInfraction(i.id)}>
                <span className="ico" aria-hidden>
                  {i.icon}
                </span>
                <span>
                  {i.label} <span className="kbd">{i.id}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <label className="check">
          <input type="checkbox" checked={opposite} onChange={(e) => setOpposite(e.target.checked)} />
          Côté opposé de la rue (point déporté de ~{OPPOSITE_OFFSET_M} m, compté à part)
        </label>

        {!ident ? (
          <button onClick={() => setIdent(true)}>+ Identifier le véhicule (facultatif : savoir s'il reste)</button>
        ) : (
          <VehicleForm mode={campaign.id_mode} rule={(campaign.fragment_rule ?? "first4") as FragmentRule} value={draft} onChange={setDraft} compact />
        )}

        <button className="primary big" onClick={save} disabled={!infraction}>
          {infraction ? "Enregistrer et revenir au circuit" : "Choisir le type d'infraction"}
        </button>
      </div>
    </Sheet>
  );
}
