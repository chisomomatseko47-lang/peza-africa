import { useEffect, useState, type ReactNode } from "react";
import { Search, X, ChevronLeft, ChevronRight, Inbox, Loader2, type LucideIcon } from "lucide-react";
import { cx } from "./format";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-stone-900">{title}</h1>
        {subtitle && <p className="text-sm text-stone-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, title, action, pad = true }: { children: ReactNode; className?: string; title?: string; action?: ReactNode; pad?: boolean }) {
  return (
    <section className={cx("rounded-xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)]", className)}>
      {title && (
        <header className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
          <h2 className="text-[13px] font-semibold text-stone-800">{title}</h2>
          {action}
        </header>
      )}
      <div className={pad ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, icon: Icon, tone = "stone", trend, onClick }: { label: string; value: ReactNode; hint?: ReactNode; icon: LucideIcon; tone?: "stone" | "amber" | "emerald" | "rose" | "sky" | "violet"; trend?: number | null; onClick?: () => void }) {
  const tones = { stone: "bg-stone-100 text-stone-700", amber: "bg-amber-50 text-amber-700", emerald: "bg-emerald-50 text-emerald-700", rose: "bg-rose-50 text-rose-700", sky: "bg-sky-50 text-sky-700", violet: "bg-violet-50 text-violet-700" };
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className={cx("group text-left rounded-xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(28,25,23,0.04)] transition", onClick && "hover:border-stone-300 hover:shadow-md")}>
      <div className="flex items-start justify-between">
        <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-stone-500">{label}</span>
        <span className={cx("grid h-8 w-8 place-items-center rounded-lg", tones[tone])}><Icon className="h-4 w-4" /></span>
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-stone-900 tabular-nums">{value}</div>
      <div className="mt-1 flex items-center gap-2 text-xs text-stone-500">
        {trend !== undefined && trend !== null && Number.isFinite(trend) && (
          <span className={cx("rounded px-1.5 py-0.5 font-medium", trend >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{trend >= 0 ? "▲" : "▼"} {Math.abs(trend).toFixed(0)}%</span>
        )}
        {hint}
      </div>
    </button>
  );
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
  processing: "bg-sky-50 text-sky-800 ring-sky-600/20",
  paid: "bg-sky-50 text-sky-800 ring-sky-600/20",
  packed: "bg-indigo-50 text-indigo-800 ring-indigo-600/20",
  shipped: "bg-violet-50 text-violet-800 ring-violet-600/20",
  delivered: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  approved: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  sent: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  live: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  collected: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  cancelled: "bg-stone-100 text-stone-600 ring-stone-500/20",
  hidden: "bg-stone-100 text-stone-600 ring-stone-500/20",
  rejected: "bg-rose-50 text-rose-800 ring-rose-600/20",
  failed: "bg-rose-50 text-rose-800 ring-rose-600/20",
  dead: "bg-rose-50 text-rose-800 ring-rose-600/20",
  suspended: "bg-rose-50 text-rose-800 ring-rose-600/20",
  admin: "bg-stone-900 text-amber-300 ring-stone-900",
  vendor: "bg-orange-50 text-orange-800 ring-orange-600/20",
  rider: "bg-violet-50 text-violet-800 ring-violet-600/20",
  customer: "bg-stone-50 text-stone-700 ring-stone-500/20",
};
const STATUS_LABEL: Record<string, string> = { processing: "Processing", shipped: "On the way", vendor: "Seller", dead: "Gave up" };

export function Badge({ status, label }: { status: string; label?: string }) {
  const text = label ?? STATUS_LABEL[status] ?? status.charAt(0).toUpperCase() + status.slice(1);
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset", STATUS_STYLES[status] ?? STATUS_STYLES.customer)}>{text}</span>;
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-lg bg-stone-100 p-1 no-scrollbar">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)} className={cx("flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium transition", value === o.value ? "bg-white text-stone-900 shadow-sm" : "text-stone-500 hover:text-stone-800")}>
          {o.label}
          {o.count !== undefined && o.count > 0 && <span className={cx("rounded-full px-1.5 text-[10px] font-semibold", value === o.value ? "bg-amber-400 text-stone-900" : "bg-stone-200 text-stone-600")}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-8 text-sm text-stone-800 placeholder:text-stone-400 outline-none focus:border-stone-400 focus:ring-4 focus:ring-stone-900/5" />
      {value && <button onClick={() => onChange("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700"><X className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">{children}</div>;
}

/** Table shell: header row + body, scrolls sideways on small screens. */
export function Table({ head, children, loading, empty }: { head: ReactNode[]; children: ReactNode; loading?: boolean; empty?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-stone-200 bg-stone-50/70">
            <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.08em] text-stone-500">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-stone-100">{!loading && children}</tbody>
        </table>
      </div>
      {loading && <div className="flex items-center justify-center gap-2 py-16 text-sm text-stone-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>}
      {!loading && empty && <Empty />}
    </div>
  );
}

export function Empty({ title = "Nothing here", text = "No records match this view." }: { title?: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-stone-100 text-stone-400"><Inbox className="h-5 w-5" /></span>
      <p className="mt-3 text-sm font-medium text-stone-700">{title}</p>
      <p className="text-xs text-stone-500">{text}</p>
    </div>
  );
}

export function Pager({ offset, limit, total, onChange }: { offset: number; limit: number; total: number; onChange: (offset: number) => void }) {
  if (total <= limit) return null;
  return (
    <div className="mt-3 flex items-center justify-between text-xs text-stone-500">
      <span>{offset + 1}–{Math.min(offset + limit, total)} of {total.toLocaleString()}</span>
      <div className="flex gap-1">
        <button disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))} className="rounded-md border border-stone-200 bg-white p-1.5 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
        <button disabled={offset + limit >= total} onClick={() => onChange(offset + limit)} className="rounded-md border border-stone-200 bg-white p-1.5 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

type BtnTone = "primary" | "secondary" | "danger" | "success" | "ghost";
export function Button({ children, tone = "secondary", onClick, disabled, loading, icon: Icon, size = "md", type = "button" }: { children?: ReactNode; tone?: BtnTone; onClick?: () => void; disabled?: boolean; loading?: boolean; icon?: LucideIcon; size?: "sm" | "md"; type?: "button" | "submit" }) {
  const tones: Record<BtnTone, string> = {
    primary: "bg-stone-900 text-white hover:bg-stone-800 shadow-sm",
    secondary: "bg-white text-stone-800 border border-stone-200 hover:bg-stone-50 shadow-sm",
    danger: "bg-rose-600 text-white hover:bg-rose-700 shadow-sm",
    success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm",
    ghost: "text-stone-600 hover:bg-stone-100",
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading} className={cx("inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-50", size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3.5 text-sm", tones[tone])}>
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : Icon && <Icon className="h-3.5 w-3.5" />}
      {children}
    </button>
  );
}

/** Right-hand slide-over for record details. */
export function Panel({ open, onClose, title, subtitle, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-stone-950/30 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-200">
        <header className="flex items-start justify-between gap-4 border-b border-stone-100 px-6 py-4">
          <div className="min-w-0"><h2 className="truncate text-base font-semibold text-stone-900">{title}</h2>{subtitle && <div className="mt-0.5 text-xs text-stone-500">{subtitle}</div>}</div>
          <button onClick={onClose} className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"><X className="h-4 w-4" /></button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-stone-100 bg-stone-50/60 px-6 py-3">{footer}</footer>}
      </aside>
    </div>
  );
}

/** Confirmation with an optional or required note (reason). */
export function Confirm({ open, title, text, confirmLabel, tone = "primary", note, onConfirm, onClose, loading }: { open: boolean; title: string; text: ReactNode; confirmLabel: string; tone?: BtnTone; note?: "optional" | "required"; onConfirm: (note: string) => void; onClose: () => void; loading?: boolean }) {
  const [value, setValue] = useState("");
  if (!open) return null;
  const blocked = note === "required" && value.trim().length < 3;
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center p-4">
      <div className="absolute inset-0 bg-stone-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl animate-in zoom-in-95 duration-150">
        <h3 className="text-base font-semibold text-stone-900">{title}</h3>
        <div className="mt-1.5 text-sm text-stone-600">{text}</div>
        {note && (
          <textarea value={value} onChange={(e) => setValue(e.target.value)} rows={3} maxLength={500} placeholder={note === "required" ? "Reason (the person will see this)" : "Note for the person (optional)"} className="mt-4 w-full resize-none rounded-lg border border-stone-200 p-3 text-sm outline-none focus:border-stone-400 focus:ring-4 focus:ring-stone-900/5" />
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button tone="ghost" onClick={onClose}>Cancel</Button>
          <Button tone={tone} loading={loading} disabled={blocked} onClick={() => onConfirm(value.trim())}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-2.5">
      <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-stone-400">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-stone-800">{children || <span className="text-stone-400">—</span>}</dd>
    </div>
  );
}

export function Avatar({ name, size = 32 }: { name?: string | null; size?: number }) {
  const initials = (name || "?").split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase();
  const hue = [...(name || "?")].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  return <span className="inline-grid shrink-0 place-items-center rounded-full font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, hsl(${hue} 45% 42%), hsl(${(hue + 40) % 360} 50% 32%))` }}>{initials}</span>;
}
