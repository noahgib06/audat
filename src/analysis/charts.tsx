import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { download } from "../components/ui";
import { DURATION_CLASSES, type Analysis, type DurationClass } from "../lib/analysis";

/* ---------- utilitaires ---------- */

export function useWidth<T extends HTMLElement>(initial = 720) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.max(320, Math.round(e[0].contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}

export function niceMax(v: number, steps = 5): { max: number; step: number } {
  if (v <= 0) return { max: 1, step: 1 };
  const raw = v / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  return { max: Math.ceil(v / step) * step, step };
}

/** Rectangle aux coins supérieurs arrondis (extrémité de donnée, ancrée à la ligne de base). */
export function topRounded(x: number, y: number, w: number, h: number, r = 4) {
  const rr = Math.max(0, Math.min(r, h, w / 2));
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/** Remplace les variables CSS par leurs valeurs calculées pour un export autonome. */
function inlineVars(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const cs = getComputedStyle(svg);
  const html = new XMLSerializer().serializeToString(clone).replace(/var\((--[a-z0-9_-]+)\)/gi, (_, v) => cs.getPropertyValue(v).trim() || "#888");
  const bg = cs.getPropertyValue("--surface").trim() || "#fff";
  return html.replace(/<svg([^>]*)>/, `<svg$1><rect width="100%" height="100%" fill="${bg}"/>`);
}

export function exportSvg(svg: SVGSVGElement | null, name: string) {
  if (!svg) return;
  download(`${name}.svg`, inlineVars(svg), "image/svg+xml");
}

export function exportPng(svg: SVGSVGElement | null, name: string, scale = 3) {
  if (!svg) return;
  const text = inlineVars(svg);
  const w = svg.viewBox.baseVal.width || svg.clientWidth;
  const h = svg.viewBox.baseVal.height || svg.clientHeight;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = w * scale;
    c.height = h * scale;
    const ctx = c.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, w, h);
    c.toBlob((b) => b && download(`${name}.png`, b));
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text);
}

export function Tooltip({ x, y, children, containerW }: { x: number; y: number; children: ReactNode; containerW: number }) {
  const left = x + 220 > containerW ? x - 230 : x + 14;
  return (
    <div className="chart-tooltip" style={{ left, top: Math.max(0, y - 10) }}>
      {children}
    </div>
  );
}

/* ---------- graphique empilé des durées (US-54) ---------- */

export const CLASS_VAR: Record<DurationClass, string> = {
  ventouse: "var(--c-ventouse)",
  sortie: "var(--c-sortie)",
  entree: "var(--c-entree)",
  tres_longue: "var(--c-tres_longue)",
  longue: "var(--c-longue)",
  moyenne: "var(--c-moyenne)",
  courte: "var(--c-courte)",
  tres_courte: "var(--c-tres_courte)",
};

const fmt = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });

/**
 * Véhicules garés par classe de durée, passage par passage, empilés du bas vers le haut dans l'ordre du graphique
 * du sujet. Un seul axe : l'unité (véhicules ou % de la capacité) se choisit par bascule — jamais deux échelles.
 * Lignes de référence : capacité (continue) et occupation moyenne (pointillés), nommées à leur extrémité.
 */
