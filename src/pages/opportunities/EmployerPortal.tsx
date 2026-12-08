import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Building2, BadgeCheck, Clock, Plus, Eye, Users, Pause, Play, XCircle, RefreshCw, Pencil, ShieldCheck, Upload, Search, BarChart3, ChevronLeft, FileText, Trash2 } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { EMPLOYER_KINDS, EMPLOYER_KIND_KEYS, PROVINCE_KEYS, PROVINCES, EDUCATION, EDUCATION_KEYS, APPLICATION_STATUSES, EMPLOYER_SET_STATUSES, type ApplicationStatus } from "../../../shared/opportunities";
import { CvDocument } from "./CvBuilder";
import { cvDataSchema } from "../../../shared/cv";
import { Page, Field, Select, PrimaryButton, SecondaryButton, Spinner, EmptyState, inputCls, cx, VerificationBadge } from "@/components/opportunities/ui";
import { ListingForm, blankListing, fromRow, toInput, errorText, type ListingDraft } from "@/components/opportunities/ListingForm";

const STATUS_TONE: Record<string, string> = { unverified: "bg-stone-100 text-stone-700", pending: "bg-amber-50 text-amber-800", verified: "bg-emerald-50 text-emerald-800", rejected: "bg-rose-50 text-rose-800", suspended: "bg-rose-100 text-rose-900" };
const LISTING_TONE: Record<string, string> = { draft: "bg-stone-100 text-stone-700", pending_review: "bg-amber-50 text-amber-800", published: "bg-emerald-50 text-emerald-800", paused: "bg-sky-50 text-sky-800", closed: "bg-stone-100 text-stone-600", expired: "bg-stone-100 text-stone-600", rejected: "bg-rose-50 text-rose-800", removed: "bg-rose-50 text-rose-800" };
const LISTING_LABEL: Record<string, string> = { pending_review: "Waiting for review", published: "Live" };

export default function EmployerPortal() {
  const { data: mine, isLoading } = trpc.employer.mine.useQuery();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") ?? "listings");
  const selected = mine?.find((e) => String(e.id) === params.get("e")) ?? mine?.[0];
  const [creating, setCreating] = useState(false);
  if (isLoading) return <Page><Spinner /></Page>;
  if (!mine?.length || creating) return <Page><Onboarding onDone={(id) => { setCreating(false); setParams({ e: String(id), tab: "verify" }); setTab("verify"); }} onCancel={mine?.length ? () => setCreating(false) : undefined} /></Page>;
  const e = selected!;
  const TABS = [["listings", "Listings"], ["verify", "Verification"], ["profile", "Profile"], ["candidates", "Find candidates"], ["insights", "Insights"]] as const;

  return (
    <Page>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-peza-orange">Employer portal</p>
          <h1 className="flex flex-wrap items-center gap-2 text-[26px] font-extrabold tracking-tight text-peza-brown">{e.name}{e.status === "verified" && <BadgeCheck className="h-6 w-6 text-emerald-600" aria-label="Verified" />}</h1>
          <span className={cx("mt-1 inline-block rounded-full px-2.5 py-1 text-[12px] font-bold", STATUS_TONE[e.status])}>{e.status === "pending" ? "Verification pending" : e.status.charAt(0).toUpperCase() + e.status.slice(1)}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {mine.length > 1 && <Select value={String(e.id)} onChange={(v) => setParams({ e: v, tab })} options={mine.map((m) => [String(m.id), m.name])} />}
          <SecondaryButton onClick={() => setCreating(true)}><Plus className="h-4 w-4" aria-hidden /> Another employer</SecondaryButton>
        </div>
      </header>
      {e.statusNote && <p className="mt-3 rounded-xl bg-stone-100 p-3 text-[13px] text-stone-700">PEZA note: {e.statusNote}</p>}
      {e.status === "unverified" && <Link to={`?e=${e.id}&tab=verify`} onClick={() => setTab("verify")} className="mt-3 flex items-center gap-2 rounded-2xl bg-amber-50 p-3 text-[13px] text-amber-900 ring-1 ring-amber-600/20"><ShieldCheck className="h-5 w-5 shrink-0" aria-hidden /> Get verified: verified employers' listings go live without waiting and show a trust badge. Free, and it can't be bought.</Link>}

      <div role="tablist" className="no-scrollbar mt-4 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-peza-cream-dark/80">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setParams({ e: String(e.id), tab: k }, { replace: true }); }} className={cx("min-h-10 shrink-0 rounded-lg px-3.5 text-[13px] font-bold", tab === k ? "bg-peza-brown text-white" : "text-peza-brown/70")}>{l}</button>)}
      </div>
      <div className="mt-4">
        {tab === "listings" && <Listings employerId={e.id} suspended={e.status === "suspended"} />}
        {tab === "verify" && <Verification employer={e} />}
        {tab === "profile" && <ProfileForm employer={e} />}
        {tab === "candidates" && <Candidates employerId={e.id} verified={e.status === "verified"} />}
        {tab === "insights" && <Insights employerId={e.id} />}
      </div>
    </Page>
  );
}

