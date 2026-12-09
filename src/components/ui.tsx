import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { usePendingCount } from "../db/store";
import { useSyncState } from "../db/sync";
import type { Level } from "../lib/analysis";

export function download(filename: string, content: BlobPart | Blob, mime = "text/plain;charset=utf-8") {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Pastille de synchronisation (US-22) : en ligne / hors ligne / éléments en attente. */
export function SyncBadge({ compact = false }: { compact?: boolean }) {
  const s = useSyncState();
  const pending = usePendingCount();
  const label = !s.online ? "Hors ligne" : s.server ? (pending ? `${pending} en attente` : "Synchronisé") : "Local (serveur absent)";
  const level = !s.online ? "warning" : s.server ? (pending ? "warning" : "good") : "neutral";
  return (
    <span className={`badge ${level}`} title={s.error ?? (s.lastSync ? `Dernière synchro ${new Date(s.lastSync).toLocaleTimeString("fr-FR")}` : "")} style={compact ? { background: "rgba(255,255,255,.15)", color: "inherit", borderColor: "transparent" } : undefined}>
      {label}
    </span>
  );
}

export function LevelBadge({ level, children }: { level: Level; children: ReactNode }) {
  const icon = level === "good" ? "✓" : level === "warning" ? "!" : level === "serious" ? "!!" : level === "critical" ? "✕" : "";
  return (
    <span className={`badge ${level}`}>
      {icon && <span aria-hidden>{icon}</span>}
      {children}
    </span>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} style={wide ? { maxWidth: 1100 } : undefined}>
        <div className="row between" style={{ marginBottom: "0.6rem" }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="ghost" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="ghost" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface ToastState {
  text: string;
  action?: { label: string; run: () => void };
  id: number;
}

export function useToast(ms = 4500) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<number>(0);
  const show = (text: string, action?: ToastState["action"]) => {
    window.clearTimeout(timer.current);
    setToast({ text, action, id: Date.now() });
    timer.current = window.setTimeout(() => setToast(null), ms);
  };
  const node = toast ? (
    <div className="toast" role="status" aria-live="polite">
      <span>{toast.text}</span>
      {toast.action && (
        <button
          onClick={() => {
            toast.action!.run();
            setToast(null);
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  ) : null;
  return { show, node, hide: () => setToast(null) };
}

export function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card kpi">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? "active" : ""} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export const fmtTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—");
export const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR") : "—");
export const pct = (v: number, d = 0) => `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: d })} %`;
export const fr = (v: number, d = 1) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card flat" style={{ textAlign: "center", color: "var(--ink-2)", padding: "2rem" }}>{children}</div>;
}

/** Champ texte enregistré à la sortie du champ ou sur Entrée (évite une écriture en base à chaque frappe). */
export function LazyInput({ value, onCommit, ...rest }: { value: string; onCommit: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      {...rest}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}
