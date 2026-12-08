import { useState } from "react";
import { Link } from "react-router";
import { FileText, Mic, Compass, TrendingUp, ShieldAlert, ChevronDown, CheckCircle2, XCircle } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { DEPARTMENTS, DEPARTMENT_KEYS } from "../../../shared/opportunities";
import { Page, ScamNotice, cx } from "@/components/opportunities/ui";

const PATHS = [
  { who: "Just finished Grade 12", steps: ["Make a school-leaver CV (school, skills, activities).", "Look at school-leaver programmes, apprenticeships and TEVET courses.", "Try casual gigs to build references and experience.", "Turn on alerts for 'No experience needed'."], to: "/opportunities/internships?category=school_leaver" },
  { who: "University or college graduate", steps: ["Lead your CV with your qualification and attachments.", "Apply to graduate trainee programmes early: many close months ahead.", "Ask lecturers or attachment supervisors to be referees.", "Keep a simple record of where you applied."], to: "/opportunities/internships?category=graduate_trainee" },
  { who: "Skilled tradesperson", steps: ["List your trade certificates (e.g. TEVETA) and licences first.", "Keep photos of work you've done, with clients' permission.", "Post your services as a gig and quote clearly.", "Look for construction and mining contractors in your province."], to: "/opportunities/gigs" },
  { who: "Want to start or grow a business", steps: ["Know the difference: grants aren't repaid, loans are.", "Register with PACRA when you can: many programmes require it.", "Keep simple records of sales and costs.", "Look at training and accelerators, not only money."], to: "/opportunities/business" },
];

export default function Career() {
  const [dept, setDept] = useState("jobs");
  const [open, setOpen] = useState<number | null>(0);
  const { data: prep } = trpc.assistant.interviewPrep.useQuery({ department: dept });
  const { data: skills } = trpc.assistant.skillsInDemand.useQuery({});
  return (
    <Page>
      <h1 className="text-[26px] font-extrabold tracking-tight text-peza-brown">Career tools</h1>
      <p className="text-sm text-stone-500">Free help to get ready, apply well and stay safe.</p>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
        <Tool to="/opportunities/cv" icon={FileText} title="CV builder" text="Step by step, with 5 templates and PDF download" />
        <Tool to="#interview" icon={Mic} title="Interview prep" text="Common questions and how to answer them" />
        <Tool to="/opportunities/assistant" icon={Compass} title="Ask the assistant" text="Describe yourself, get matched to real listings" />
      </div>

      <section id="interview" className="mt-8 scroll-mt-32">
        <h2 className="text-lg font-extrabold text-peza-brown">Interview preparation</h2>
        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto after:block after:w-3 after:shrink-0 after:content-['']">{DEPARTMENT_KEYS.map((d) => <button key={d} onClick={() => setDept(d)} aria-pressed={dept === d} className={cx("min-h-10 shrink-0 rounded-full px-3.5 text-[13px] font-semibold", dept === d ? "bg-peza-brown text-white" : "bg-white text-peza-brown ring-1 ring-peza-cream-dark")}>{DEPARTMENTS[d].label}</button>)}</div>
        <ul className="mt-3 space-y-2">
          {[...(prep?.specific ?? []), ...(prep?.general ?? [])].map((q, i) => (
            <li key={q.q} className="rounded-2xl bg-white ring-1 ring-peza-cream-dark/80">
              <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left text-[15px] font-bold text-peza-brown">"{q.q}"<ChevronDown className={cx("h-5 w-5 shrink-0 transition", open === i && "rotate-180")} aria-hidden /></button>
              {open === i && <p className="px-4 pb-4 text-[14px] text-stone-700">{q.tip}</p>}
            </li>
          ))}
        </ul>
        {prep && <div className="mt-3 rounded-2xl bg-peza-cream/70 p-4"><p className="font-bold text-peza-brown">On the day</p><ul className="mt-1 space-y-1">{prep.dayTips.map((t) => <li key={t} className="flex gap-2 text-[14px] text-stone-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-peza-green" aria-hidden />{t}</li>)}</ul></div>}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-extrabold text-peza-brown">Career guidance</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {PATHS.map((p) => (
            <div key={p.who} className="rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
              <p className="font-extrabold text-peza-brown">{p.who}</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px] text-stone-700">{p.steps.map((s) => <li key={s}>{s}</li>)}</ol>
              <Link to={p.to} className="mt-2 inline-block text-[13px] font-bold text-peza-orange">See opportunities →</Link>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-peza-brown"><TrendingUp className="h-5 w-5" aria-hidden /> What employers on PEZA are asking for</h2>
        {skills && skills.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-1.5">{skills.map((s) => <li key={s.skill} className="rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold text-peza-brown ring-1 ring-peza-cream-dark">{s.skill} <span className="text-stone-400">· {s.n}</span></li>)}</ul>
        ) : <p className="mt-2 text-sm text-stone-500">We'll show the most requested skills here once there are enough live listings to be useful. We don't guess.</p>}
        <p className="mt-2 text-[12px] text-stone-500">Counted from the requirements of open listings. Salary guides will appear only where we have reliable data.</p>
      </section>
    </Page>
  );
}

