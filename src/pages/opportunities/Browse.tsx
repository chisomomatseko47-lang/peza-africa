import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams, Navigate, Link } from "react-router";
import { SlidersHorizontal, Search, X, SearchX } from "lucide-react";
import { trpc } from "@/providers/trpc";
import {
  DEPARTMENTS, DEPARTMENT_KEYS, CATEGORIES, PROVINCES, PROVINCE_KEYS, EDUCATION, EDUCATION_KEYS, EXPERIENCE, EXPERIENCE_KEYS, EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_KEYS,
  WORK_MODES, COMPENSATION, FUNDING_TYPES, COST_TYPES, type Department,
} from "../../../shared/opportunities";
import { Page, OppCard, CardGrid, SkeletonCards, EmptyState, LoadError, Select, Toggle, cx, inputCls } from "@/components/opportunities/ui";
import { useSaveToggle } from "./useSave";

const PAGE = 18;
type Filters = Record<string, string>;
const FILTER_KEYS = ["q", "category", "province", "town", "education", "experience", "employmentType", "workMode", "salaryMin", "noExperience", "verifiedOnly", "compensation", "fundingType", "costType", "sort"] as const;

export default function Browse() {
  const { department } = useParams();
  const [params, setParams] = useSearchParams();
  const [sheet, setSheet] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const dept = department as Department;
  const f: Filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ""])), [params]);
  const [qDraft, setQDraft] = useState(f.q);
  useEffect(() => { setQDraft(f.q); setLimit(PAGE); }, [f.q, department]);
  useEffect(() => { setLimit(PAGE); }, [params]);

  const set = (patch: Filters) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    if ("province" in patch) next.delete("town");
    setParams(next, { replace: true });
  };
  const input = {
    department: dept, q: f.q || undefined, category: f.category || undefined, province: (f.province || undefined) as never, town: f.town || undefined,
    education: (f.education || undefined) as never, experience: (f.experience || undefined) as never, employmentType: (f.employmentType || undefined) as never, workMode: (f.workMode || undefined) as never,
    salaryMin: f.salaryMin ? Number(f.salaryMin) : undefined, noExperience: f.noExperience === "1" || undefined, verifiedOnly: f.verifiedOnly === "1" || undefined,
    compensation: (f.compensation || undefined) as never, fundingType: (f.fundingType || undefined) as never, costType: (f.costType || undefined) as never,
    sort: (f.sort || "relevant") as "relevant" | "newest" | "closing", limit, offset: 0,
  };
  const { data, isLoading, isFetching, isError, refetch } = trpc.opps.search.useQuery(input, { enabled: DEPARTMENT_KEYS.includes(dept), placeholderData: (prev) => prev, staleTime: 30_000 });
  const { savedIds, toggle } = useSaveToggle();
  if (!DEPARTMENT_KEYS.includes(dept)) return <Navigate to="/opportunities" replace />;

  const active = FILTER_KEYS.filter((k) => k !== "q" && k !== "sort" && f[k]);
  const chipLabel = (k: string) => {
    const v = f[k];
    switch (k) {
      case "category": return CATEGORIES[dept][v] ?? v;
      case "education": return `Have: ${EDUCATION[v as keyof typeof EDUCATION]?.label}`;
      case "experience": return EXPERIENCE[v as keyof typeof EXPERIENCE];
      case "employmentType": return EMPLOYMENT_TYPES[v as keyof typeof EMPLOYMENT_TYPES];
      case "workMode": return WORK_MODES[v as keyof typeof WORK_MODES];
      case "salaryMin": return `K${Number(v).toLocaleString()}+`;
      case "noExperience": return "No experience needed";
      case "verifiedOnly": return "Verified only";
      case "compensation": return COMPENSATION[v as keyof typeof COMPENSATION];
      case "fundingType": return FUNDING_TYPES[v as keyof typeof FUNDING_TYPES]?.label;
      case "costType": return COST_TYPES[v as keyof typeof COST_TYPES];
      default: return v;
    }
  };

  const filters = (
    <div className="space-y-4">
      <FilterRow label="Category"><Select value={f.category} onChange={(v) => set({ category: v })} placeholder="All categories" options={Object.entries(CATEGORIES[dept])} /></FilterRow>
      <FilterRow label="Province"><Select value={f.province} onChange={(v) => set({ province: v })} placeholder="All of Zambia" options={PROVINCE_KEYS.map((p) => [p, p])} /></FilterRow>
      {f.province && <FilterRow label="District or town"><Select value={f.town} onChange={(v) => set({ town: v })} placeholder={`All of ${f.province}`} options={PROVINCES[f.province].map((t) => [t, t])} /></FilterRow>}
      <FilterRow label="My education" hint="Shows listings asking for this level or lower, and those that don't say."><Select value={f.education} onChange={(v) => set({ education: v })} placeholder="Any" options={EDUCATION_KEYS.map((e) => [e, EDUCATION[e].label])} /></FilterRow>
      {(dept === "jobs" || dept === "gigs" || dept === "internships") && (<>
        <FilterRow label="Experience"><Select value={f.experience} onChange={(v) => set({ experience: v })} placeholder="Any" options={EXPERIENCE_KEYS.map((e) => [e, EXPERIENCE[e]])} /></FilterRow>
        <FilterRow label="Type of work"><Select value={f.employmentType} onChange={(v) => set({ employmentType: v })} placeholder="Any" options={EMPLOYMENT_TYPE_KEYS.map((e) => [e, EMPLOYMENT_TYPES[e]])} /></FilterRow>
        <FilterRow label="Where you work"><Select value={f.workMode} onChange={(v) => set({ workMode: v })} placeholder="Any" options={Object.entries(WORK_MODES)} /></FilterRow>
        <FilterRow label="Minimum pay (Kwacha)"><Select value={f.salaryMin} onChange={(v) => set({ salaryMin: v })} placeholder="Any pay" options={[["1500", "K1,500+"], ["3000", "K3,000+"], ["5000", "K5,000+"], ["8000", "K8,000+"], ["12000", "K12,000+"], ["20000", "K20,000+"]]} /></FilterRow>
      </>)}
      {dept === "internships" && <FilterRow label="Pay"><Select value={f.compensation} onChange={(v) => set({ compensation: v })} placeholder="Paid, unpaid or not stated" options={Object.entries(COMPENSATION)} /></FilterRow>}
      {dept === "business" && <FilterRow label="Kind of support"><Select value={f.fundingType} onChange={(v) => set({ fundingType: v })} placeholder="Grants, loans, tenders…" options={Object.entries(FUNDING_TYPES).map(([k, v]) => [k, v.label])} /></FilterRow>}
      {dept === "learning" && <FilterRow label="Cost"><Select value={f.costType} onChange={(v) => set({ costType: v })} placeholder="Any cost" options={Object.entries(COST_TYPES)} /></FilterRow>}
      <div className="space-y-1 rounded-xl bg-peza-cream/50 p-1">
        {dept !== "learning" && dept !== "business" && <Toggle checked={f.noExperience === "1"} onChange={(v) => set({ noExperience: v ? "1" : "" })} label="No experience needed" />}
        <Toggle checked={f.verifiedOnly === "1"} onChange={(v) => set({ verifiedOnly: v ? "1" : "" })} label="Verified only" hint="Verified employers or sources checked by PEZA" />
      </div>
      <p className="text-[12px] text-stone-500">Only listings still open for applications are shown.</p>
    </div>
  );

  return (
    <Page>
      <header className="mb-4">
        <h1 className="flex items-center gap-2 text-[26px] font-extrabold tracking-tight text-peza-brown"><span aria-hidden>{DEPARTMENTS[dept].emoji}</span>{DEPARTMENTS[dept].label}</h1>
        <p className="text-sm text-stone-500">{DEPARTMENTS[dept].blurb}</p>
      </header>

      <div className="flex gap-2">
        <form role="search" onSubmit={(e) => { e.preventDefault(); set({ q: qDraft.trim() }); }} className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" aria-hidden />
          <label className="sr-only" htmlFor="opp-q">Search {DEPARTMENTS[dept].plural}</label>
          <input id="opp-q" value={qDraft} onChange={(e) => setQDraft(e.target.value)} placeholder={`Search ${DEPARTMENTS[dept].plural}`} className={cx(inputCls, "pl-11 pr-10")} />
          {qDraft && <button type="button" aria-label="Clear search" onClick={() => { setQDraft(""); set({ q: "" }); }} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-stone-400 hover:bg-stone-100"><X className="h-4 w-4" /></button>}
        </form>
        <button onClick={() => setSheet(true)} className="relative inline-flex h-12 items-center gap-2 rounded-xl border-2 border-peza-cream-dark bg-white px-4 text-[15px] font-bold text-peza-brown lg:hidden" aria-haspopup="dialog">
          <SlidersHorizontal className="h-5 w-5" aria-hidden /><span className="hidden min-[400px]:inline">Filters</span>
          {active.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-peza-orange px-1 text-[11px] text-white">{active.length}</span>}
        </button>
      </div>

      {active.length > 0 && (
        <div className="no-scrollbar -mx-3 mt-3 flex gap-1.5 overflow-x-auto scroll-px-3 px-3 after:block after:w-3 after:shrink-0 after:content-['']">
          {active.map((k) => <button key={k} onClick={() => set({ [k]: "" })} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-peza-brown px-3 py-1.5 text-[12px] font-semibold text-white" aria-label={`Remove filter ${chipLabel(k)}`}>{chipLabel(k)}<X className="h-3.5 w-3.5" aria-hidden /></button>)}
          <button onClick={() => setParams(f.q ? { q: f.q } : {}, { replace: true })} className="shrink-0 px-2 text-[12px] font-bold text-peza-orange">Clear all</button>
        </div>
      )}

      <div className="mt-4 grid gap-5 lg:grid-cols-[280px_1fr]">
        <aside className="hidden self-start rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 lg:sticky lg:top-32 lg:block" aria-label="Filters">{filters}</aside>
        <section aria-live="polite" aria-busy={isFetching}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-sm text-stone-600">{data ? <><b className="text-peza-brown">{data.total}</b> open {data.total === 1 ? "listing" : "listings"}</> : isError ? "" : "Searching…"}</p>
            <label className="flex items-center gap-1.5 text-[13px] text-stone-600">Sort
              <select value={f.sort || "relevant"} onChange={(e) => set({ sort: e.target.value === "relevant" ? "" : e.target.value })} className="h-9 rounded-lg border border-peza-cream-dark bg-white px-2 font-semibold text-peza-brown">
                <option value="relevant">Best match</option><option value="newest">Newest</option><option value="closing">Closing soon</option>
              </select>
            </label>
          </div>
          {isError && !data ? <LoadError onRetry={() => void refetch()} /> : isLoading ? <SkeletonCards n={6} /> : data && data.items.length > 0 ? (<>
            <CardGrid>{data.items.map((o) => <OppCard key={o.id} o={o} saved={savedIds.has(o.id)} onSave={() => toggle(o.id)} />)}</CardGrid>
            {data.total > data.items.length && (
              <div className="mt-6 text-center"><button disabled={isFetching} onClick={() => setLimit((l) => Math.min(l + PAGE, 50))} className="rounded-xl border-2 border-peza-cream-dark bg-white px-6 py-3 text-sm font-bold text-peza-brown disabled:opacity-50">{isFetching ? "Loading…" : "Show more"}</button>
                {limit >= 50 && <p className="mt-2 text-[12px] text-stone-500">Showing the first 50. Add a filter to narrow things down.</p>}</div>
            )}
          </>) : (
            <EmptyState icon={SearchX} title={active.length || f.q ? "Nothing matches these filters yet" : `No open ${DEPARTMENTS[dept].plural} right now`}
              text={active.length || f.q ? "Try removing a filter or searching all of Zambia. New listings arrive often." : "Every listing is checked by the PEZA team before it goes live. Turn on alerts and we'll tell you when one appears."}
              action={<>{(active.length > 0 || f.q) && <button onClick={() => setParams({}, { replace: true })} className="rounded-xl border-2 border-peza-cream-dark bg-white px-5 py-3 text-sm font-bold text-peza-brown">Clear filters</button>}<Link to="/opportunities/profile" className="rounded-xl bg-peza-orange px-5 py-3 text-sm font-bold text-white">Turn on alerts</Link></>} />
          )}
        </section>
      </div>

      {sheet && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSheet(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[88vh] flex-col rounded-t-3xl bg-white shadow-2xl animate-in slide-in-from-bottom duration-200">
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3">
              <h2 className="text-base font-extrabold text-peza-brown">Filters</h2>
              <button onClick={() => setSheet(false)} aria-label="Close filters" className="grid h-10 w-10 place-items-center rounded-full hover:bg-stone-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{filters}</div>
            <div className="flex gap-2 border-t border-stone-100 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button onClick={() => setParams(f.q ? { q: f.q } : {}, { replace: true })} className="h-12 flex-1 rounded-xl border-2 border-peza-cream-dark font-bold text-peza-brown">Clear</button>
              <button onClick={() => setSheet(false)} className="h-12 flex-[2] rounded-xl bg-peza-orange font-bold text-white">Show {data?.total ?? ""} results</button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}

function FilterRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div><p className="mb-1.5 text-[13px] font-bold text-peza-brown">{label}</p>{children}{hint && <p className="mt-1 text-[11px] text-stone-500">{hint}</p>}</div>;
}