function Onboarding({ onDone, onCancel }: { onDone: (id: number) => void; onCancel?: () => void }) {
  const { data: plans } = trpc.employer.plans.useQuery();
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <section>
        <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-peza-orange">For employers & providers</p>
        <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-tight text-peza-brown">Reach job seekers in every province</h1>
        <ol className="mt-4 space-y-3">
          {[["Create your employer profile", "Company, NGO, government office, school or training provider."], ["Get verified", "Send your PACRA (or other) registration and who you are. A PEZA team member checks it. It's free and can't be bought."], ["Post and manage", "Post jobs, internships, courses or funding. Review applicants, invite to interview, close or renew in a tap."]].map(([t, d], i) => (
            <li key={t} className="flex gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-peza-brown text-sm font-bold text-white">{i + 1}</span><span><b className="text-peza-brown">{t}</b><span className="block text-[14px] text-stone-600">{d}</span></span></li>
          ))}
        </ol>
        <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
          <p className="flex flex-wrap items-center gap-2 font-extrabold text-peza-brown">Pricing <span className="rounded-full bg-peza-orange/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-peza-orange">Paid plans coming soon</span></p>
          {plans && plans.length > 0 ? (
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">{plans.map((p) => <li key={p.code} className="rounded-xl bg-peza-cream/60 p-3"><b className="text-peza-brown">{p.name}</b><span className="block text-[14px] font-bold text-peza-green">{p.priceNgwee == null ? "Price on request" : `K${(p.priceNgwee / 100).toLocaleString()}${p.billingPeriod && p.billingPeriod !== "once" ? ` / ${p.billingPeriod}` : ""}`}</span>{p.description && <span className="block text-[12px] text-stone-600">{p.description}</span>}<span className="mt-1 block text-[11px] font-bold uppercase tracking-wide text-stone-500">Coming soon</span></li>)}</ul>
          ) : <p className="mt-1 text-[14px] text-stone-600">Posting opportunities is free. Optional paid promotion and recruitment packages will be listed here, always clearly labelled. Payment never affects verification or how verified listings rank.</p>}
          <p className="mt-2 text-[12px] text-stone-500">Paid plans will be payable by mobile money and card. Until then, everything here is free. Job seekers never pay to apply.</p>
        </div>
      </section>
      <section className="rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80 lg:self-start"><h2 className="text-lg font-extrabold text-peza-brown">Create employer profile</h2><ProfileForm onCreated={onDone} />{onCancel && <button onClick={onCancel} className="mt-2 w-full text-center text-sm font-bold text-stone-500">Cancel</button>}</section>
    </div>
  );
}