function Tool({ to, icon: Icon, title, text }: { to: string; icon: typeof Mic; title: string; text: string }) {
  const cls = "flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 hover:shadow-peza";
  const inner = <><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-peza-cream text-peza-brown"><Icon className="h-5 w-5" aria-hidden /></span><span><span className="block font-extrabold text-peza-brown">{title}</span><span className="text-[12px] text-stone-500">{text}</span></span></>;
  return to.startsWith("#") ? <a href={to} className={cls}>{inner}</a> : <Link to={to} className={cls}>{inner}</Link>;
}

const SIGNS = [
  ["Asks you to pay", "Application, registration, medical, training or uniform fees. Real employers pay you, not the other way round."],
  ["Too good to be true", "Very high pay for no experience, or a 'guaranteed' job without an interview."],
  ["Pressure", "'Only 3 slots left', 'pay today'. Scammers rush you so you don't think."],
  ["Personal contacts only", "A big company using a Gmail address or only a WhatsApp number."],
  ["Asks for your PIN or bank details", "Never share your mobile money PIN, OTP codes or bank card details."],
  ["Jobs abroad with fees", "Overseas jobs that ask for visa or agency fees are a common trafficking route. Check with the Department of Labour first."],
] as const;

export function Safety() {
  return (
    <Page>
      <h1 className="flex items-center gap-2 text-[26px] font-extrabold tracking-tight text-peza-brown"><ShieldAlert className="h-7 w-7 text-amber-600" aria-hidden /> How to spot a fake job</h1>
      <p className="text-sm text-stone-500">PEZA checks listings, but scammers are clever. These signs protect you anywhere.</p>
      <div className="mt-4"><ScamNotice compact /></div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">{SIGNS.map(([t, d]) => <li key={t} className="flex gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80"><XCircle className="h-5 w-5 shrink-0 text-rose-600" aria-hidden /><span><b className="text-peza-brown">{t}</b><span className="mt-0.5 block text-[14px] text-stone-600">{d}</span></span></li>)}</ul>
      <section className="mt-6 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
        <h2 className="font-extrabold text-peza-brown">What PEZA's badges mean</h2>
        <ul className="mt-2 space-y-1.5 text-[14px] text-stone-700">
          <li><b>Verified employer:</b> a PEZA team member checked the organisation's registration and that the person posting may act for it. Badges can't be bought.</li>
          <li><b>Source checked:</b> PEZA confirmed the listing matches the original source (for example the employer's own website).</li>
          <li><b>Not yet verified:</b> reviewed for warning signs, but the poster's identity isn't confirmed. Take extra care.</li>
        </ul>
      </section>
      <section className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
        <h2 className="font-extrabold text-peza-brown">If something feels wrong</h2>
        <p className="mt-1 text-[14px] text-stone-700">Use <b>Report</b> on the listing. If you've lost money, report it to the Zambia Police and your mobile money provider straight away.</p>
      </section>
    </Page>
  );
}