export function DurationChart({ a, unit, height = 360, svgRef }: { a: Analysis; unit: "veh" | "pct"; height?: number; svgRef?: React.RefObject<SVGSVGElement | null> }) {
  const { ref, w } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const M = { l: 46, r: 112, t: 14, b: 34 };
  const iw = w - M.l - M.r;
  const ih = height - M.t - M.b;
  const n = a.passes.length;
  const band = iw / Math.max(1, n);
  const bw = Math.min(46, band * 0.58);
  const surveyed = a.stats.filter((s) => s.surveyed && !s.pass.night);
  const meanOcc = surveyed.length ? surveyed.reduce((s, x) => s + x.occupied, 0) / surveyed.length : 0;
  const meanPct = surveyed.length ? surveyed.reduce((s, x) => s + x.pct, 0) / surveyed.length : 0;
  const val = (v: number, cap: number) => (unit === "pct" ? (cap ? (v / cap) * 100 : 0) : v);
  const maxV = useMemo(() => {
    let m = unit === "pct" ? 100 : 0;
    for (const s of a.stats) {
      const tot = DURATION_CLASSES.reduce((x, c) => x + s.byClass[c.id], 0);
      m = Math.max(m, val(tot, s.capacity), unit === "veh" ? s.capacity : 0);
    }
    return m;
  }, [a, unit]); // eslint-disable-line react-hooks/exhaustive-deps
  const { max, step } = niceMax(maxV * 1.04);
  const y = (v: number) => M.t + ih - (v / max) * ih;
  const ticks: number[] = [];
  for (let t = 0; t <= max + 1e-9; t += step) ticks.push(t);
  const capY = unit === "pct" ? y(100) : null;

  return (
    <div ref={ref} style={{ position: "relative" }} onMouseLeave={() => setHover(null)}>
      <svg ref={svgRef} width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Véhicules garés par classe de durée et par passage" style={{ display: "block", fontFamily: "system-ui, sans-serif" }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={M.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
            <text x={M.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">
              {fmt(t, step < 1 ? 1 : 0)}
              {unit === "pct" ? " %" : ""}
            </text>
          </g>
        ))}
        <text x={12} y={M.t + ih / 2} transform={`rotate(-90 12 ${M.t + ih / 2})`} textAnchor="middle" fontSize={11} fill="var(--ink-2)">
          {unit === "pct" ? "% de la capacité" : "Véhicules garés"}
        </text>
        {a.stats.map((s, i) => {
          const cx = M.l + band * i + band / 2;
          let acc = 0;
          const segs = DURATION_CLASSES.map((c) => ({ c: c.id, v: val(s.byClass[c.id], s.capacity) })).filter((x) => x.v > 0);
          return (
            <g key={s.pass.number}>
              {segs.map((sg, k) => {
                const y0 = y(acc);
                acc += sg.v;
                const y1 = y(acc);
                const h = Math.max(0, y0 - y1 - (k < segs.length - 1 ? 2 : 0)); // 2 px d'espace entre segments
                const top = k === segs.length - 1;
                return top ? (
                  <path key={sg.c} d={topRounded(cx - bw / 2, y1, bw, h, 4)} fill={CLASS_VAR[sg.c]} />
                ) : (
                  <rect key={sg.c} x={cx - bw / 2} y={y0 - h} width={bw} height={h} fill={CLASS_VAR[sg.c]} />
                );
              })}
              <text x={cx} y={M.t + ih + 16} textAnchor="middle" fontSize={11} fill={s.surveyed ? "var(--ink-2)" : "var(--ink-3)"}>
                {s.pass.hour.replace(":00", " h")}
              </text>
              {!s.surveyed && (
                <text x={cx} y={M.t + ih - 4} textAnchor="middle" fontSize={10} fill="var(--ink-3)">
                  —
                </text>
              )}
              <rect
                x={M.l + band * i}
                y={M.t}
                width={band}
                height={ih}
                fill="transparent"
                onMouseMove={(e) => {
                  const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setHover({ i, x: e.clientX - r.left, y: e.clientY - r.top });
                }}
              />
            </g>
          );
        })}
        {/* capacité : ligne continue (variable si des places sont neutralisées) */}
        {unit === "pct" ? (
          <line x1={M.l} x2={M.l + iw} y1={capY!} y2={capY!} stroke="var(--ink)" strokeWidth={2} />
        ) : (
          <polyline
            fill="none"
            stroke="var(--ink)"
            strokeWidth={2}
            points={a.stats.flatMap((s, i) => [`${M.l + band * i},${y(s.capacity || a.totalCapacity)}`, `${M.l + band * (i + 1)},${y(s.capacity || a.totalCapacity)}`]).join(" ")}
          />
        )}
        <text x={M.l + iw + 6} y={(unit === "pct" ? capY! : y(a.stats[n - 1]?.capacity || a.totalCapacity)) + 4} fontSize={11} fill="var(--ink)">
          Capacité
        </text>
        {surveyed.length > 0 && (
          <>
            <line x1={M.l} x2={M.l + iw} y1={y(unit === "pct" ? meanPct * 100 : meanOcc)} y2={y(unit === "pct" ? meanPct * 100 : meanOcc)} stroke="var(--ink-2)" strokeWidth={2} strokeDasharray="6 4" />
            <text x={M.l + iw + 6} y={y(unit === "pct" ? meanPct * 100 : meanOcc) + 4} fontSize={11} fill="var(--ink-2)">
              Occupation moy.
            </text>
          </>
        )}
        <line x1={M.l} x2={M.l + iw} y1={M.t + ih} y2={M.t + ih} stroke="var(--axis)" strokeWidth={1} />
        {hover && <line x1={M.l + band * hover.i + band / 2} x2={M.l + band * hover.i + band / 2} y1={M.t} y2={M.t + ih} stroke="var(--axis)" strokeDasharray="2 3" pointerEvents="none" />}
      </svg>
      {hover && a.stats[hover.i] && (
        <Tooltip x={hover.x} y={hover.y} containerW={w}>
          <ChartTip s={a.stats[hover.i]} />
        </Tooltip>
      )}
    </div>
  );
}

