import { useEffect, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Bell, UserRound, FileText, X } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { PROVINCES, PROVINCE_KEYS, EDUCATION, EDUCATION_KEYS, EXPERIENCE, EXPERIENCE_KEYS, DEPARTMENTS, DEPARTMENT_KEYS, EMPLOYMENT_TYPES, EMPLOYMENT_TYPE_KEYS, type Department } from "../../../shared/opportunities";
import { Page, Field, Select, Toggle, PrimaryButton, Spinner, inputCls, cx } from "@/components/opportunities/ui";

export default function SeekerProfile() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.opps.myProfile.useQuery();
  const [p, setP] = useState({ headline: "", province: "", town: "", educationLevel: "", experienceLevel: "", skills: [] as string[], languages: [] as string[], interests: [] as string[], visibleToEmployers: false, aiAssistConsent: false });
  const [a, setA] = useState({ departments: [] as string[], provinces: [] as string[], employmentTypes: [] as string[], educationLevel: "", minSalary: "", verifiedOnly: false, frequency: "weekly", inApp: true, email: false, whatsapp: false });
  const [skill, setSkill] = useState("");

  useEffect(() => {
    if (!data) return;
    if (data.profile) setP({ headline: data.profile.headline ?? "", province: data.profile.province ?? "", town: data.profile.town ?? "", educationLevel: data.profile.educationLevel ?? "", experienceLevel: data.profile.experienceLevel ?? "", skills: data.profile.skills ?? [], languages: data.profile.languages ?? [], interests: data.profile.interests ?? [], visibleToEmployers: data.profile.visibleToEmployers, aiAssistConsent: data.profile.aiAssistConsent });
    const al = data.alerts as Record<string, never> | null;
    if (al) setA({ departments: al.departments ?? [], provinces: al.provinces ?? [], employmentTypes: al.employmentTypes ?? [], educationLevel: al.educationLevel ?? "", minSalary: al.minSalary ? String(al.minSalary) : "", verifiedOnly: !!al.verifiedOnly, frequency: al.frequency ?? "weekly", inApp: al.inApp ?? true, email: !!al.email, whatsapp: !!al.whatsapp });
    else if (data.profile?.province) setA((x) => ({ ...x, provinces: [data.profile!.province!] }));
  }, [data]);

  const saveProfile = trpc.opps.saveProfile.useMutation({ onSuccess: () => { toast.success("Profile saved. Recommendations updated."); void utils.opps.home.invalidate(); void utils.opps.myProfile.invalidate(); }, onError: (e) => toast.error(e.message) });
  const saveAlerts = trpc.opps.saveAlerts.useMutation({ onSuccess: () => { toast.success(a.frequency === "off" ? "Alerts turned off" : "Alerts saved"); void utils.opps.myProfile.invalidate(); }, onError: (e) => toast.error(e.message) });
  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const addSkill = () => { const s = skill.trim(); if (s && !p.skills.includes(s) && p.skills.length < 30) setP({ ...p, skills: [...p.skills, s] }); setSkill(""); };

  if (isLoading) return <Page><Spinner /></Page>;
  return (
    <Page>
      <h1 className="text-[26px] font-extrabold tracking-tight text-peza-brown">My profile</h1>
      <p className="text-sm text-stone-500">Helps PEZA recommend opportunities that fit you. Only you can see it unless you choose otherwise.</p>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80">
          <h2 className="flex items-center gap-2 text-[16px] font-extrabold text-peza-brown"><UserRound className="h-5 w-5" aria-hidden /> About me</h2>
          <div className="mt-4 space-y-4">
            <Field label="What work are you looking for?" htmlFor="headline" hint="e.g. 'Shop assistant or cashier' or 'Qualified electrician'"><input id="headline" value={p.headline} maxLength={140} onChange={(e) => setP({ ...p, headline: e.target.value })} className={inputCls} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Province" htmlFor="prov"><Select id="prov" value={p.province} onChange={(v) => setP({ ...p, province: v, town: "" })} placeholder="Choose" options={PROVINCE_KEYS.map((x) => [x, x])} /></Field>
              <Field label="Town or district" htmlFor="town"><Select id="town" value={p.town} onChange={(v) => setP({ ...p, town: v })} placeholder={p.province ? "Choose" : "Pick a province first"} options={p.province ? PROVINCES[p.province].map((t) => [t, t]) : []} /></Field>
              <Field label="Highest education" htmlFor="edu"><Select id="edu" value={p.educationLevel} onChange={(v) => setP({ ...p, educationLevel: v })} placeholder="Choose" options={EDUCATION_KEYS.map((e) => [e, EDUCATION[e].label])} /></Field>
              <Field label="Work experience" htmlFor="exp"><Select id="exp" value={p.experienceLevel} onChange={(v) => setP({ ...p, experienceLevel: v })} placeholder="Choose" options={EXPERIENCE_KEYS.map((e) => [e, e === "none" ? "None yet" : EXPERIENCE[e]])} /></Field>
            </div>
            <Field label="Skills" htmlFor="skill" hint="Things you can do, e.g. driving, customer care, Excel, bricklaying, cooking.">
              <div className="flex gap-2"><input id="skill" value={skill} onChange={(e) => setSkill(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } }} className={inputCls} placeholder="Type a skill and press Add" /><button type="button" onClick={addSkill} className="h-12 shrink-0 rounded-xl bg-peza-brown px-4 font-bold text-white">Add</button></div>
              {p.skills.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{p.skills.map((s) => <li key={s}><button onClick={() => setP({ ...p, skills: p.skills.filter((x) => x !== s) })} className="inline-flex items-center gap-1 rounded-full bg-peza-cream px-3 py-1.5 text-[13px] font-semibold text-peza-brown" aria-label={`Remove ${s}`}>{s}<X className="h-3.5 w-3.5" aria-hidden /></button></li>)}</ul>}
            </Field>
            <fieldset><legend className="mb-1.5 text-[13px] font-bold text-peza-brown">I'm interested in</legend>
              <div className="flex flex-wrap gap-1.5">{DEPARTMENT_KEYS.map((d) => <Chip key={d} on={p.interests.includes(d)} onClick={() => setP({ ...p, interests: toggleIn(p.interests, d) })}>{DEPARTMENTS[d].emoji} {DEPARTMENTS[d].label}</Chip>)}</div>
            </fieldset>
            <div className="space-y-1 rounded-2xl bg-peza-cream/50 p-1">
              <Toggle checked={p.visibleToEmployers} onChange={(v) => setP({ ...p, visibleToEmployers: v })} label="Let verified employers find me" hint="They see your first name, headline, town, education and skills. Never your phone or email: they can only invite you to apply." />
              <Toggle checked={p.aiAssistConsent} onChange={(v) => setP({ ...p, aiAssistConsent: v })} label="Allow AI help with my own text" hint="When AI is enabled, text you write may be sent to Google Gemini to suggest improvements. Never used to train AI by PEZA." />
            </div>
            <PrimaryButton className="w-full" loading={saveProfile.isPending} onClick={() => saveProfile.mutate({ headline: p.headline || undefined, province: (p.province || undefined) as never, town: p.town || undefined, educationLevel: (p.educationLevel || undefined) as never, experienceLevel: (p.experienceLevel || undefined) as never, skills: p.skills, languages: p.languages, interests: p.interests, visibleToEmployers: p.visibleToEmployers, aiAssistConsent: p.aiAssistConsent })}>Save profile</PrimaryButton>
          </div>
        </section>

        <div className="space-y-4">
          <section className="rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80">
            <h2 className="flex items-center gap-2 text-[16px] font-extrabold text-peza-brown"><Bell className="h-5 w-5" aria-hidden /> Job alerts</h2>
            <p className="mt-1 text-[13px] text-stone-500">We'll tell you about new verified matches. You can stop at any time.</p>
            <div className="mt-4 space-y-4">
              <fieldset><legend className="mb-1.5 text-[13px] font-bold text-peza-brown">How often</legend>
                <div className="grid grid-cols-4 gap-1.5">{[["instant", "Hourly"], ["daily", "Daily"], ["weekly", "Weekly"], ["off", "Off"]].map(([v, l]) => <Chip key={v} on={a.frequency === v} onClick={() => setA({ ...a, frequency: v })} block>{l}</Chip>)}</div>
              </fieldset>
              <fieldset><legend className="mb-1.5 text-[13px] font-bold text-peza-brown">What kind</legend>
                <div className="flex flex-wrap gap-1.5">{DEPARTMENT_KEYS.map((d) => <Chip key={d} on={a.departments.includes(d)} onClick={() => setA({ ...a, departments: toggleIn(a.departments, d) })}>{DEPARTMENTS[d as Department].label}</Chip>)}</div>
                <p className="mt-1 text-[12px] text-stone-500">Nothing selected = everything.</p>
              </fieldset>
              <fieldset><legend className="mb-1.5 text-[13px] font-bold text-peza-brown">Where</legend>
                <div className="flex flex-wrap gap-1.5">{PROVINCE_KEYS.map((pr) => <Chip key={pr} on={a.provinces.includes(pr)} onClick={() => setA({ ...a, provinces: toggleIn(a.provinces, pr) })}>{pr}</Chip>)}</div>
                <p className="mt-1 text-[12px] text-stone-500">Remote and nationwide openings are always included.</p>
              </fieldset>
              <fieldset><legend className="mb-1.5 text-[13px] font-bold text-peza-brown">Type of work</legend>
                <div className="flex flex-wrap gap-1.5">{EMPLOYMENT_TYPE_KEYS.slice(0, 7).map((t) => <Chip key={t} on={a.employmentTypes.includes(t)} onClick={() => setA({ ...a, employmentTypes: toggleIn(a.employmentTypes, t) })}>{EMPLOYMENT_TYPES[t]}</Chip>)}</div>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="My education" htmlFor="aedu"><Select id="aedu" value={a.educationLevel} onChange={(v) => setA({ ...a, educationLevel: v })} placeholder="Any" options={EDUCATION_KEYS.map((e) => [e, EDUCATION[e].label])} /></Field>
                <Field label="Minimum pay (K)" htmlFor="amin"><input id="amin" inputMode="numeric" value={a.minSalary} onChange={(e) => setA({ ...a, minSalary: e.target.value.replace(/\D/g, "") })} className={inputCls} placeholder="Any" /></Field>
              </div>
              <div className="space-y-1 rounded-2xl bg-peza-cream/50 p-1">
                <Toggle checked={a.verifiedOnly} onChange={(v) => setA({ ...a, verifiedOnly: v })} label="Verified listings only" />
                <Toggle checked={a.inApp} onChange={(v) => setA({ ...a, inApp: v })} label="In the PEZA app" hint="Shows in your notifications" />
                <Toggle checked={a.email} onChange={(v) => setA({ ...a, email: v })} label={`By email${data?.contact.email ? ` (${data.contact.email})` : ""}`} hint={data?.contact.email ? "Every email has a link to stop them." : "Add an email to your account first."} />
                <Toggle checked={a.whatsapp} onChange={(v) => setA({ ...a, whatsapp: v })} label={`On WhatsApp${data?.contact.phone ? ` (${data.contact.phone})` : ""}`} hint={data?.contact.phone ? "Only alerts you asked for. Turn off here anytime." : "Add your phone number in Settings first."} />
              </div>
              <PrimaryButton className="w-full" loading={saveAlerts.isPending} onClick={() => saveAlerts.mutate({ departments: a.departments as never, categories: [], provinces: a.provinces as never, employmentTypes: a.employmentTypes as never, educationLevel: (a.educationLevel || undefined) as never, minSalary: a.minSalary ? Number(a.minSalary) : undefined, verifiedOnly: a.verifiedOnly, frequency: a.frequency as never, inApp: a.inApp, email: a.email, whatsapp: a.whatsapp })}>Save alerts</PrimaryButton>
            </div>
          </section>
          <Link to="/opportunities/cv" className="flex items-center gap-3 rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80 hover:shadow-peza">
            <FileText className="h-6 w-6 text-peza-orange" aria-hidden /><span><span className="block font-extrabold text-peza-brown">My CVs</span><span className="text-[13px] text-stone-500">Create, edit and download your CV as PDF</span></span>
          </Link>
        </div>
      </div>
    </Page>
  );
}

function Chip({ on, onClick, children, block }: { on: boolean; onClick: () => void; children: React.ReactNode; block?: boolean }) {
  return <button type="button" onClick={onClick} aria-pressed={on} className={cx("min-h-10 rounded-full px-3.5 text-[13px] font-semibold transition", block && "w-full", on ? "bg-peza-brown text-white" : "bg-white text-peza-brown ring-1 ring-peza-cream-dark hover:ring-peza-brown/30")}>{children}</button>;
}
