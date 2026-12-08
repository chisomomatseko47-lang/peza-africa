import { useState } from "react";
import { X, Plus, AlertTriangle } from "lucide-react";
import {
  DEPARTMENTS, DEPARTMENT_KEYS, CATEGORIES, PROVINCES, PROVINCE_KEYS, EDUCATION, EDUCATION_KEYS, EXPERIENCE, EXPERIENCE_KEYS, EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_KEYS,
  WORK_MODES, PAY_PERIODS, COMPENSATION, FUNDING_TYPES, COST_TYPES, type Department,
} from "../../../shared/opportunities";
import { Field, Select, Toggle, PrimaryButton, SecondaryButton, inputCls, cx } from "./ui";

export type ListingDraft = {
  department: Department; title: string; category: string; summary: string; description: string; requirements: string[]; qualifications: string; educationLevel: string; experienceLevel: string;
  noExperienceOk: boolean; employmentType: string; workMode: string; province: string; town: string; nationwide: boolean; international: boolean; salaryMin: string; salaryMax: string; salaryPeriod: string;
  compensation: string; fundingType: string; costType: string; costNote: string; howToApply: string; applyUrl: string; applyEmail: string; applyPhone: string; applyOnPeza: boolean; deadline: string; sourceUrl: string; sourceName: string;
};
export const blankListing = (department: Department = "jobs"): ListingDraft => ({
  department, title: "", category: "", summary: "", description: "", requirements: [], qualifications: "", educationLevel: "", experienceLevel: "", noExperienceOk: false, employmentType: "", workMode: "onsite",
  province: "", town: "", nationwide: false, international: false, salaryMin: "", salaryMax: "", salaryPeriod: "month", compensation: "unspecified", fundingType: "", costType: "", costNote: "",
  howToApply: "", applyUrl: "", applyEmail: "", applyPhone: "", applyOnPeza: false, deadline: "", sourceUrl: "", sourceName: "",
});
export function fromRow(r: Record<string, unknown>): ListingDraft {
  const b = blankListing(r.department as Department);
  const s = (k: string) => (r[k] == null ? "" : String(r[k]));
  return { ...b, ...Object.fromEntries(Object.keys(b).map((k) => [k, typeof b[k as keyof ListingDraft] === "boolean" ? !!r[k] : Array.isArray(b[k as keyof ListingDraft]) ? (r[k] as string[]) ?? [] : s(k)])), salaryPeriod: s("salaryPeriod") || "month" } as ListingDraft;
}
const opt = (v: string) => v.trim() || undefined;
const num = (v: string) => (v.trim() ? Number(v.replace(/[^\d]/g, "")) : undefined);
/** Turn the form into the server's listing input. */
export function toInput(d: ListingDraft) {
  const hasPay = !!(d.salaryMin || d.salaryMax);
  return {
    department: d.department, title: d.title.trim(), category: d.category, summary: opt(d.summary), description: d.description.trim(), requirements: d.requirements.map((x) => x.trim()).filter(Boolean),
    qualifications: opt(d.qualifications), educationLevel: (opt(d.educationLevel) as never), experienceLevel: (opt(d.experienceLevel) as never), noExperienceOk: d.noExperienceOk,
    employmentType: (opt(d.employmentType) as never), workMode: d.workMode as never, province: (opt(d.province) as never), town: opt(d.town), nationwide: d.nationwide, international: d.international,
    salaryMin: num(d.salaryMin), salaryMax: num(d.salaryMax), salaryPeriod: hasPay ? (d.salaryPeriod as never) : undefined, compensation: (hasPay ? "paid" : d.compensation) as never,
    fundingType: (opt(d.fundingType) as never), costType: (opt(d.costType) as never), costNote: opt(d.costNote), howToApply: d.howToApply.trim(), applyUrl: opt(d.applyUrl), applyEmail: opt(d.applyEmail),
    applyPhone: opt(d.applyPhone), applyOnPeza: d.applyOnPeza, deadline: opt(d.deadline), sourceUrl: opt(d.sourceUrl), sourceName: opt(d.sourceName),
  };
}

