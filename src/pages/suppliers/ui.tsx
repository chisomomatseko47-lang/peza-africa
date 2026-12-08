import { type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ButtonHTMLAttributes } from "react";
import { Link, NavLink } from "react-router";
import { BadgeCheck, ShieldCheck, ShieldAlert, Factory, Loader2, AlertTriangle, type LucideIcon } from "lucide-react";
import { cx } from "./format";
import { VERIFICATION_TIERS, type VerificationTier, ORDER_STATUS_LABEL, type TradeOrderStatus } from "../../../shared/trade";


const NAV = [
  { to: "/suppliers", label: "Discover", end: true },
  { to: "/suppliers/directory", label: "Suppliers" },
  { to: "/suppliers/rfqs", label: "Requests" },
  { to: "/suppliers/deals", label: "Deal room" },
  { to: "/suppliers/orders", label: "Trade orders" },
  { to: "/suppliers/landed-cost", label: "Landed cost" },
  { to: "/suppliers/sell", label: "Sell on PEZA" },
];

/** Section navigation for every Suppliers Hub page. Sticky, scrolls sideways on phones. */
export function HubNav() {
  return (
    <nav aria-label="Suppliers Hub sections" className="sticky top-16 z-30 -mx-3 mb-4 border-b border-peza-cream-dark/70 bg-peza-cream/95 px-3 backdrop-blur sm:mx-0 sm:rounded-b-2xl sm:px-2">
      <ul className="no-scrollbar flex gap-1 overflow-x-auto py-2">
        {NAV.map((n) => (
          <li key={n.to} className="shrink-0">
            <NavLink to={n.to} end={n.end} className={({ isActive }) => cx("block rounded-full px-3.5 py-2 text-[13px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange", isActive ? "bg-peza-brown text-white" : "text-peza-brown/70 hover:bg-white hover:text-peza-brown")}>
              {n.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("mx-auto max-w-6xl px-3 pb-24 sm:px-4", className)}><HubNav />{children}</div>;
}

export function Title({ children, sub, action }: { children: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-extrabold text-peza-brown sm:text-2xl">{children}</h1>
        {sub && <p className="mt-0.5 text-sm text-gray-500">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function TierBadge({ tier, size = "sm" }: { tier: string; size?: "sm" | "md" }) {
  const t = VERIFICATION_TIERS[tier as VerificationTier] ?? VERIFICATION_TIERS.unverified;
  const s = size === "md" ? "text-xs px-2.5 py-1" : "text-[11px] px-2 py-0.5";
  const tone = t.rank >= 3 ? "bg-emerald-50 text-emerald-800 ring-emerald-600/25" : t.rank === 2 ? "bg-sky-50 text-sky-800 ring-sky-600/25" : t.rank === 1 ? "bg-amber-50 text-amber-800 ring-amber-600/25" : "bg-stone-100 text-stone-600 ring-stone-500/15";
  const Icon = t.rank >= 2 ? BadgeCheck : t.rank === 1 ? ShieldCheck : ShieldAlert;
  return <span title={t.evidence || "PEZA has not checked this business yet"} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold ring-1 ring-inset", tone, s)}><Icon className="h-3.5 w-3.5" aria-hidden />{t.label}</span>;
}

const ORDER_TONE: Record<TradeOrderStatus, string> = {
  pending_deposit: "bg-amber-50 text-amber-800", in_production: "bg-sky-50 text-sky-800", shipped: "bg-violet-50 text-violet-800",
  delivered: "bg-indigo-50 text-indigo-800", disputed: "bg-rose-50 text-rose-800", completed: "bg-emerald-50 text-emerald-800", cancelled: "bg-stone-100 text-stone-600",
};
export function OrderStatusPill({ status }: { status: string }) {
  return <span className={cx("inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold", ORDER_TONE[status as TradeOrderStatus] ?? "bg-stone-100 text-stone-600")}>{ORDER_STATUS_LABEL[status as TradeOrderStatus] ?? status}</span>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 shadow-[0_1px_2px_rgba(62,39,35,0.05)] sm:p-5", className)}>{children}</section>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-peza-brown/60"><Loader2 className="h-4 w-4 animate-spin" /> {label}</div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl bg-rose-50 p-5 text-center text-sm text-rose-800 ring-1 ring-rose-200">
      <AlertTriangle className="mx-auto mb-2 h-5 w-5" />
      <p className="font-semibold">{message}</p>
      {onRetry && <button onClick={onRetry} className="mt-3 rounded-lg bg-white px-3 py-1.5 font-semibold ring-1 ring-rose-200">Try again</button>}
    </div>
  );
}

export function Empty({ icon: Icon = Factory, title, text, action }: { icon?: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-peza-cream-dark bg-white/60 px-6 py-12 text-center">
      <Icon className="mx-auto h-10 w-10 text-peza-brown/25" />
      <h3 className="mt-3 text-base font-bold text-peza-brown">{title}</h3>
      {text && <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">{text}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block text-xs font-bold text-gray-600", className)}>
      {label}
      <div className="mt-1">{children}</div>
      {hint && !error && <span className="mt-1 block text-[11px] font-normal text-gray-400">{hint}</span>}
      {error && <span className="mt-1 block text-[11px] font-semibold text-rose-600">{error}</span>}
    </label>
  );
}

const inputCls = "w-full rounded-xl border border-peza-cream-dark bg-white px-3.5 py-2.5 text-sm font-semibold text-peza-brown placeholder:font-normal placeholder:text-gray-400 focus:border-peza-orange focus:outline-none focus:ring-2 focus:ring-peza-orange/20 disabled:bg-stone-50";
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, className)} />;
export const TextArea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(inputCls, "min-h-[90px]", className)} />;

export function Button({ children, tone = "primary", size = "md", className, loading, ...p }: { tone?: "primary" | "dark" | "ghost" | "danger" | "success"; size?: "sm" | "md"; loading?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const tones = { primary: "bg-peza-orange text-white hover:brightness-105", dark: "bg-peza-brown text-white hover:brightness-110", ghost: "bg-white text-peza-brown ring-1 ring-peza-cream-dark hover:bg-peza-cream", danger: "bg-rose-600 text-white", success: "bg-emerald-600 text-white" };
  const sizes = { sm: "px-3 py-1.5 text-xs", md: "px-4 py-2.5 text-sm" };
  return (
    <button {...p} disabled={p.disabled || loading} className={cx("inline-flex items-center justify-center gap-1.5 rounded-xl font-bold transition disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange focus-visible:ring-offset-1", tones[tone], sizes[size], className)}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}{children}
    </button>
  );
}

export const LinkButton = ({ to, children, tone = "primary", className }: { to: string; children: ReactNode; tone?: "primary" | "ghost" | "dark"; className?: string }) => (
  <Link to={to} className={cx("inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange", tone === "primary" ? "bg-peza-orange text-white" : tone === "dark" ? "bg-peza-brown text-white" : "bg-white text-peza-brown ring-1 ring-peza-cream-dark", className)}>{children}</Link>
);