function ChartTip({ s }: { s: Analysis["stats"][number] }) {
  const tot = DURATION_CLASSES.reduce((x, c) => x + s.byClass[c.id], 0);
  return (
    <div>
      <strong>{s.pass.label}</strong>
      {!s.surveyed ? (
        <div className="tiny">Non relevé</div>
      ) : (
        <>
          {[...DURATION_CLASSES].reverse().map((c) => (
            <div key={c.id} className="r">
              <span>
                <span className="k" style={{ background: CLASS_VAR[c.id], height: 8, width: 8 }} /> {c.short}
              </span>
              <strong className="num">{s.byClass[c.id]}</strong>
            </div>
          ))}
          <hr style={{ margin: "0.3rem 0" }} />
          <div className="r">
            <span>Occupées</span>
            <strong className="num">
              {tot} / {s.capacity} ({fmt(s.pct * 100)} %)
            </strong>
          </div>
          <div className="r">
            <span>Entrées / sorties</span>
            <strong className="num">
              +{s.arrivals} / −{s.departures}
            </strong>
          </div>
          <div className="r">
            <span>Hors case</span>
            <strong className="num">{s.offSpot}</strong>
          </div>
        </>
      )}
    </div>
  );
}

export function DurationLegend() {
  return (
    <div className="legend" aria-label="Légende">
      {DURATION_CLASSES.map((c) => (
        <span key={c.id} className="item" title={c.hint}>
          <span className="swatch" style={{ background: CLASS_VAR[c.id] }} /> {c.label}
        </span>
      ))}
      <span className="item">
        <svg width="18" height="6" aria-hidden>
          <line x1="0" x2="18" y1="3" y2="3" stroke="var(--ink)" strokeWidth="2" />
        </svg>
        Capacité
      </span>
      <span className="item">
        <svg width="18" height="6" aria-hidden>
          <line x1="0" x2="18" y1="3" y2="3" stroke="var(--ink-2)" strokeWidth="2" strokeDasharray="5 3" />
        </svg>
        Occupation moyenne
      </span>
    </div>
  );
}

