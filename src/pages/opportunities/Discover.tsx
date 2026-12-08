import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Search, Sparkles, FileText, MessageSquareText, GraduationCap, BadgeCheck, Building2, ArrowRight, Mic } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/lib/i18n";
import { DEPARTMENTS, DEPARTMENT_KEYS, PROVINCE_KEYS } from "../../../shared/opportunities";
import { Page, OppCard, CardGrid, SkeletonCards, LoadError, SectionHeader, ScamNotice, EmptyState, cx } from "@/components/opportunities/ui";
import { useSaveToggle } from "./useSave";

const QUICK = [
  { label: "No experience needed", to: "/opportunities/jobs?noExperience=1" },
  { label: "Grade 12 jobs", to: "/opportunities/jobs?education=grade_12" },
  { label: "Remote work", to: "/opportunities/jobs?workMode=remote" },
  { label: "Paid internships", to: "/opportunities/internships?compensation=paid" },
  { label: "Free courses", to: "/opportunities/learning?costType=free" },
  { label: "Business grants", to: "/opportunities/business?fundingType=grant" },
];

export default function Discover() {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const { t } = useLanguage();
  const [q, setQ] = useState("");
  const [province, setProvince] = useState("");
  const { data, isLoading, isError, refetch } = trpc.opps.home.useQuery(undefined, { staleTime: 60_000 });
  const { savedIds, toggle } = useSaveToggle();

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (province) p.set("province", province);
    navigate(`/opportunities/jobs${p.size ? `?${p}` : ""}`);
  };
  const total = data ? Object.values(data.counts).reduce((s, n) => s + n, 0) : 0;
  const firstName = user?.name?.split(" ")[0];

  return (
    <Page>
      {/* Hero: welcome + the one action that matters most */}
      <section className="relative overflow-hidden rounded-3xl bg-peza-brown px-5 pb-6 pt-7 text-white sm:px-8 sm:pb-8 sm:pt-10">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-peza-gold/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full bg-peza-orange/25 blur-3xl" />
        <p className="relative text-[12px] font-bold uppercase tracking-[0.2em] text-peza-gold">{t("opps.hero.eyebrow")}</p>
        <h1 className="relative mt-2 max-w-2xl text-[28px] font-extrabold leading-[1.1] tracking-tight sm:text-[40px]">
          {firstName ? `${firstName}, find your next step.` : t("opps.hero.title")}
        </h1>
        <p className="relative mt-2 max-w-xl text-[15px] text-white/75">{t("opps.hero.subtitle")}</p>

        <form onSubmit={go} role="search" className="relative mt-5 flex flex-col gap-2 rounded-2xl bg-white p-2 shadow-peza-lg sm:flex-row">
          <label className="flex flex-1 items-center gap-2 px-2">
            <Search className="h-5 w-5 shrink-0 text-stone-400" aria-hidden />
            <span className="sr-only">What are you looking for?</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Job title, skill or company" className="h-12 w-full bg-transparent text-[16px] text-stone-900 outline-none placeholder:text-stone-400" />
          </label>
          <label className="sm:w-48"><span className="sr-only">Province</span>
            <select value={province} onChange={(e) => setProvince(e.target.value)} className="h-12 w-full rounded-xl bg-peza-cream px-3 text-[15px] font-semibold text-peza-brown outline-none">
              <option value="">All of Zambia</option>
              {PROVINCE_KEYS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <button type="submit" className="h-12 rounded-xl bg-peza-orange px-6 text-[15px] font-bold text-white hover:bg-peza-orange-dark">Search</button>
        </form>

        <div className="no-scrollbar relative -mx-5 mt-4 flex snap-x gap-2 overflow-x-auto scroll-px-5 px-5 after:block after:w-3 after:shrink-0 after:content-[''] sm:mx-0 sm:flex-wrap sm:px-0 sm:after:hidden">
          {QUICK.map((c) => <Link key={c.label} to={c.to} className="inline-flex min-h-[40px] shrink-0 snap-start items-center whitespace-nowrap rounded-full bg-white/10 px-3.5 text-[13px] font-semibold text-white ring-1 ring-white/15 hover:bg-white/20">{c.label}</Link>)}
        </div>
      </section>

      {/* Departments */}
      <section aria-label="Browse by type" className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {DEPARTMENT_KEYS.map((d) => (
          <Link key={d} to={`/opportunities/${d}`} className="group rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 transition hover:-translate-y-0.5 hover:shadow-peza focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange">
            <span aria-hidden className="text-2xl">{DEPARTMENTS[d].emoji}</span>
            <p className="mt-2 text-[15px] font-extrabold leading-tight text-peza-brown">{DEPARTMENTS[d].label}</p>
            <p className="mt-0.5 text-[12px] text-stone-500">{DEPARTMENTS[d].blurb}</p>
            <p className="mt-2 text-[12px] font-bold text-peza-orange">{data ? `${data.counts[d] ?? 0} open` : isError ? "Browse" : "…"}</p>
          </Link>
        ))}
      </section>

      {/* Assistant + career tools */}
      <section className="mt-5 grid gap-2.5 sm:grid-cols-3">
        <Link to="/opportunities/assistant" className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-peza-orange to-amber-500 p-4 text-white shadow-peza-orange sm:col-span-1">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/20"><MessageSquareText className="h-5 w-5" aria-hidden /></span>
          <span><span className="block text-[15px] font-extrabold">Ask the careers assistant</span><span className="block text-[12px] text-white/85">"I finished Grade 12 in Ndola, help me find work"</span></span>
        </Link>
        <Link to="/opportunities/cv" className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 hover:shadow-peza">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-peza-cream text-peza-brown"><FileText className="h-5 w-5" aria-hidden /></span>
          <span><span className="block text-[15px] font-extrabold text-peza-brown">Make a free CV</span><span className="block text-[12px] text-stone-500">Templates for school leavers, graduates and trades</span></span>
        </Link>
        <Link to="/opportunities/career" className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 hover:shadow-peza">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-peza-cream text-peza-brown"><Mic className="h-5 w-5" aria-hidden /></span>
          <span><span className="block text-[15px] font-extrabold text-peza-brown">Interview prep & career tips</span><span className="block text-[12px] text-stone-500">Common questions and how to answer</span></span>
        </Link>
      </section>

      {isAuthenticated && data?.recommended === null && (
        <Link to="/opportunities/profile" className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-600/20">
          <span className="flex items-center gap-3"><Sparkles className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden /><span className="text-[14px] text-emerald-900"><b>Get matched.</b> Tell us your town, education and skills (1 minute) and we'll show opportunities that fit you.</span></span>
          <ArrowRight className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden />
        </Link>
      )}

      {data?.recommended && data.recommended.length > 0 && (<>
        <SectionHeader title="Recommended for you" hint="Based on your profile. Suggestions, not guarantees." to="/opportunities/profile" linkLabel="Edit profile" />
        <CardGrid>{data.recommended.map((o) => <OppCard key={o.id} o={o} reasons={o.reasons} gaps={o.gaps} saved={savedIds.has(o.id)} onSave={() => toggle(o.id)} />)}</CardGrid>
      </>)}

      <SectionHeader title="Just added" to="/opportunities/jobs?sort=newest" hint={data ? `${total} open opportunities on PEZA` : undefined} />
      {isError && !data ? <LoadError onRetry={() => void refetch()} /> : isLoading ? <SkeletonCards n={6} /> : data && data.latest.length > 0 ? (
        <CardGrid>{data.latest.map((o) => <OppCard key={o.id} o={o} saved={savedIds.has(o.id)} onSave={() => toggle(o.id)} />)}</CardGrid>
      ) : (
        <EmptyState icon={Building2} title="The first opportunities are on their way" text="Every listing on PEZA is checked before it goes live, so we only show real openings. Turn on alerts and we'll tell you the moment something matches you."
          action={<><Link to="/opportunities/profile" className="rounded-xl bg-peza-orange px-5 py-3 text-sm font-bold text-white">Turn on alerts</Link><Link to="/opportunities/employers" className="rounded-xl border-2 border-peza-cream-dark bg-white px-5 py-3 text-sm font-bold text-peza-brown">I'm hiring</Link></>} />
      )}

      {data && data.closing.length > 0 && (<>
        <SectionHeader title="Closing soon" hint="Apply before these deadlines" to="/opportunities/jobs?sort=closing" />
        <CardGrid>{data.closing.map((o) => <OppCard key={o.id} o={o} saved={savedIds.has(o.id)} onSave={() => toggle(o.id)} />)}</CardGrid>
      </>)}

      {data && data.employers.length > 0 && (<>
        <SectionHeader title="Verified employers" hint="Checked by the PEZA team. Verification can't be bought." />
        <div className="no-scrollbar -mx-3 flex gap-2.5 overflow-x-auto scroll-px-3 px-3 pb-1 after:block after:w-1 after:shrink-0 after:content-[''] sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0 sm:after:hidden">
          {data.employers.map((e) => (
            <Link key={e.slug} to={`/opportunities/employer/${e.slug}`} className="flex w-56 shrink-0 items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-peza-cream-dark/80 hover:shadow-peza sm:w-auto">
              {e.logoUrl ? <img src={e.logoUrl} alt="" loading="lazy" className="h-10 w-10 rounded-lg object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-lg bg-peza-cream font-extrabold text-peza-brown">{e.name.charAt(0)}</span>}
              <span className="min-w-0"><span className="flex items-center gap-1 truncate text-[14px] font-bold text-peza-brown">{e.name} <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Verified" /></span><span className="block text-[12px] text-stone-500">{e.live} open</span></span>
            </Link>
          ))}
        </div>
      </>)}

      {data && data.internships.length > 0 && (<>
        <SectionHeader title="Internships & graduate programmes" to="/opportunities/internships" />
        <CardGrid>{data.internships.map((o) => <OppCard key={o.id} o={o} saved={savedIds.has(o.id)} onSave={() => toggle(o.id)} />)}</CardGrid>
      </>)}

      {data && data.learning.length > 0 && (<>
        <SectionHeader title="Scholarships & training" to="/opportunities/learning" />
        <CardGrid>{data.learning.map((o) => <OppCard key={o.id} o={o} saved={savedIds.has(o.id)} onSave={() => toggle(o.id)} />)}</CardGrid>
      </>)}

      <section className="mt-8 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <ScamNotice />
        <div className="rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
          <p className="flex items-center gap-2 text-[15px] font-extrabold text-peza-brown"><GraduationCap className="h-5 w-5" aria-hidden /> Hiring or offering training?</p>
          <p className="mt-1 text-[13px] text-stone-600">Post jobs, internships, courses or funding for free, get verified, and manage applicants in one place.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/opportunities/employers" className={cx("rounded-xl bg-peza-brown px-4 py-2.5 text-sm font-bold text-white")}>Employer portal</Link>
            <Link to="/opportunities/post-gig" className="rounded-xl border-2 border-peza-cream-dark px-4 py-2.5 text-sm font-bold text-peza-brown">Post a gig</Link>
          </div>
        </div>
      </section>
    </Page>
  );
}