type Emp = { id: number; name: string; kind: string; sector: string | null; description: string | null; website: string | null; email: string | null; phone: string | null; province: string | null; town: string | null; status: string; lastVerification: string | null };
function ProfileForm({ employer, onCreated }: { employer?: Emp; onCreated?: (id: number) => void }) {
  const utils = trpc.useUtils();
  const [f, setF] = useState({ name: employer?.name ?? "", kind: employer?.kind ?? "company", sector: employer?.sector ?? "", description: employer?.description ?? "", website: employer?.website ?? "", email: employer?.email ?? "", phone: employer?.phone ?? "", province: employer?.province ?? "", town: employer?.town ?? "" });
  const save = trpc.employer.save.useMutation({ onSuccess: (r) => { toast.success(employer ? (r.status === "pending" && employer.status === "verified" ? "Saved. Because the name changed, PEZA will re-check it." : "Saved") : "Employer profile created"); void utils.employer.mine.invalidate(); if (!employer) onCreated?.(r.id); }, onError: (e) => toast.error(errorText(e) ?? e.message) });
  return (
    <form className="mt-3 space-y-4" onSubmit={(ev) => { ev.preventDefault(); save.mutate({ id: employer?.id, name: f.name, kind: f.kind as never, sector: f.sector || undefined, description: f.description || undefined, website: f.website || undefined, email: f.email || undefined, phone: f.phone || undefined, province: (f.province || undefined) as never, town: f.town || undefined }); }}>
      <Field label="Organisation name" htmlFor="en" hint="As registered, e.g. with PACRA"><input id="en" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={140} className={inputCls} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type" htmlFor="ek"><Select id="ek" value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={EMPLOYER_KIND_KEYS.map((k) => [k, EMPLOYER_KINDS[k]])} /></Field>
        <Field label="Sector" htmlFor="es"><input id="es" value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })} maxLength={80} className={inputCls} placeholder="e.g. Retail, Mining" /></Field>
        <Field label="Province" htmlFor="ep"><Select id="ep" value={f.province} onChange={(v) => setF({ ...f, province: v, town: "" })} placeholder="Choose" options={PROVINCE_KEYS.map((p) => [p, p])} /></Field>
        <Field label="Town" htmlFor="et"><Select id="et" value={f.town} onChange={(v) => setF({ ...f, town: v })} placeholder="Choose" options={f.province ? PROVINCES[f.province].map((t) => [t, t]) : []} /></Field>
        <Field label="Official email" htmlFor="ee" hint="Your company domain helps verification"><input id="ee" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={inputCls} /></Field>
        <Field label="Phone" htmlFor="eph"><input id="eph" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={inputCls} /></Field>
      </div>
      <Field label="Website" htmlFor="ew"><input id="ew" type="url" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} className={inputCls} placeholder="https://" /></Field>
      <Field label="About the organisation" htmlFor="ed"><textarea id="ed" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={4} maxLength={2000} className="w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[15px] outline-none focus:border-peza-orange" /></Field>
      <PrimaryButton type="submit" loading={save.isPending} className="w-full">{employer ? "Save profile" : "Create profile"}</PrimaryButton>
    </form>
  );
}

