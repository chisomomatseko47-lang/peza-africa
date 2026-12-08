import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { FileText, Plus, Trash2, Download, ChevronLeft, ChevronRight, Pencil, Lightbulb, X } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { downloadCvPdf } from "@/lib/cvPdf";
import { CV_TEMPLATES, CV_TEMPLATE_KEYS, emptyCv, cvGaps, type CvData, type CvTemplate, type CvSection } from "../../../shared/cv";
import { PROVINCE_KEYS } from "../../../shared/opportunities";
import { Page, Field, Select, PrimaryButton, SecondaryButton, Spinner, EmptyState, inputCls, cx } from "@/components/opportunities/ui";

export function CvList() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.opps.cvs.useQuery();
  const del = trpc.opps.deleteCv.useMutation({ onSuccess: () => { toast.success("CV deleted"); void utils.opps.cvs.invalidate(); } });
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-[26px] font-extrabold tracking-tight text-peza-brown">My CVs</h1><p className="text-sm text-stone-500">Free, private, and ready to download as a PDF.</p></div>
        <PrimaryButton onClick={() => navigate("/opportunities/cv/new")}><Plus className="h-5 w-5" aria-hidden /> New CV</PrimaryButton>
      </div>
      {isLoading ? <Spinner /> : !data?.length ? (
        <div className="mt-4"><EmptyState icon={FileText} title="Make your first CV" text="Step-by-step, with templates for school leavers, graduates, experienced professionals, tradespeople and career changers. No work history? That's fine." action={<Link to="/opportunities/cv/new" className="rounded-xl bg-peza-orange px-5 py-3 text-sm font-bold text-white">Start my CV</Link>} /></div>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {data.map((c) => (
            <li key={c.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
              <span className="grid h-12 w-10 place-items-center rounded-md bg-peza-cream text-peza-brown"><FileText className="h-5 w-5" aria-hidden /></span>
              <div className="min-w-0 flex-1"><p className="truncate font-bold text-peza-brown">{c.title}</p><p className="text-[12px] text-stone-500">{CV_TEMPLATES[c.template as CvTemplate]?.label} · updated {new Date(c.updatedAt).toLocaleDateString("en-GB")}</p></div>
              <Link to={`/opportunities/cv/${c.id}`} className="grid h-10 w-10 place-items-center rounded-full hover:bg-peza-cream" aria-label={`Edit ${c.title}`}><Pencil className="h-4 w-4 text-peza-brown" /></Link>
              <button onClick={() => confirm(`Delete "${c.title}"? This can't be undone.`) && del.mutate({ id: c.id })} className="grid h-10 w-10 place-items-center rounded-full hover:bg-rose-50" aria-label={`Delete ${c.title}`}><Trash2 className="h-4 w-4 text-rose-600" /></button>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

const STEPS = ["Template", "Contact", "Education", "Experience", "Skills & more", "Preview"] as const;

export function CvEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const isNew = id === "new";
  const { data: existing, isLoading } = trpc.opps.cv.useQuery({ id: Number(id) }, { enabled: !isNew && !!Number(id) });
  const { data: me } = trpc.opps.myProfile.useQuery();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("My CV");
  const [template, setTemplate] = useState<CvTemplate>("school_leaver");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [cv, setCv] = useState<CvData>(emptyCv);
  const [cvId, setCvId] = useState<number | undefined>(isNew ? undefined : Number(id));

  useEffect(() => { if (existing) { setTitle(existing.title); setTemplate(existing.template as CvTemplate); setCv(existing.data); setStep(1); } }, [existing]);
  useEffect(() => {
    if (isNew && me) setCv((c) => (c.personal.fullName ? c : { ...c, personal: { ...c.personal, fullName: me.contact.name ?? "", phone: me.contact.phone ?? "", email: me.contact.email ?? "", province: me.profile?.province ?? "", town: me.profile?.town ?? "" } }));
  }, [isNew, me]);

  const save = trpc.opps.saveCv.useMutation({
    onSuccess: (r) => { setCvId(r.id); void utils.opps.cvs.invalidate(); toast.success("CV saved"); if (isNew) navigate(`/opportunities/cv/${r.id}`, { replace: true }); },
    onError: (e) => toast.error(e.message),
  });
  const doSave = () => save.mutate({ id: cvId, title: title.trim() || "My CV", template, data: cv });
  const gaps = useMemo(() => cvGaps(cv), [cv]);
  const back = params.get("return");
  const P = (patch: Partial<CvData["personal"]>) => setCv({ ...cv, personal: { ...cv.personal, ...patch } });

  if (!isNew && isLoading) return <Page><Spinner /></Page>;
  return (
    <Page>
      <div className="no-print">
        <Link to="/opportunities/cv" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-peza-brown/80"><ChevronLeft className="h-4 w-4" aria-hidden /> My CVs</Link>
        <h1 className="mt-1 text-[24px] font-extrabold tracking-tight text-peza-brown">{isNew ? "New CV" : title}</h1>
        <ol className="no-scrollbar mt-3 flex gap-1 overflow-x-auto" aria-label="Steps">
          {STEPS.map((s, i) => <li key={s}><button onClick={() => setStep(i)} aria-current={step === i ? "step" : undefined} className={cx("min-h-10 whitespace-nowrap rounded-full px-3 text-[13px] font-bold", step === i ? "bg-peza-brown text-white" : i < step ? "bg-white text-peza-brown ring-1 ring-peza-cream-dark" : "text-stone-500")}>{i + 1}. {s}</button></li>)}
        </ol>
      </div>

      <div className="mt-4 rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80 sm:p-6">
        {step === 0 && (
          <div>
            <Field label="Name this CV" htmlFor="cvtitle" hint="Only you see this, e.g. 'Shop jobs' or 'Electrician'"><input id="cvtitle" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className={inputCls} /></Field>
            <p className="mb-2 mt-5 text-[13px] font-bold text-peza-brown">Choose a template</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {CV_TEMPLATE_KEYS.map((t) => (
                <button key={t} onClick={() => setTemplate(t)} aria-pressed={template === t} className={cx("rounded-2xl border-2 p-4 text-left", template === t ? "border-peza-orange bg-orange-50" : "border-peza-cream-dark")}>
                  <span className="block font-extrabold text-peza-brown">{CV_TEMPLATES[t].label}</span><span className="text-[13px] text-stone-600">{CV_TEMPLATES[t].blurb}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="fn"><input id="fn" value={cv.personal.fullName} onChange={(e) => P({ fullName: e.target.value })} maxLength={120} className={inputCls} autoComplete="name" /></Field>
              <Field label="Job title or goal" htmlFor="hl" hint="e.g. 'Accounts graduate' or 'Qualified plumber'"><input id="hl" value={cv.personal.headline} onChange={(e) => P({ headline: e.target.value })} maxLength={140} className={inputCls} /></Field>
              <Field label="Phone" htmlFor="ph"><input id="ph" value={cv.personal.phone} onChange={(e) => P({ phone: e.target.value })} inputMode="tel" maxLength={30} className={inputCls} autoComplete="tel" /></Field>
              <Field label="Email (optional)" htmlFor="em"><input id="em" value={cv.personal.email} onChange={(e) => P({ email: e.target.value })} inputMode="email" maxLength={160} className={inputCls} autoComplete="email" /></Field>
              <Field label="Town" htmlFor="tw"><input id="tw" value={cv.personal.town} onChange={(e) => P({ town: e.target.value })} maxLength={80} className={inputCls} /></Field>
              <Field label="Province" htmlFor="pv"><Select id="pv" value={cv.personal.province} onChange={(v) => P({ province: v })} placeholder="Choose" options={PROVINCE_KEYS.map((p) => [p, p])} /></Field>
            </div>
            <Field label="About you" htmlFor="sum" hint="2–3 sentences: who you are, what you're good at, and the work you want. Don't include your NRC number, age or marital status."><textarea id="sum" value={cv.summary} onChange={(e) => setCv({ ...cv, summary: e.target.value })} rows={4} maxLength={1200} className="w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[15px] outline-none focus:border-peza-orange" /></Field>
          </div>
        )}
        {step === 2 && (
          <ListEditor title="Schools, colleges and training" hint="Most recent first. Include Grade 12 even if you have more." items={cv.education} empty={{ institution: "", qualification: "", start: "", end: "", notes: "" }} onChange={(education) => setCv({ ...cv, education })}
            render={(e, set) => (<div className="grid gap-3 sm:grid-cols-2">
              <Field label="School or college"><input value={e.institution} onChange={(x) => set({ institution: x.target.value })} maxLength={160} className={inputCls} /></Field>
              <Field label="Qualification" hint="e.g. Grade 12 certificate, Diploma in Accounting"><input value={e.qualification} onChange={(x) => set({ qualification: x.target.value })} maxLength={160} className={inputCls} /></Field>
              <Field label="From (year)"><input value={e.start} onChange={(x) => set({ start: x.target.value })} maxLength={20} className={inputCls} inputMode="numeric" /></Field>
              <Field label="To (year, or 'Present')"><input value={e.end} onChange={(x) => set({ end: x.target.value })} maxLength={20} className={inputCls} /></Field>
              <div className="sm:col-span-2"><Field label="Notes (optional)" hint="Subjects, results, projects, prizes"><input value={e.notes} onChange={(x) => set({ notes: x.target.value })} maxLength={400} className={inputCls} /></Field></div>
            </div>)} />
        )}
        {step === 3 && (<>
          {cv.experience.length === 0 && <p className="mb-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900"><Lightbulb className="h-4 w-4 shrink-0" aria-hidden /> No jobs yet? Add attachments, volunteering, helping in a family business, church or club roles. They all show you're reliable.</p>}
          <ListEditor title="Work and volunteering" hint="Most recent first." items={cv.experience} empty={{ role: "", organisation: "", start: "", end: "", current: false, duties: [] }} onChange={(experience) => setCv({ ...cv, experience })}
            render={(e, set) => (<div className="grid gap-3 sm:grid-cols-2">
              <Field label="Role"><input value={e.role} onChange={(x) => set({ role: x.target.value })} maxLength={120} className={inputCls} /></Field>
              <Field label="Organisation or employer"><input value={e.organisation} onChange={(x) => set({ organisation: x.target.value })} maxLength={160} className={inputCls} /></Field>
              <Field label="From"><input value={e.start} onChange={(x) => set({ start: x.target.value })} maxLength={20} className={inputCls} placeholder="e.g. Jan 2024" /></Field>
              <Field label="To"><input value={e.current ? "Present" : e.end} disabled={e.current} onChange={(x) => set({ end: x.target.value })} maxLength={20} className={inputCls} /></Field>
              <label className="flex items-center gap-2 text-sm font-semibold text-stone-700 sm:col-span-2"><input type="checkbox" checked={e.current} onChange={(x) => set({ current: x.target.checked })} className="h-5 w-5 accent-peza-orange" /> I still do this</label>
              <div className="sm:col-span-2"><Field label="What you did (one per line)" hint="Start with a verb: 'Served 50+ customers a day', 'Kept stock records'"><textarea value={e.duties.join("\n")} onChange={(x) => set({ duties: x.target.value.split("\n").slice(0, 10) })} rows={4} className="w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[15px] outline-none focus:border-peza-orange" /></Field></div>
            </div>)} />
        </>)}
        {step === 4 && (
          <div className="space-y-5">
            <Field label="Skills (comma separated)" hint="e.g. Customer care, Microsoft Excel, Driving (Class B), Bricklaying, Nyanja"><textarea value={cv.skills.join(", ")} onChange={(e) => setCv({ ...cv, skills: e.target.value.split(",").map((s) => s.trimStart()).slice(0, 30) })} rows={3} className="w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[15px] outline-none focus:border-peza-orange" /></Field>
            <ListEditor title="Certificates and licences" items={cv.certifications} empty={{ name: "", issuer: "", year: "" }} onChange={(certifications) => setCv({ ...cv, certifications })} compact
              render={(c, set) => (<div className="grid gap-3 sm:grid-cols-3"><input aria-label="Certificate" placeholder="Certificate" value={c.name} onChange={(x) => set({ name: x.target.value })} className={inputCls} /><input aria-label="Issued by" placeholder="Issued by (e.g. TEVETA)" value={c.issuer} onChange={(x) => set({ issuer: x.target.value })} className={inputCls} /><input aria-label="Year" placeholder="Year" value={c.year} onChange={(x) => set({ year: x.target.value })} className={inputCls} /></div>)} />
            <ListEditor title="Languages" items={cv.languages} empty={{ name: "", level: "" }} onChange={(languages) => setCv({ ...cv, languages })} compact
              render={(l, set) => (<div className="grid gap-3 sm:grid-cols-2"><input aria-label="Language" placeholder="e.g. English, Bemba" value={l.name} onChange={(x) => set({ name: x.target.value })} className={inputCls} /><Select value={l.level} onChange={(v) => set({ level: v })} placeholder="Level" options={[["Fluent", "Fluent"], ["Good", "Good"], ["Basic", "Basic"]]} /></div>)} />
            <Field label="Activities and interests (optional)" hint="Clubs, sport, church, community work"><textarea value={cv.activities} onChange={(e) => setCv({ ...cv, activities: e.target.value })} rows={2} maxLength={800} className="w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[15px] outline-none focus:border-peza-orange" /></Field>
            <div>
              <label className="flex items-center gap-2 text-sm font-semibold text-stone-700"><input type="checkbox" checked={cv.referencesOnRequest} onChange={(e) => setCv({ ...cv, referencesOnRequest: e.target.checked })} className="h-5 w-5 accent-peza-orange" /> Write "References available on request" instead of listing them</label>
              {!cv.referencesOnRequest && <div className="mt-3"><ListEditor title="Referees" hint="Ask each person before you list them." items={cv.references} empty={{ name: "", role: "", organisation: "", phone: "", email: "" }} onChange={(references) => setCv({ ...cv, references })} compact
                render={(r, set) => (<div className="grid gap-3 sm:grid-cols-2"><input aria-label="Name" placeholder="Name" value={r.name} onChange={(x) => set({ name: x.target.value })} className={inputCls} /><input aria-label="Role" placeholder="Role (e.g. Head Teacher)" value={r.role} onChange={(x) => set({ role: x.target.value })} className={inputCls} /><input aria-label="Organisation" placeholder="Organisation" value={r.organisation} onChange={(x) => set({ organisation: x.target.value })} className={inputCls} /><input aria-label="Phone" placeholder="Phone" value={r.phone} onChange={(x) => set({ phone: x.target.value })} className={inputCls} /></div>)} /></div>}
            </div>
          </div>
        )}
        {step === 5 && (<>
          {gaps.length > 0 && <div className="no-print mb-4 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900"><p className="font-bold">To make this CV stronger:</p><ul className="ml-4 list-disc">{gaps.map((g) => <li key={g}>{g}</li>)}</ul></div>}
          <div className="no-print mb-3 flex flex-wrap gap-2">
            <Select value={template} onChange={(v) => setTemplate(v as CvTemplate)} options={CV_TEMPLATE_KEYS.map((t) => [t, `Template: ${CV_TEMPLATES[t].label}`])} />
          </div>
          <div className="overflow-x-auto rounded-xl bg-stone-100 p-2 sm:p-4"><CvDocument cv={cv} template={template} /></div>
          <p className="no-print mt-3 text-[12px] text-stone-500">"Download PDF" saves a PDF file to your phone or computer. Prefer paper? <button type="button" onClick={() => window.print()} className="font-bold underline">Print instead</button>.</p>
        </>)}
      </div>

      <div className="no-print sticky bottom-20 z-20 mt-4 flex gap-2 rounded-2xl bg-white/95 p-2 shadow-peza ring-1 ring-peza-cream-dark backdrop-blur">
        <SecondaryButton onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} className="px-3"><ChevronLeft className="h-5 w-5" aria-hidden /><span className="sr-only">Back</span></SecondaryButton>
        <SecondaryButton onClick={doSave} className="flex-1">{save.isPending ? "Saving…" : "Save"}</SecondaryButton>
        {step < STEPS.length - 1 ? <PrimaryButton onClick={() => { if (step > 0) doSave(); setStep((s) => s + 1); }} className="flex-1">Next <ChevronRight className="h-5 w-5" aria-hidden /></PrimaryButton>
          : <PrimaryButton loading={pdfBusy} onClick={async () => { doSave(); setPdfBusy(true); try { await downloadCvPdf(cv, template); } catch { toast.error("Couldn't create the PDF. Try \"Print instead\" and choose Save as PDF."); } finally { setPdfBusy(false); } }} className="flex-1"><Download className="h-5 w-5" aria-hidden /> Download PDF</PrimaryButton>}
      </div>
      {back && cvId && <p className="no-print mt-3 text-center"><Link to={back} className="font-bold text-peza-orange">← Back to the opportunity to apply</Link></p>}
    </Page>
  );
}

function ListEditor<T extends object>({ title, hint, items, empty, onChange, render, compact }: { title: string; hint?: string; items: T[]; empty: T; onChange: (v: T[]) => void; render: (item: T, set: (p: Partial<T>) => void) => React.ReactNode; compact?: boolean }) {
  return (
    <section>
      <div className="mb-2 flex items-end justify-between gap-2"><div><h2 className="text-[15px] font-extrabold text-peza-brown">{title}</h2>{hint && <p className="text-[12px] text-stone-500">{hint}</p>}</div></div>
      <div className="space-y-3">
        {items.map((it, i) => (
          <div key={i} className={cx("relative rounded-2xl ring-1 ring-peza-cream-dark", compact ? "p-3 pr-12" : "p-4 pr-12")}>
            {render(it, (p) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x))))}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full text-rose-600 hover:bg-rose-50" aria-label="Remove"><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <button onClick={() => onChange([...items, { ...empty }])} className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-[14px] font-bold text-peza-orange hover:bg-orange-50"><Plus className="h-4 w-4" aria-hidden /> Add</button>
    </section>
  );
}

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-1.5 mt-5 border-b border-stone-300 pb-1 text-[12px] font-bold uppercase tracking-[0.12em] text-stone-800">{children}</h2>;
}

/** The printable CV. Plain black on white, one column, ATS-friendly. */
export function CvDocument({ cv, template }: { cv: CvData; template: CvTemplate }) {
  const order = CV_TEMPLATES[template].order as readonly CvSection[];
  const contact = [cv.personal.phone, cv.personal.email, [cv.personal.town, cv.personal.province].filter(Boolean).join(", ")].filter(Boolean);
  const sections: Record<CvSection, React.ReactNode> = {
    summary: cv.summary && (<><H>Profile</H><p className="whitespace-pre-line">{cv.summary}</p></>),
    education: cv.education.length > 0 && (<><H>Education</H>{cv.education.map((e, i) => <div key={i} className="mb-2"><div className="flex justify-between gap-4"><b>{e.qualification}</b><span className="shrink-0 text-stone-600">{[e.start, e.end].filter(Boolean).join(" – ")}</span></div><div>{e.institution}</div>{e.notes && <div className="text-stone-600">{e.notes}</div>}</div>)}</>),
    experience: cv.experience.length > 0 && (<><H>{template === "school_leaver" ? "Experience & volunteering" : "Work experience"}</H>{cv.experience.map((e, i) => <div key={i} className="mb-2.5"><div className="flex justify-between gap-4"><b>{e.role}</b><span className="shrink-0 text-stone-600">{[e.start, e.current ? "Present" : e.end].filter(Boolean).join(" – ")}</span></div><div>{e.organisation}</div>{e.duties.filter(Boolean).length > 0 && <ul className="ml-4 mt-1 list-disc">{e.duties.filter(Boolean).map((d, j) => <li key={j}>{d}</li>)}</ul>}</div>)}</>),
    skills: cv.skills.filter(Boolean).length > 0 && (<><H>{template === "career_change" ? "Transferable skills" : "Skills"}</H><p>{cv.skills.filter(Boolean).join(" · ")}</p></>),
    certifications: cv.certifications.length > 0 && (<><H>Certificates & licences</H><ul className="ml-4 list-disc">{cv.certifications.map((c, i) => <li key={i}>{c.name}{c.issuer && `, ${c.issuer}`}{c.year && ` (${c.year})`}</li>)}</ul></>),
    languages: (cv.languages.length > 0 || cv.activities) && (<>{cv.languages.length > 0 && <><H>Languages</H><p>{cv.languages.map((l) => `${l.name}${l.level ? ` (${l.level})` : ""}`).join(" · ")}</p></>}{cv.activities && <><H>Activities</H><p>{cv.activities}</p></>}</>),
    references: (<><H>References</H>{cv.referencesOnRequest || cv.references.length === 0 ? <p>Available on request.</p> : cv.references.map((r, i) => <p key={i} className="mb-1"><b>{r.name}</b>{r.role && `, ${r.role}`}{r.organisation && `, ${r.organisation}`}{r.phone && ` · ${r.phone}`}</p>)}</>),
  };
  return (
    <div id="cv-print" className="mx-auto min-h-[600px] w-full max-w-[794px] bg-white px-7 py-8 text-[13px] leading-relaxed text-stone-900 shadow-sm sm:px-12 sm:py-10" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
      <h1 className="text-[26px] font-bold leading-tight">{cv.personal.fullName || "Your name"}</h1>
      {cv.personal.headline && <p className="text-[15px] text-stone-700">{cv.personal.headline}</p>}
      {contact.length > 0 && <p className="mt-1 text-stone-600">{contact.join("  |  ")}</p>}
      {order.map((s) => <div key={s}>{sections[s]}</div>)}
    </div>
  );
}