/** One form for employers, individuals (gigs only) and admins. */
export function ListingForm({ value, onChange, departments = DEPARTMENT_KEYS, onSubmit, onDraft, busy, error, flags, submitLabel = "Submit for review", showSource }: {
  value: ListingDraft; onChange: (d: ListingDraft) => void; departments?: readonly Department[]; onSubmit: () => void; onDraft?: () => void; busy?: boolean; error?: string | null;
  flags?: { code: string; message: string }[]; submitLabel?: string; showSource?: boolean;
}) {
  const d = value;
  const set = (p: Partial<ListingDraft>) => onChange({ ...d, ...p });
  const [req, setReq] = useState("");
  const dept = d.department;
  const today = new Date().toISOString().slice(0, 10);
  const textarea = "w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[15px] outline-none focus:border-peza-orange";

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-6">
      {flags && flags.length > 0 && (
        <div className="rounded-2xl bg-amber-50 p-4 text-[13px] text-amber-950 ring-1 ring-amber-600/20" role="status">
          <p className="flex items-center gap-2 font-bold"><AlertTriangle className="h-4 w-4" aria-hidden /> PEZA will review this before it goes live because:</p>
          <ul className="ml-6 mt-1 list-disc">{flags.map((f) => <li key={f.code}>{f.message}</li>)}</ul>
        </div>
      )}
      <Section title="1. What is it?">
        {departments.length > 1 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{departments.map((k) => <button type="button" key={k} onClick={() => set({ department: k, category: "" })} aria-pressed={dept === k} className={cx("min-h-12 rounded-xl border-2 px-2 text-[13px] font-bold", dept === k ? "border-peza-orange bg-orange-50 text-peza-brown" : "border-peza-cream-dark text-stone-600")}>{DEPARTMENTS[k].emoji} {DEPARTMENTS[k].label}</button>)}</div>
        )}
        <Field label="Title" htmlFor="t" hint="Clear and specific, e.g. 'Sales Representative' not 'Urgent vacancy!!!'"><input id="t" required value={d.title} onChange={(e) => set({ title: e.target.value })} maxLength={140} className={inputCls} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="c"><Select id="c" value={d.category} onChange={(v) => set({ category: v })} placeholder="Choose" options={Object.entries(CATEGORIES[dept])} /></Field>
          {dept === "business" && <Field label="Kind of support" htmlFor="ft" hint="A loan is never a grant."><Select id="ft" value={d.fundingType} onChange={(v) => set({ fundingType: v })} placeholder="Choose" options={Object.entries(FUNDING_TYPES).map(([k, v]) => [k, v.label])} /></Field>}
          {dept === "learning" && <Field label="Cost to the learner" htmlFor="ct" hint="Only choose Free if the provider says so."><Select id="ct" value={d.costType} onChange={(v) => set({ costType: v })} placeholder="Choose" options={Object.entries(COST_TYPES)} /></Field>}
          {(dept === "jobs" || dept === "gigs" || dept === "internships") && <Field label="Type of work" htmlFor="et"><Select id="et" value={d.employmentType} onChange={(v) => set({ employmentType: v })} placeholder="Choose" options={EMPLOYMENT_TYPE_KEYS.map((k) => [k, EMPLOYMENT_TYPES[k]])} /></Field>}
        </div>
        <Field label="Short summary (optional)" htmlFor="s" hint="One sentence shown on cards"><input id="s" value={d.summary} onChange={(e) => set({ summary: e.target.value })} maxLength={280} className={inputCls} /></Field>
        <Field label="Full description" htmlFor="desc" hint="What the work involves, hours, benefits, who it suits. Plain language helps more people apply."><textarea id="desc" required value={d.description} onChange={(e) => set({ description: e.target.value })} rows={7} maxLength={12000} className={textarea} /></Field>
      </Section>

      <Section title="2. Who can apply?">
        <div>
          <p className="mb-1.5 text-[13px] font-bold text-peza-brown">Requirements</p>
          <div className="flex gap-2"><input value={req} onChange={(e) => setReq(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (req.trim()) { set({ requirements: [...d.requirements, req.trim()].slice(0, 20) }); setReq(""); } } }} maxLength={200} placeholder="e.g. Valid driving licence" className={inputCls} aria-label="Add a requirement" />
            <button type="button" onClick={() => { if (req.trim()) { set({ requirements: [...d.requirements, req.trim()].slice(0, 20) }); setReq(""); } }} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-peza-brown text-white" aria-label="Add requirement"><Plus className="h-5 w-5" /></button></div>
          {d.requirements.length > 0 && <ul className="mt-2 space-y-1.5">{d.requirements.map((r, i) => <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-peza-cream/60 px-3 py-2 text-[14px]">{r}<button type="button" onClick={() => set({ requirements: d.requirements.filter((_, j) => j !== i) })} aria-label={`Remove ${r}`} className="grid h-8 w-8 place-items-center rounded-full hover:bg-white"><X className="h-4 w-4" /></button></li>)}</ul>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Minimum education" htmlFor="edu" hint="Leave as 'Not required' if skills matter more."><Select id="edu" value={d.educationLevel} onChange={(v) => set({ educationLevel: v })} placeholder="Not required / not stated" options={EDUCATION_KEYS.map((k) => [k, EDUCATION[k].label])} /></Field>
          {dept !== "business" && <Field label="Experience" htmlFor="exp"><Select id="exp" value={d.noExperienceOk ? "none" : d.experienceLevel} onChange={(v) => set({ experienceLevel: v, noExperienceOk: v === "none" })} placeholder="Not stated" options={EXPERIENCE_KEYS.map((k) => [k, EXPERIENCE[k]])} /></Field>}
        </div>
        <Field label="Qualifications or eligibility details (optional)" htmlFor="q"><textarea id="q" value={d.qualifications} onChange={(e) => set({ qualifications: e.target.value })} rows={3} maxLength={1000} className={textarea} /></Field>
      </Section>

      <Section title="3. Where?">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Work setting" htmlFor="wm"><Select id="wm" value={d.workMode} onChange={(v) => set({ workMode: v })} options={Object.entries(WORK_MODES)} /></Field>
          <Field label="Province" htmlFor="pr"><Select id="pr" value={d.province} onChange={(v) => set({ province: v, town: "" })} placeholder={d.workMode === "remote" || d.nationwide ? "Optional" : "Choose"} options={PROVINCE_KEYS.map((p) => [p, p])} /></Field>
          <Field label="District / town" htmlFor="tw"><Select id="tw" value={d.town} onChange={(v) => set({ town: v })} placeholder={d.province ? "Any in province" : "Pick province"} options={d.province ? PROVINCES[d.province].map((t) => [t, t]) : []} /></Field>
        </div>
        <div className="flex flex-wrap gap-x-4"><Toggle checked={d.nationwide} onChange={(v) => set({ nationwide: v })} label="Open anywhere in Zambia" /><Toggle checked={d.international} onChange={(v) => set({ international: v })} label="Outside Zambia / international" /></div>
      </Section>

      {(dept === "jobs" || dept === "gigs" || dept === "internships" || dept === "learning") && (
        <Section title={dept === "learning" ? "4. Cost details" : "4. Pay"}>
          {dept === "learning" ? (
            <Field label="About the cost (optional)" htmlFor="cn" hint="e.g. 'Tuition covered; learners pay transport' or 'K1,200 per term'"><input id="cn" value={d.costNote} onChange={(e) => set({ costNote: e.target.value })} maxLength={500} className={inputCls} /></Field>
          ) : (<>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="From (K)" htmlFor="smin"><input id="smin" inputMode="numeric" value={d.salaryMin} onChange={(e) => set({ salaryMin: e.target.value.replace(/[^\d]/g, "") })} className={inputCls} /></Field>
              <Field label="To (K)" htmlFor="smax"><input id="smax" inputMode="numeric" value={d.salaryMax} onChange={(e) => set({ salaryMax: e.target.value.replace(/[^\d]/g, "") })} className={inputCls} /></Field>
              <Field label="Per" htmlFor="sp"><Select id="sp" value={d.salaryPeriod} onChange={(v) => set({ salaryPeriod: v })} options={Object.entries(PAY_PERIODS)} /></Field>
            </div>
            {!d.salaryMin && !d.salaryMax && <Field label="If you won't share an amount" htmlFor="comp"><Select id="comp" value={d.compensation} onChange={(v) => set({ compensation: v })} options={Object.entries(COMPENSATION)} /></Field>}
            <p className="text-[12px] text-stone-500">Listings with a real pay range get more applications. Unpaid work must be clearly marked unpaid.</p>
          </>)}
        </Section>
      )}

      <Section title="5. How do people apply?">
        <Field label="Instructions" htmlFor="how" hint="Exactly what to send and where. Never ask applicants for money."><textarea id="how" required value={d.howToApply} onChange={(e) => set({ howToApply: e.target.value })} rows={3} maxLength={3000} className={textarea} /></Field>
        {dept !== "business" && dept !== "learning" && <Toggle checked={d.applyOnPeza} onChange={(v) => set({ applyOnPeza: v })} label="Accept applications on PEZA" hint="People apply with their PEZA CV and you manage them in the employer portal." />}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Application link" htmlFor="au"><input id="au" type="url" value={d.applyUrl} onChange={(e) => set({ applyUrl: e.target.value })} placeholder="https://" className={inputCls} /></Field>
          <Field label="Application email" htmlFor="ae"><input id="ae" type="email" value={d.applyEmail} onChange={(e) => set({ applyEmail: e.target.value })} className={inputCls} /></Field>
          <Field label="Phone" htmlFor="ap"><input id="ap" inputMode="tel" value={d.applyPhone} onChange={(e) => set({ applyPhone: e.target.value })} className={inputCls} /></Field>
        </div>
        <Field label="Closing date" htmlFor="dl" hint="Listings close automatically after this date (or after 60 days if none)."><input id="dl" type="date" min={today} value={d.deadline} onChange={(e) => set({ deadline: e.target.value })} className={inputCls} /></Field>
        {(showSource || dept === "learning" || dept === "business") && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={showSource ? "Original source link" : "Provider's official page"} htmlFor="su" hint="Lets applicants and PEZA confirm the details."><input id="su" type="url" value={d.sourceUrl} onChange={(e) => set({ sourceUrl: e.target.value })} placeholder="https://" className={inputCls} /></Field>
            {showSource && <Field label="Source name" htmlFor="sn"><input id="sn" value={d.sourceName} onChange={(e) => set({ sourceName: e.target.value })} maxLength={160} className={inputCls} /></Field>}
          </div>
        )}
      </Section>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700" role="alert">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        {onDraft && <SecondaryButton onClick={onDraft} disabled={busy}>Save draft</SecondaryButton>}
        <PrimaryButton type="submit" loading={busy}>{submitLabel}</PrimaryButton>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <fieldset className="space-y-4 rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80"><legend className="sr-only">{title}</legend><h2 className="text-[16px] font-extrabold text-peza-brown" aria-hidden>{title}</h2>{children}</fieldset>;
}

/** Turn a tRPC/zod error into one readable sentence. */
export function errorText(e: { message: string } | null | undefined): string | null {
  if (!e) return null;
  try {
    const parsed = JSON.parse(e.message) as { message: string; path: (string | number)[] }[];
    if (Array.isArray(parsed)) return parsed.map((p) => p.message).slice(0, 3).join(". ");
  } catch { /* not JSON */ }
  return e.message;
}