function Verification({ employer }: { employer: Emp }) {
  const utils = trpc.useUtils();
  const [f, setF] = useState({ registrationNumber: "", tpin: "", contactName: "", contactRole: "", contactPhone: "", contactEmail: "", authorityStatement: "" });
  const [docs, setDocs] = useState<{ name: string; data: string }[]>([]);
  const submit = trpc.employer.submitVerification.useMutation({ onSuccess: () => { toast.success("Sent. PEZA will review it, usually within 2 working days."); void utils.employer.mine.invalidate(); }, onError: (e) => toast.error(errorText(e) ?? e.message) });
  if (employer.status === "verified") return <EmptyState icon={BadgeCheck} title="You're verified" text="Your listings go live without waiting and show the Verified employer badge. If your details change, update your profile: renaming sends it back for a quick check." />;
  if (employer.status === "pending") return <EmptyState icon={Clock} title="Verification in review" text="A PEZA team member is checking your details. You'll get a notification when it's done. Meanwhile you can still post: listings wait for review before going live." />;
  if (employer.status === "suspended") return <EmptyState icon={XCircle} title="Account suspended" text="This employer can't post or verify right now. Contact PEZA support if you think this is a mistake." />;
  const pick = (files: FileList | null) => {
    if (!files) return;
    for (const file of Array.from(files).slice(0, 3 - docs.length)) {
      if (file.size > 5 * 1024 * 1024) { toast.error(`${file.name} is over 5 MB`); continue; }
      if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) { toast.error(`${file.name}: use PDF, JPEG or PNG`); continue; }
      const r = new FileReader(); r.onload = () => setDocs((d) => [...d, { name: file.name, data: String(r.result) }].slice(0, 3)); r.readAsDataURL(file);
    }
  };
  return (
    <form onSubmit={(ev) => { ev.preventDefault(); submit.mutate({ employerId: employer.id, ...f, registrationNumber: f.registrationNumber || undefined, tpin: f.tpin || undefined, contactEmail: f.contactEmail || undefined, documents: docs.map((d) => d.data) }); }} className="space-y-4 rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80">
      <div><h2 className="text-lg font-extrabold text-peza-brown">Verify {employer.name}</h2><p className="text-[13px] text-stone-500">A person at PEZA checks the organisation exists and that you may post for it. Documents are stored privately and only seen by PEZA reviewers.</p></div>
      {employer.lastVerification === "rejected" && <p className="rounded-xl bg-rose-50 p-3 text-[13px] text-rose-800">Your last request wasn't approved. Check the note above and try again.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Registration number" htmlFor="rn" hint="PACRA, or ministry / NGO registration"><input id="rn" value={f.registrationNumber} onChange={(e) => setF({ ...f, registrationNumber: e.target.value })} maxLength={60} className={inputCls} /></Field>
        <Field label="TPIN (optional)" htmlFor="tp"><input id="tp" value={f.tpin} onChange={(e) => setF({ ...f, tpin: e.target.value })} maxLength={20} className={inputCls} /></Field>
        <Field label="Your full name" htmlFor="cn"><input id="cn" required value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} className={inputCls} /></Field>
        <Field label="Your role" htmlFor="cr" hint="e.g. HR Manager, Director"><input id="cr" required value={f.contactRole} onChange={(e) => setF({ ...f, contactRole: e.target.value })} className={inputCls} /></Field>
        <Field label="Work phone" htmlFor="cp" hint="PEZA may call to confirm"><input id="cp" required inputMode="tel" value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} className={inputCls} /></Field>
        <Field label="Work email" htmlFor="ce"><input id="ce" type="email" value={f.contactEmail} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} className={inputCls} /></Field>
      </div>
      <Field label="Why can you post for this organisation?" htmlFor="as" hint="e.g. 'I am the HR Manager and handle all recruitment for our Lusaka and Kitwe branches.'"><textarea id="as" required value={f.authorityStatement} onChange={(e) => setF({ ...f, authorityStatement: e.target.value })} rows={3} maxLength={1500} className="w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[15px] outline-none focus:border-peza-orange" /></Field>
      <div>
        <p className="text-[13px] font-bold text-peza-brown">Supporting documents (up to 3)</p>
        <p className="text-[12px] text-stone-500">Certificate of incorporation, letter on letterhead, or similar. PDF, JPEG or PNG, max 5 MB each.</p>
        <label className="mt-2 flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-peza-cream-dark text-[14px] font-bold text-peza-brown hover:border-peza-orange"><Upload className="h-5 w-5" aria-hidden /> Choose files<input type="file" accept="application/pdf,image/jpeg,image/png" multiple className="sr-only" onChange={(e) => pick(e.target.files)} disabled={docs.length >= 3} /></label>
        {docs.length > 0 && <ul className="mt-2 space-y-1">{docs.map((d, i) => <li key={i} className="flex items-center justify-between rounded-lg bg-peza-cream/60 px-3 py-2 text-[13px]"><span className="flex items-center gap-2"><FileText className="h-4 w-4" aria-hidden />{d.name}</span><button type="button" onClick={() => setDocs(docs.filter((_, j) => j !== i))} aria-label={`Remove ${d.name}`}><Trash2 className="h-4 w-4 text-rose-600" /></button></li>)}</ul>}
      </div>
      <PrimaryButton type="submit" loading={submit.isPending} className="w-full">Send for verification</PrimaryButton>
    </form>
  );
}

