import { type ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { BadgeCheck, ShieldCheck, ShieldAlert, MapPin, Clock, Wifi, Globe2, Bookmark, BookmarkCheck, Megaphone, Loader2, type LucideIcon } from "lucide-react";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { DEPARTMENTS, EMPLOYMENT_TYPES, FUNDING_TYPES, COST_TYPES, COMPENSATION, categoryLabel, formatPay, deadlineLabel, type Department } from "../../../shared/opportunities";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export type Card = {
  id: number; slug: string; department: string; title: string; category: string; organisationName: string; summary?: string | null; province: string | null; town: string | null; workMode: string;
  nationwide: boolean; international?: boolean; employmentType: string | null; salaryMin: number | null; salaryMax: number | null; salaryPeriod: string | null; salaryCurrency?: string; compensation: string;
  fundingType: string | null; costType: string | null; deadline: string | null; verification: string; promoted?: boolean; noExperienceOk?: boolean; employerSlug?: string | null;
};

const NAV = [
  { to: "/opportunities", label: "opps.nav.discover" as TranslationKey, end: true },
  { to: "/opportunities/jobs", label: "opps.nav.jobs" as TranslationKey },
  { to: "/opportunities/gigs", label: "opps.nav.gigs" as TranslationKey },
  { to: "/opportunities/internships", label: "opps.nav.internships" as TranslationKey },
  { to: "/opportunities/learning", label: "opps.nav.learning" as TranslationKey },
  { to: "/opportunities/business", label: "opps.nav.business" as TranslationKey },
  { to: "/opportunities/applications", label: "opps.nav.applications" as TranslationKey },
  { to: "/opportunities/profile", label: "opps.nav.profile" as TranslationKey },
];

/** Section navigation for every Opportunities page. Sticky, scrolls sideways on phones. */
export function OppNav() {
  const { t } = useLanguage();
  return (
    <nav aria-label="Opportunities sections" className="sticky top-16 z-30 -mx-3 mb-4 border-b border-peza-cream-dark/70 bg-peza-cream/95 px-3 backdrop-blur sm:mx-0 sm:rounded-b-2xl sm:px-2">
      <ul className="no-scrollbar flex gap-1 overflow-x-auto scroll-px-3 py-2 after:block after:w-4 after:shrink-0 after:content-['']">
        {NAV.map((n) => (
          <li key={n.to} className="shrink-0">
            <NavLink to={n.to} end={n.end} className={({ isActive }) => cx("block whitespace-nowrap rounded-full px-3.5 py-2.5 text-[13px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange", isActive ? "bg-peza-brown text-white" : "text-peza-brown/70 hover:bg-white hover:text-peza-brown")}>
              {t(n.label)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("mx-auto max-w-6xl px-3 pb-16 sm:px-4", className)}><OppNav />{children}</div>;
}

export function VerificationBadge({ v, size = "sm" }: { v: string; size?: "sm" | "md" }) {
  const s = size === "md" ? "text-xs px-2.5 py-1" : "text-[11px] px-2 py-0.5";
  if (v === "employer_verified") return <span className={cx("inline-flex items-center gap-1 rounded-full bg-emerald-50 font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20", s)}><BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Verified employer</span>;
  if (v === "source_checked") return <span className={cx("inline-flex items-center gap-1 rounded-full bg-sky-50 font-semibold text-sky-800 ring-1 ring-inset ring-sky-600/20", s)}><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Source checked</span>;
  return <span className={cx("inline-flex items-center gap-1 rounded-full bg-stone-100 font-medium text-stone-600 ring-1 ring-inset ring-stone-500/15", s)}><ShieldAlert className="h-3.5 w-3.5" aria-hidden /> Not yet verified</span>;
}

export function placeText(o: Pick<Card, "workMode" | "town" | "province" | "nationwide" | "international">) {
  if (o.workMode === "remote") return o.international ? "Remote · international" : "Remote";
  if (o.nationwide) return "Anywhere in Zambia";
  return [o.town, o.province && o.province !== o.town ? o.province : null].filter(Boolean).join(", ") || "Zambia";
}

/** The one line people scan first: pay, or what kind of money/cost it is. */
export function moneyText(o: Card): { text: string; tone: "green" | "stone" | "amber" } {
  if (o.department === "business" && o.fundingType) return { text: FUNDING_TYPES[o.fundingType as keyof typeof FUNDING_TYPES]?.label ?? o.fundingType, tone: o.fundingType === "loan" ? "amber" : "green" };
  if (o.department === "learning" && o.costType) return { text: COST_TYPES[o.costType as keyof typeof COST_TYPES] ?? o.costType, tone: o.costType === "free" || o.costType === "scholarship" ? "green" : "stone" };
  const pay = formatPay(o);
  if (pay) return { text: pay, tone: "green" };
  if (o.compensation === "unpaid") return { text: "Unpaid", tone: "amber" };
  if (o.compensation === "stipend") return { text: "Stipend / allowance", tone: "green" };
  return { text: "Pay not stated", tone: "stone" };
}

export function OppCard({ o, reasons, gaps, onSave, saved }: { o: Card; reasons?: string[]; gaps?: string[]; onSave?: () => void; saved?: boolean }) {
  const dl = deadlineLabel(o.deadline);
  const money = moneyText(o);
  return (
    <article className="group relative flex flex-col rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(62,39,35,0.06)] ring-1 ring-peza-cream-dark/80 transition hover:shadow-peza hover:ring-peza-brown/20 focus-within:ring-2 focus-within:ring-peza-orange">
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-peza-cream text-lg">{DEPARTMENTS[o.department as Department]?.emoji ?? "💼"}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold leading-snug text-peza-brown">
            <Link to={`/opportunities/o/${o.slug}`} className="after:absolute after:inset-0 focus:outline-none">{o.title}</Link>
          </h3>
          <p className="mt-0.5 truncate text-[13px] text-stone-600">{o.organisationName}</p>
        </div>
        {onSave && (
          <button onClick={onSave} aria-label={saved ? "Remove from saved" : "Save for later"} aria-pressed={saved} className="relative z-10 -mr-1 -mt-1 grid h-10 w-10 place-items-center rounded-full text-peza-brown/60 hover:bg-peza-cream hover:text-peza-orange">
            {saved ? <BookmarkCheck className="h-5 w-5 text-peza-orange" /> : <Bookmark className="h-5 w-5" />}
          </button>
        )}
      </div>
      <p className={cx("mt-3 text-[15px] font-extrabold", money.tone === "green" ? "text-peza-green" : money.tone === "amber" ? "text-amber-700" : "text-stone-500")}>{money.text}</p>
      <ul className="mt-2 flex flex-wrap gap-1.5 text-[12px] text-stone-600">
        <li className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-stone-50 px-2 py-0.5 ring-1 ring-stone-200/70">{o.workMode === "remote" ? <Wifi className="h-3 w-3" aria-hidden /> : o.nationwide ? <Globe2 className="h-3 w-3" aria-hidden /> : <MapPin className="h-3 w-3 shrink-0" aria-hidden />}<span className="truncate">{placeText(o)}</span></li>
        {o.employmentType && <li className="rounded-full bg-stone-50 px-2 py-0.5 ring-1 ring-stone-200/70">{EMPLOYMENT_TYPES[o.employmentType as keyof typeof EMPLOYMENT_TYPES] ?? o.employmentType}</li>}
        {o.noExperienceOk && <li className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-600/15">No experience needed</li>}
        <li className="rounded-full bg-stone-50 px-2 py-0.5 ring-1 ring-stone-200/70">{categoryLabel(o.department, o.category)}</li>
      </ul>
      {reasons && reasons.length > 0 && <p className="mt-2 text-[12px] font-medium text-emerald-700">✓ {reasons.join(" · ")}</p>}
      {gaps && gaps.length > 0 && <p className="mt-1 text-[12px] text-stone-500">Note: {gaps[0]}</p>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <VerificationBadge v={o.verification} />
        <span className="flex items-center gap-2">
          {o.promoted && <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700"><Megaphone className="h-3 w-3" aria-hidden /> Promoted</span>}
          {dl && <span className={cx("inline-flex items-center gap-1 text-[12px] font-semibold", dl.closed ? "text-stone-400" : dl.urgent ? "text-rose-600" : "text-stone-500")}><Clock className="h-3.5 w-3.5" aria-hidden />{dl.text}</span>}
        </span>
      </div>
    </article>
  );
}

export function CardGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

export function SkeletonCards({ n = 6 }: { n?: number }) {
  return (
    <CardGrid>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="h-[178px] animate-pulse rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80" aria-hidden>
          <div className="flex gap-3"><div className="h-11 w-11 rounded-xl bg-stone-100" /><div className="flex-1 space-y-2"><div className="h-4 w-3/4 rounded bg-stone-100" /><div className="h-3 w-1/2 rounded bg-stone-100" /></div></div>
          <div className="mt-4 h-4 w-1/3 rounded bg-stone-100" /><div className="mt-3 flex gap-2"><div className="h-5 w-20 rounded-full bg-stone-100" /><div className="h-5 w-16 rounded-full bg-stone-100" /></div>
        </div>
      ))}
    </CardGrid>
  );
}

export function SectionHeader({ title, to, linkLabel = "See all", hint }: { title: string; to?: string; linkLabel?: string; hint?: string }) {
  return (
    <div className="mb-3 mt-8 flex items-end justify-between gap-3">
      <div><h2 className="text-lg font-extrabold tracking-tight text-peza-brown">{title}</h2>{hint && <p className="text-[13px] text-stone-500">{hint}</p>}</div>
      {to && <Link to={to} className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-bold text-peza-orange hover:bg-white">{linkLabel} →</Link>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-white px-6 py-12 text-center ring-1 ring-peza-cream-dark/80">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-peza-cream text-peza-brown/70"><Icon className="h-6 w-6" aria-hidden /></span>
      <h3 className="mt-3 text-base font-extrabold text-peza-brown">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-stone-500">{text}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function LoadError({ onRetry, text }: { onRetry: () => void; text?: string }) {
  const { t } = useLanguage();
  return (
    <div role="alert" className="rounded-3xl bg-white p-6 text-center ring-1 ring-peza-cream-dark/80">
      <p className="font-bold text-peza-brown">{t("opps.error.title")}</p>
      <p className="mx-auto mt-1 max-w-sm text-[14px] text-stone-600">{text ?? t("opps.error.body")}</p>
      <button onClick={onRetry} className="mt-3 min-h-11 rounded-xl bg-peza-brown px-5 text-[14px] font-bold text-white">{t("opps.error.retry")}</button>
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="grid place-items-center py-20" role="status"><Loader2 className="h-6 w-6 animate-spin text-peza-orange" aria-hidden /><span className="sr-only">{label}</span></div>;
}

export function ScamNotice({ compact }: { compact?: boolean }) {
  const { t } = useLanguage();
  return (
    <aside className={cx("rounded-2xl bg-amber-50 text-amber-950 ring-1 ring-amber-600/20", compact ? "p-3 text-[13px]" : "p-4 text-sm")}>
      <p className="flex items-center gap-2 font-bold"><ShieldAlert className="h-4 w-4 shrink-0" aria-hidden /> {t("opps.scam.title")}</p>
      <p className="mt-1 text-amber-900/90">{t("opps.scam.body")}</p>
      {!compact && <Link to="/opportunities/safety" className="mt-2 inline-block font-bold underline underline-offset-2">{t("opps.scam.link")}</Link>}
    </aside>
  );
}

// ── Form bits (large touch targets, labels always visible) ─────────────────

export const inputCls = "h-12 w-full rounded-xl border-2 border-peza-cream-dark bg-white px-3.5 text-[15px] text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-peza-orange";
export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] font-bold text-peza-brown">{label}</label>
      {children}
      {hint && !error && <p className="text-[12px] text-stone-500">{hint}</p>}
      {error && <p className="text-[12px] font-semibold text-rose-600" role="alert">{error}</p>}
    </div>
  );
}
export function Select({ id, value, onChange, options, placeholder }: { id?: string; value: string; onChange: (v: string) => void; options: [string, string][]; placeholder?: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cx(inputCls, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%235D4037%22 stroke-width=%222.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:14px] bg-[right_14px_center] bg-no-repeat pr-10")}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-peza-cream/60">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-peza-orange" />
      <span><span className="block text-[14px] font-semibold text-stone-800">{label}</span>{hint && <span className="block text-[12px] text-stone-500">{hint}</span>}</span>
    </label>
  );
}
export function PrimaryButton({ children, onClick, disabled, loading, type = "button", className }: { children: ReactNode; onClick?: () => void; disabled?: boolean; loading?: boolean; type?: "button" | "submit"; className?: string }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading} className={cx("inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-peza-orange px-5 text-[15px] font-bold text-white shadow-peza-orange transition hover:bg-peza-orange-dark disabled:cursor-not-allowed disabled:opacity-50", className)}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{children}
    </button>
  );
}
export function SecondaryButton({ children, onClick, disabled, className, type = "button" }: { children: ReactNode; onClick?: () => void; disabled?: boolean; className?: string; type?: "button" | "submit" }) {
  return <button type={type} onClick={onClick} disabled={disabled} className={cx("inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-peza-cream-dark bg-white px-5 text-[15px] font-bold text-peza-brown transition hover:border-peza-brown/30 disabled:opacity-50", className)}>{children}</button>;
}

export const compensationText = (c: string) => COMPENSATION[c as keyof typeof COMPENSATION] ?? c;