export function DurationTable({ a }: { a: Analysis }) {
  return (
    <div className="table-wrap">
      <table className="grid-table">
        <thead>
          <tr>
            <th style={{ left: 0, position: "sticky", zIndex: 3 }}>Classe</th>
            {a.passes.map((p) => (
              <th key={p.number}>{p.hour.replace(":00", " h")}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...DURATION_CLASSES].reverse().map((c) => (
            <tr key={c.id}>
              <th>
                <span className="swatch" style={{ background: CLASS_VAR[c.id] }} /> {c.label}
              </th>
              {a.stats.map((s) => (
                <td key={s.pass.number}>{s.surveyed ? s.byClass[c.id] : ""}</td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>Occupées / capacité</th>
            {a.stats.map((s) => (
              <td key={s.pass.number}>{s.surveyed ? `${s.occupied} / ${s.capacity}` : ""}</td>
            ))}
          </tr>
          <tr>
            <th>Entrées</th>
            {a.stats.map((s) => (
              <td key={s.pass.number}>{s.surveyed ? s.arrivals : ""}</td>
            ))}
          </tr>
          <tr>
            <th>Sorties</th>
            {a.stats.map((s) => (
              <td key={s.pass.number}>{s.surveyed ? s.departures : ""}</td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/* ---------- flux entrées / sorties (US-52) ---------- */

/** Entrées au-dessus de la ligne de base, sorties en dessous ; le solde vérifie Occ(t) = Occ(t−1) + E − S. */
export function FlowChart({ a, height = 220 }: { a: Analysis; height?: number }) {
  const { ref, w } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const M = { l: 46, r: 16, t: 12, b: 28 };
  const iw = w - M.l - M.r;
  const ih = height - M.t - M.b;
  const n = a.passes.length;
  const band = iw / Math.max(1, n);
  const bw = Math.min(16, band * 0.28);
  const m = Math.max(1, ...a.stats.map((s) => Math.max(s.arrivals, s.departures)));
  const { max, step } = niceMax(m);
  const mid = M.t + ih / 2;
  const sc = (v: number) => (v / max) * (ih / 2);
  const ticks: number[] = [];
  for (let t = -max; t <= max + 1e-9; t += step) ticks.push(t);
  return (
    <div ref={ref} style={{ position: "relative" }} onMouseLeave={() => setHover(null)}>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label="Entrées et sorties par passage" style={{ display: "block" }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={M.l + iw} y1={mid - sc(t)} y2={mid - sc(t)} stroke={t === 0 ? "var(--axis)" : "var(--grid)"} />
            <text x={M.l - 6} y={mid - sc(t) + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">
              {fmt(Math.abs(t))}
            </text>
          </g>
        ))}
        {a.stats.map((s, i) => {
          const cx = M.l + band * i + band / 2;
          const show = s.surveyed && i > 0 && a.stats[i - 1].surveyed;
          return (
            <g key={s.pass.number}>
              {show && s.arrivals > 0 && <path d={topRounded(cx - bw - 1, mid - sc(s.arrivals), bw, sc(s.arrivals), 4)} fill="var(--c-entree)" />}
              {show && s.departures > 0 && (
                <path d={topRounded(cx + 1, mid - sc(s.departures), bw, sc(s.departures), 4)} transform={`translate(0 ${2 * mid}) scale(1 -1)`} fill="var(--c-sortie)" style={{ transformBox: "view-box" }} />
              )}
              <text x={cx} y={height - 8} textAnchor="middle" fontSize={11} fill="var(--ink-2)">
                {s.pass.hour.replace(":00", " h")}
              </text>
              <rect
                x={M.l + band * i}
                y={M.t}
                width={band}
                height={ih}
                fill="transparent"
                onMouseMove={(e) => {
                  const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setHover({ i, x: e.clientX - r.left, y: e.clientY - r.top });
                }}
              />
            </g>
          );
        })}
        <text x={M.l + 4} y={M.t + 10} fontSize={11} fill="var(--ink-2)">
          ▲ Entrées
        </text>
        <text x={M.l + 4} y={M.t + ih - 2} fontSize={11} fill="var(--ink-2)">
          ▼ Sorties
        </text>
      </svg>
      {hover && (
        <Tooltip x={hover.x} y={hover.y} containerW={w}>
          {(() => {
            const s = a.stats[hover.i];
            const p = a.stats[hover.i - 1];
            const ok = p && s.surveyed && p.surveyed ? p.occupied + s.arrivals - s.departures === s.occupied : null;
            return (
              <div>
                <strong>{s.pass.label}</strong>
                <div className="r">
                  <span>
                    <span className="k" style={{ background: "var(--c-entree)", height: 8, width: 8 }} /> Entrées
                  </span>
                  <strong>{s.arrivals}</strong>
                </div>
                <div className="r">
                  <span>
                    <span className="k" style={{ background: "var(--c-sortie)", height: 8, width: 8 }} /> Sorties
                  </span>
                  <strong>{s.departures}</strong>
                </div>
                {ok != null && (
                  <div className="tiny">
                    {p.occupied} + {s.arrivals} − {s.departures} = {p.occupied + s.arrivals - s.departures} {ok ? "✓" : "≠"} {s.occupied} occupées
                  </div>
                )}
              </div>
            );
          })()}
        </Tooltip>
      )}
    </div>
  );
}

export function exportCsvTable(name: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  download(`${name}.csv`, "﻿" + [header, ...rows].map((r) => r.map(esc).join(";")).join("\r\n"), "text/csv;charset=utf-8");
}