function Listings({ employerId, suspended }: { employerId: number; suspended: boolean }) {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.employer.listings.useQuery({ employerId });
  const [renew, setRenew] = useState<{ id: number; date: string } | null>(null);
  const act = trpc.employer.setListingStatus.useMutation({ onSuccess: (r) => { toast.success(r.status === "pending_review" ? "Sent for review" : r.status === "deleted" ? "Draft deleted" : `Listing ${LISTING_LABEL[r.status] ?? r.status}`); setRenew(null); void utils.employer.listings.invalidate(); }, onError: (e) => toast.error(e.message) });
  if (isLoading) return <Spinner />;
  return (
    <div>
      {!suspended && <PrimaryButton onClick={() => navigate(`/opportunities/employers/listing/new?e=${employerId}`)}><Plus className="h-5 w-5" aria-hidden /> Post an opportunity</PrimaryButton>}
      {!data?.length ? <div className="mt-4"><EmptyState icon={Building2} title="No listings yet" text="Post a job, internship, course or funding opportunity. It's free." /></div> : (
        <ul className="mt-4 space-y-2.5">
          {data.map((o) => (
            <li key={o.id} className="rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link to={`/opportunities/o/${o.slug}`} className="font-bold text-peza-brown hover:underline">{o.title}</Link>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px]"><span className={cx("rounded-full px-2 py-0.5 font-bold", LISTING_TONE[o.status])}>{LISTING_LABEL[o.status] ?? o.status.replace("_", " ")}</span><VerificationBadge v={o.verification} />{o.deadline && <span className="text-stone-500">Closes {o.deadline}</span>}</div>
                  {o.reviewNote && <p className="mt-1 text-[12px] text-stone-600">PEZA: {o.reviewNote}</p>}
                  {o.status === "pending_review" && o.riskFlags?.length > 0 && <p className="mt-1 text-[12px] text-amber-700">Being checked: {o.riskFlags.map((f) => f.message).join(" ")}</p>}
                </div>
                <div className="flex items-center gap-3 text-[13px] text-stone-600"><span className="flex items-center gap-1"><Eye className="h-4 w-4" aria-hidden />{o.views}</span>
                  {o.applyOnPeza && <Link to={`/opportunities/employers/applicants/${o.id}`} className="flex items-center gap-1 font-bold text-peza-orange"><Users className="h-4 w-4" aria-hidden />{o.applications}{o.newApplications > 0 && <span className="rounded-full bg-peza-orange px-1.5 text-[11px] text-white">{o.newApplications} new</span>}</Link>}</div>
              </div>
              {!suspended && <div className="mt-3 flex flex-wrap gap-1.5">
                {!["removed"].includes(o.status) && <Btn icon={Pencil} onClick={() => navigate(`/opportunities/employers/listing/${o.id}?e=${employerId}`)}>Edit</Btn>}
                {o.status === "published" && <Btn icon={Pause} onClick={() => act.mutate({ id: o.id, action: "pause" })}>Pause</Btn>}
                {o.status === "paused" && <Btn icon={Play} onClick={() => act.mutate({ id: o.id, action: "resume" })}>Resume</Btn>}
                {["published", "paused", "pending_review"].includes(o.status) && <Btn icon={XCircle} onClick={() => confirm("Close this listing? People can no longer apply.") && act.mutate({ id: o.id, action: "close" })}>Close</Btn>}
                {["closed", "expired"].includes(o.status) && <Btn icon={RefreshCw} onClick={() => setRenew({ id: o.id, date: "" })}>Renew</Btn>}
                {o.status === "draft" && <Btn icon={Trash2} onClick={() => confirm("Delete this draft?") && act.mutate({ id: o.id, action: "delete_draft" })}>Delete draft</Btn>}
              </div>}
              {renew?.id === o.id && (
                <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-peza-cream/60 p-3">
                  <Field label="New closing date" htmlFor={`rn${o.id}`}><input id={`rn${o.id}`} type="date" min={new Date().toISOString().slice(0, 10)} value={renew.date} onChange={(e) => setRenew({ id: o.id, date: e.target.value })} className={inputCls} /></Field>
                  <PrimaryButton disabled={!renew.date} loading={act.isPending} onClick={() => act.mutate({ id: o.id, action: "renew", deadline: renew.date })}>Renew</PrimaryButton>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
function Btn({ icon: Icon, onClick, children }: { icon: typeof Pause; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-peza-cream/70 px-3 text-[13px] font-bold text-peza-brown hover:bg-peza-cream"><Icon className="h-4 w-4" aria-hidden />{children}</button>;
}

function Candidates({ employerId, verified }: { employerId: number; verified: boolean }) {
  const [q, setQ] = useState(""); const [province, setProvince] = useState(""); const [education, setEducation] = useState("");
  const { data, isFetching } = trpc.employer.candidates.useQuery({ employerId, q: q || undefined, province: (province || undefined) as never, education: (education || undefined) as never }, { enabled: verified });
  const { data: listings } = trpc.employer.listings.useQuery({ employerId });
  const [invite, setInvite] = useState<{ userId: string; name: string } | null>(null);
  const [msg, setMsg] = useState(""); const [opp, setOpp] = useState("");
  const send = trpc.employer.invite.useMutation({ onSuccess: () => { toast.success("Invitation sent"); setInvite(null); setMsg(""); }, onError: (e) => toast.error(e.message) });
  if (!verified) return <EmptyState icon={Search} title="For verified employers" text="Once verified, you can find people who have chosen to be visible to employers, and invite them to apply. Their contact details stay private." />;
  const live = listings?.filter((l) => l.status === "published") ?? [];
  return (
    <div>
      <p className="text-[13px] text-stone-500">Only people who switched on "Let verified employers find me". You see first names and skills; you can invite them to apply, and they decide whether to share more.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Skill or headline" className={inputCls} aria-label="Skill or headline" /><Select value={province} onChange={setProvince} placeholder="Any province" options={PROVINCE_KEYS.map((p) => [p, p])} /><Select value={education} onChange={setEducation} placeholder="Any education" options={EDUCATION_KEYS.map((e) => [e, EDUCATION[e].label])} /></div>
      {isFetching ? <Spinner /> : !data?.length ? <p className="mt-6 text-center text-sm text-stone-500">No visible candidates match yet.</p> : (
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">{data.map((c) => (
          <li key={c.userId} className="rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
            <p className="font-bold text-peza-brown">{c.firstName}</p><p className="text-[13px] text-stone-600">{c.headline || "—"}</p>
            <p className="mt-1 text-[12px] text-stone-500">{[c.town, c.province].filter(Boolean).join(", ")}{c.educationLevel && ` · ${EDUCATION[c.educationLevel as keyof typeof EDUCATION]?.label}`}</p>
            {c.skills?.length > 0 && <p className="mt-1 text-[12px] text-stone-700">{c.skills.slice(0, 6).join(" · ")}</p>}
            <button onClick={() => { setInvite({ userId: c.userId, name: c.firstName }); setOpp(live[0] ? String(live[0].id) : ""); }} disabled={!live.length} className="mt-2 min-h-10 rounded-lg bg-peza-brown px-3 text-[13px] font-bold text-white disabled:opacity-40">Invite to apply</button>
          </li>))}</ul>
      )}
      {!live.length && <p className="mt-2 text-[12px] text-stone-500">You need a live listing to invite someone.</p>}
      {invite && (
        <div className="fixed inset-0 z-[70] grid place-items-end sm:place-items-center" role="dialog" aria-modal="true" aria-label="Invite candidate">
          <div className="absolute inset-0 bg-black/40" onClick={() => setInvite(null)} />
          <div className="relative w-full space-y-3 rounded-t-3xl bg-white p-5 sm:max-w-md sm:rounded-3xl">
            <h3 className="text-lg font-extrabold text-peza-brown">Invite {invite.name}</h3>
            <Select value={opp} onChange={setOpp} options={live.map((l) => [String(l.id), l.title])} />
            <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} maxLength={600} placeholder="A short, friendly message" className="w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[15px] outline-none focus:border-peza-orange" />
            <div className="flex gap-2"><SecondaryButton onClick={() => setInvite(null)} className="flex-1">Cancel</SecondaryButton><PrimaryButton className="flex-[2]" disabled={msg.trim().length < 10 || !opp} loading={send.isPending} onClick={() => send.mutate({ employerId, userId: invite.userId, opportunityId: Number(opp), message: msg.trim() })}>Send invite</PrimaryButton></div>
          </div>
        </div>
      )}
    </div>
  );
}

function Insights({ employerId }: { employerId: number }) {
  const { data } = trpc.employer.analytics.useQuery({ employerId });
  if (!data) return <Spinner />;
  const items = [["Live listings", data.live], ["Total views", data.views], ["Applications via PEZA", data.applications], ["Interviews (you set)", data.interviews], ["Offers (you set)", data.offers], ["Closing within 7 days", data.expiringSoon]] as const;
  return (<div><div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">{items.map(([l, v]) => <div key={l} className="rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80"><p className="text-[12px] font-semibold text-stone-500">{l}</p><p className="mt-1 text-2xl font-extrabold text-peza-brown tabular-nums">{v}</p></div>)}</div><p className="mt-3 flex items-center gap-1.5 text-[12px] text-stone-500"><BarChart3 className="h-4 w-4" aria-hidden /> Counts come from activity on PEZA only. Applications made on your own site aren't included.</p></div>);
}

/** Create / edit a listing. */
export function EmployerListingEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const employerId = Number(params.get("e"));
  const isNew = id === "new";
  const { data: row, isLoading } = trpc.employer.listing.useQuery({ id: Number(id) }, { enabled: !isNew });
  const [draft, setDraft] = useState<ListingDraft>(blankListing());
  const [flags, setFlags] = useState<{ code: string; message: string }[] | undefined>();
  useEffect(() => { if (row) { setDraft(fromRow(row)); setFlags((row.riskFlags as { code: string; message: string }[]) ?? undefined); } }, [row]);
  const save = trpc.employer.saveListing.useMutation({
    onSuccess: (r) => { void utils.employer.listings.invalidate(); setFlags(r.flags);
      toast.success(r.status === "published" ? "Live now" : r.status === "draft" ? "Draft saved" : "Sent to PEZA for review. We'll notify you.");
      if (r.status !== "draft" || isNew) navigate(`/opportunities/employers?e=${employerId}&tab=listings`); },
  });
  if (!isNew && isLoading) return <Page><Spinner /></Page>;
  return (
    <Page>
      <Link to={`/opportunities/employers?e=${employerId}`} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-peza-brown/80"><ChevronLeft className="h-4 w-4" aria-hidden /> Employer portal</Link>
      <h1 className="mb-4 mt-1 text-[24px] font-extrabold tracking-tight text-peza-brown">{isNew ? "Post an opportunity" : "Edit listing"}</h1>
      <ListingForm value={draft} onChange={setDraft} flags={flags} busy={save.isPending} error={errorText(save.error)}
        submitLabel={!isNew && row?.status === "published" ? "Save changes" : "Submit"}
        onSubmit={() => save.mutate({ id: isNew ? undefined : Number(id), employerId: employerId || Number(row?.employerId), listing: toInput(draft), submit: true })}
        onDraft={isNew || row?.status === "draft" ? () => save.mutate({ id: isNew ? undefined : Number(id), employerId: employerId || Number(row?.employerId), listing: toInput(draft), submit: false }) : undefined} />
    </Page>
  );
}

export function EmployerApplicants() {
  const { id } = useParams();
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.employer.applicants.useQuery({ opportunityId: Number(id) });
  const [open, setOpen] = useState<number | null>(null);
  const [form, setForm] = useState<{ status: string; note: string; at: string }>({ status: "under_review", note: "", at: "" });
  const upd = trpc.employer.updateApplicant.useMutation({ onSuccess: () => { toast.success("Applicant updated and notified"); void utils.employer.applicants.invalidate(); setOpen(null); }, onError: (e) => toast.error(e.message) });
  if (isLoading) return <Page><Spinner /></Page>;
  return (
    <Page>
      <button onClick={() => window.history.back()} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-peza-brown/80"><ChevronLeft className="h-4 w-4" aria-hidden /> Back</button>
      <h1 className="mt-1 text-[24px] font-extrabold tracking-tight text-peza-brown">Applicants</h1>
      <p className="text-[13px] text-stone-500">People who applied through PEZA. Use their details only for this recruitment. Every status you set is sent to the applicant.</p>
      {!data?.length ? <div className="mt-4"><EmptyState icon={Users} title="No applications yet" text="When people apply through PEZA they appear here." /></div> : (
        <ul className="mt-4 space-y-2.5">{data.map((a) => {
          const cv = cvDataSchema.safeParse(a.cv ?? {});
          return (
            <li key={a.id} className="rounded-2xl bg-white ring-1 ring-peza-cream-dark/80">
              <button onClick={() => { setOpen(open === a.id ? null : a.id); setForm({ status: a.status === "submitted" ? "received" : a.status, note: "", at: "" }); }} aria-expanded={open === a.id} className="flex w-full items-center justify-between gap-3 p-4 text-left">
                <span><b className="text-peza-brown">{a.name || "Applicant"}</b><span className="block text-[12px] text-stone-500">Applied {a.submittedAt ? new Date(a.submittedAt).toLocaleDateString("en-GB") : ""}</span></span>
                <span className="rounded-full bg-peza-cream px-2.5 py-1 text-[12px] font-bold text-peza-brown">{APPLICATION_STATUSES[a.status as ApplicationStatus]?.label}</span>
              </button>
              {open === a.id && (
                <div className="border-t border-peza-cream-dark/70 p-4">
                  {a.coverLetter && <div className="mb-3 whitespace-pre-line rounded-xl bg-stone-50 p-3 text-[14px] text-stone-700"><p className="mb-1 text-[12px] font-bold uppercase text-stone-500">Cover letter</p>{a.coverLetter}</div>}
                  {cv.success && <div className="max-h-[480px] overflow-auto rounded-xl bg-stone-100 p-2"><CvDocument cv={cv.data} template="professional" /></div>}
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <Select value={form.status} onChange={(v) => setForm({ ...form, status: v })} options={EMPLOYER_SET_STATUSES.map((s) => [s, APPLICATION_STATUSES[s].label])} />
                    {form.status === "interview" && <input type="datetime-local" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} className={inputCls} aria-label="Interview date and time" />}
                    <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={1000} placeholder="Message to applicant (optional)" className={cx(inputCls, form.status !== "interview" && "sm:col-span-2")} />
                  </div>
                  <PrimaryButton className="mt-3" loading={upd.isPending} onClick={() => upd.mutate({ applicationId: a.id, status: form.status as never, note: form.note || undefined, interviewAt: form.at ? new Date(form.at).toISOString() : undefined })}>Update & notify</PrimaryButton>
                </div>
              )}
            </li>);
        })}</ul>
      )}
    </Page>
  );
}
