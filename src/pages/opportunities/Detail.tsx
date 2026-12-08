import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useLocation } from "react-router";
import { toast } from "sonner";
import { ArrowLeft, Bookmark, BookmarkCheck, Share2, Flag, MapPin, Clock, Briefcase, GraduationCap, ExternalLink, Mail, Phone, CheckCircle2, ShieldCheck, Info, FileText, X, Loader2, AlertTriangle, Building2 } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import {
  DEPARTMENTS, EDUCATION, EXPERIENCE, EMPLOYMENT_TYPES, FUNDING_TYPES, APPLICATION_STATUSES, REPORT_REASONS, REPORT_REASON_KEYS, categoryLabel, deadlineLabel, type Department,
} from "../../../shared/opportunities";
import { Page, OppCard, CardGrid, VerificationBadge, ScamNotice, Spinner, EmptyState, moneyText, placeText, cx, PrimaryButton, SecondaryButton, Select } from "@/components/opportunities/ui";

const fmtDate = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lusaka" }) : "—");

export default function Detail() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const { data: o, isLoading } = trpc.opps.bySlug.useQuery({ slug });
  const view = trpc.opps.view.useMutation();
  const [applyOpen, setApplyOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  useEffect(() => { if (o?.id && o.isLive) view.mutate({ id: o.id }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [o?.id]);
  useEffect(() => { if (o) document.title = `${o.title} · ${o.organisationName} | PEZA Opportunities`; }, [o]);

  const save = trpc.opps.toggleSave.useMutation({ onSuccess: (r) => { toast.success(r.saved ? "Saved" : "Removed from saved"); void utils.opps.bySlug.invalidate({ slug }); void utils.opps.saved.invalidate(); } });
  const track = trpc.opps.track.useMutation({ onSuccess: () => { toast.success("Added to My applications"); void utils.opps.bySlug.invalidate({ slug }); void utils.opps.myApplications.invalidate(); }, onError: (e) => toast.error(e.message) });
  const needLogin = () => navigate(`/login?redirect=${encodeURIComponent(location.pathname)}`);

  if (isLoading) return <Page><Spinner /></Page>;
  if (!o) return <Page><EmptyState icon={Building2} title="This listing isn't available" text="It may have been removed, or the link is wrong." action={<Link to="/opportunities" className="rounded-xl bg-peza-orange px-5 py-3 text-sm font-bold text-white">Browse opportunities</Link>} /></Page>;

  const dl = deadlineLabel(o.deadline);
  const money = moneyText(o);
  const dept = o.department as Department;
  const share = async () => {
    const url = window.location.href;
    try { if (navigator.share) await navigator.share({ title: o.title, text: `${o.title} at ${o.organisationName}`, url }); else { await navigator.clipboard.writeText(url); toast.success("Link copied"); } } catch { /* cancelled */ }
  };
  const app = o.application;

  return (
    <Page>
      <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(`/opportunities/${dept}`))} className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-peza-brown/80 hover:text-peza-brown"><ArrowLeft className="h-4 w-4" aria-hidden /> Back</button>

      {!o.isLive && (
        <div className="mb-3 flex items-start gap-2 rounded-2xl bg-stone-100 p-3 text-sm text-stone-700 ring-1 ring-stone-300" role="status">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{o.status === "pending_review" ? "Waiting for PEZA review: only you and PEZA staff can see this." : o.status === "draft" ? "Draft: only you can see this." : "This opportunity is closed and no longer accepting applications."}</span>
        </div>
      )}
      {o.reportsOpen > 0 && o.isLive && (
        <div className="mb-3 flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-[13px] text-amber-900 ring-1 ring-amber-600/20"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Someone has reported this listing and PEZA is checking it. Take extra care.</div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <article className="min-w-0">
          <header className="rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80 sm:p-6">
            <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-peza-orange">{DEPARTMENTS[dept]?.label} · {categoryLabel(dept, o.category)}</p>
            <h1 className="mt-1.5 text-[24px] font-extrabold leading-tight tracking-tight text-peza-brown sm:text-[30px]">{o.title}</h1>
            <p className="mt-1 text-[15px] text-stone-700">
              {o.employerSlug ? <Link to={`/opportunities/employer/${o.employerSlug}`} className="font-semibold underline-offset-2 hover:underline">{o.organisationName}</Link> : <span className="font-semibold">{o.organisationName}</span>}
            </p>
            <div className="mt-3 flex flex-wrap gap-2"><VerificationBadge v={o.verification} size="md" />{o.promoted && <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">Promoted (paid placement)</span>}</div>

            <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Fact icon={Briefcase} label={dept === "business" ? "Type" : dept === "learning" ? "Cost" : "Pay"} value={<span className={cx(money.tone === "green" ? "text-peza-green" : money.tone === "amber" ? "text-amber-700" : "text-stone-500")}>{money.text}</span>} />
              <Fact icon={MapPin} label="Where" value={placeText(o)} />
              <Fact icon={Clock} label="Deadline" value={<span className={cx(dl?.urgent && "text-rose-600")}>{o.deadline ? `${fmtDate(o.deadline)}${dl && !dl.closed ? ` · ${dl.text}` : ""}` : "Not stated"}</span>} />
              <Fact icon={GraduationCap} label="Education" value={o.educationLevel ? EDUCATION[o.educationLevel as keyof typeof EDUCATION]?.label : "Not stated"} />
            </dl>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[12px]">
              {o.employmentType && <span className="rounded-full bg-stone-50 px-2.5 py-1 ring-1 ring-stone-200">{EMPLOYMENT_TYPES[o.employmentType as keyof typeof EMPLOYMENT_TYPES]}</span>}
              {o.noExperienceOk ? <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 ring-1 ring-amber-600/15">No experience needed</span> : o.experienceLevel && <span className="rounded-full bg-stone-50 px-2.5 py-1 ring-1 ring-stone-200">{EXPERIENCE[o.experienceLevel as keyof typeof EXPERIENCE]}</span>}
            </div>
            {dept === "business" && o.fundingType && (
              <p className="mt-4 rounded-xl bg-peza-cream p-3 text-[13px] text-peza-brown"><b>{FUNDING_TYPES[o.fundingType as keyof typeof FUNDING_TYPES]?.label}:</b> {FUNDING_TYPES[o.fundingType as keyof typeof FUNDING_TYPES]?.note}</p>
            )}
            {dept === "learning" && o.costNote && <p className="mt-4 rounded-xl bg-peza-cream p-3 text-[13px] text-peza-brown"><b>About the cost:</b> {o.costNote}</p>}
          </header>

          <section className="mt-3 rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80 sm:p-6">
            <h2 className="text-[15px] font-extrabold text-peza-brown">About this opportunity</h2>
            <div className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-stone-700">{o.description}</div>
            {o.requirements.length > 0 && (<>
              <h2 className="mt-6 text-[15px] font-extrabold text-peza-brown">What they ask for</h2>
              <ul className="mt-2 space-y-2">{o.requirements.map((r, i) => <li key={i} className="flex gap-2 text-[15px] text-stone-700"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-peza-green" aria-hidden />{r}</li>)}</ul>
            </>)}
            {o.qualifications && (<><h2 className="mt-6 text-[15px] font-extrabold text-peza-brown">Qualifications</h2><p className="mt-2 whitespace-pre-line text-[15px] text-stone-700">{o.qualifications}</p></>)}
            <p className="mt-5 rounded-xl bg-stone-50 p-3 text-[13px] text-stone-600">Don't meet every point? Many employers still consider people who meet most of them. Read carefully and apply if it fits you.</p>
          </section>

          <section id="apply" className="mt-3 rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80 sm:p-6">
            <h2 className="text-[15px] font-extrabold text-peza-brown">How to apply</h2>
            <p className="mt-2 whitespace-pre-line text-[15px] text-stone-700">{o.howToApply}</p>
            {o.isLive ? (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {o.applyOnPeza && (!app || ["draft", "ready", "withdrawn"].includes(app.status) || app.channel !== "peza") && <PrimaryButton onClick={() => (isAuthenticated ? setApplyOpen(true) : needLogin())}><FileText className="h-5 w-5" aria-hidden /> Apply with my PEZA CV</PrimaryButton>}
                {o.applyUrl && <a href={o.applyUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-peza-brown px-5 text-[15px] font-bold text-white"><ExternalLink className="h-5 w-5" aria-hidden /> Open application page</a>}
                {o.applyEmail && <a href={`mailto:${o.applyEmail}?subject=${encodeURIComponent(`Application: ${o.title}`)}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-peza-cream-dark px-5 text-[15px] font-bold text-peza-brown"><Mail className="h-5 w-5" aria-hidden /> {o.applyEmail}</a>}
                {o.applyPhone && <a href={`tel:${o.applyPhone.replace(/\s/g, "")}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-peza-cream-dark px-5 text-[15px] font-bold text-peza-brown"><Phone className="h-5 w-5" aria-hidden /> {o.applyPhone}</a>}
              </div>
            ) : <p className="mt-3 text-sm font-semibold text-stone-500">Applications are closed.</p>}
            {o.linkStatus === "broken" && <p className="mt-2 text-[12px] text-amber-700">Our last check couldn't open the application link. PEZA has been told.</p>}

            {app ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 p-3 text-[14px] text-emerald-900 ring-1 ring-emerald-600/20">
                <span><b>{APPLICATION_STATUSES[app.status as keyof typeof APPLICATION_STATUSES]?.label}</b>{app.statusSource === "employer" ? " (updated by the employer)" : app.channel === "external" ? " (recorded by you)" : ""}</span>
                <Link to="/opportunities/applications" className="font-bold underline">My applications</Link>
              </div>
            ) : !o.applyOnPeza && o.isLive && (
              <div className="mt-4 rounded-xl bg-peza-cream/60 p-3">
                <p className="text-[13px] text-stone-700">Applying outside PEZA? Keep track of it here. PEZA can't see whether the employer received it.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button onClick={() => (isAuthenticated ? track.mutate({ id: o.id, status: "submitted" }) : needLogin())} disabled={track.isPending} className="min-h-10 rounded-lg bg-white px-3 text-[13px] font-bold text-peza-brown ring-1 ring-peza-cream-dark">I've applied</button>
                  <button onClick={() => (isAuthenticated ? track.mutate({ id: o.id, status: "ready" }) : needLogin())} disabled={track.isPending} className="min-h-10 rounded-lg bg-white px-3 text-[13px] font-bold text-peza-brown ring-1 ring-peza-cream-dark">I'll apply later</button>
                </div>
              </div>
            )}
          </section>
        </article>

        <aside className="space-y-3 lg:sticky lg:top-32 lg:self-start">
          <div className="grid grid-cols-3 gap-2">
            <ActionBtn onClick={() => (isAuthenticated ? save.mutate({ id: o.id }) : needLogin())} icon={o.saved ? BookmarkCheck : Bookmark} label={o.saved ? "Saved" : "Save"} active={o.saved} />
            <ActionBtn onClick={share} icon={Share2} label="Share" />
            <ActionBtn onClick={() => setReportOpen(true)} icon={Flag} label="Report" />
          </div>

          <section className="rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
            <h2 className="flex items-center gap-2 text-[14px] font-extrabold text-peza-brown"><ShieldCheck className="h-4 w-4" aria-hidden /> How PEZA checked this</h2>
            <dl className="mt-2 space-y-1.5 text-[13px]">
              <Row k="Status" v={<VerificationBadge v={o.verification} />} />
              {o.employerStatus === "verified" && <Row k="Employer verified" v={fmtDate(o.employerVerifiedAt)} />}
              <Row k="Source" v={o.sourceUrl ? <a href={o.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-peza-orange underline">{o.sourceName || "Original listing"}</a> : o.sourceType === "employer" ? "Posted by the employer on PEZA" : o.sourceName ?? "PEZA team"} />
              <Row k="Published" v={fmtDate(o.publishedAt)} />
              <Row k="Last checked" v={fmtDate(o.lastCheckedAt ?? o.reviewedAt ?? o.collectedAt)} />
            </dl>
            <p className="mt-3 text-[12px] text-stone-500">{o.verification === "unverified" ? "PEZA reviewed this listing for warning signs, but hasn't confirmed the employer's identity. Be careful and never pay a fee." : "Verification means PEZA checked who posted this. It is not a guarantee of a job."}</p>
          </section>

          {o.employerName && (
            <section className="rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80">
              <h2 className="text-[14px] font-extrabold text-peza-brown">About {o.employerName}</h2>
              {o.employerDescription && <p className="mt-1 line-clamp-4 text-[13px] text-stone-600">{o.employerDescription}</p>}
              <div className="mt-2 flex flex-wrap gap-3 text-[13px]">
                {o.employerSlug && <Link to={`/opportunities/employer/${o.employerSlug}`} className="font-bold text-peza-orange">All openings →</Link>}
                {o.employerWebsite && <a href={o.employerWebsite} target="_blank" rel="noopener noreferrer nofollow" className="font-bold text-peza-brown underline">Website</a>}
              </div>
            </section>
          )}
          <ScamNotice compact />
        </aside>
      </div>

      {o.similar.length > 0 && (<><h2 className="mb-3 mt-8 text-lg font-extrabold text-peza-brown">Similar opportunities</h2><CardGrid>{o.similar.map((s) => <OppCard key={s.id} o={s} />)}</CardGrid></>)}

      {applyOpen && <ApplyDialog id={o.id} title={o.title} org={o.organisationName} onClose={() => setApplyOpen(false)} onDone={() => { setApplyOpen(false); void utils.opps.bySlug.invalidate({ slug }); }} />}
      {reportOpen && <ReportDialog id={o.id} onClose={() => setReportOpen(false)} />}
    </Page>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof MapPin; label: string; value: React.ReactNode }) {
  return <div className="rounded-xl bg-peza-cream/60 p-3"><dt className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-stone-500"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</dt><dd className="mt-1 text-[14px] font-bold leading-snug text-peza-brown">{value}</dd></div>;
}
function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex items-start justify-between gap-3"><dt className="text-stone-500">{k}</dt><dd className="text-right text-stone-800">{v}</dd></div>;
}
function ActionBtn({ onClick, icon: Icon, label, active }: { onClick: () => void; icon: typeof Flag; label: string; active?: boolean }) {
  return <button onClick={onClick} aria-pressed={active} className={cx("flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl bg-white text-[12px] font-bold ring-1 ring-peza-cream-dark/80 hover:shadow-peza", active ? "text-peza-orange" : "text-peza-brown")}><Icon className="h-5 w-5" aria-hidden />{label}</button>;
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl animate-in slide-in-from-bottom duration-200 sm:max-w-lg sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-extrabold text-peza-brown">{title}</h2><button onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full hover:bg-stone-100"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

function ApplyDialog({ id, title, org, onClose, onDone }: { id: number; title: string; org: string; onClose: () => void; onDone: () => void }) {
  const { data: cvs, isLoading } = trpc.opps.cvs.useQuery();
  const [cvId, setCvId] = useState<string>("");
  const [letter, setLetter] = useState("");
  useEffect(() => { if (cvs?.[0] && !cvId) setCvId(String(cvs[0].id)); }, [cvs, cvId]);
  const draft = trpc.assistant.coverLetter.useMutation({ onSuccess: (r) => r.letter && setLetter(r.letter) });
  const apply = trpc.opps.submitApplication.useMutation({ onSuccess: () => { toast.success(`Application sent to ${org}`); onDone(); }, onError: (e) => toast.error(e.message) });
  return (
    <Dialog title="Apply with PEZA" onClose={onClose}>
      <p className="text-sm text-stone-600">{title} · {org}</p>
      {isLoading ? <div className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-peza-orange" /></div> : !cvs?.length ? (
        <div className="mt-4 rounded-2xl bg-peza-cream p-4 text-center">
          <p className="text-sm font-semibold text-peza-brown">You need a CV first. It takes about 10 minutes.</p>
          <Link to={`/opportunities/cv/new?return=${encodeURIComponent(window.location.pathname)}`} className="mt-3 inline-block rounded-xl bg-peza-orange px-5 py-3 text-sm font-bold text-white">Create my CV</Link>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div><p className="mb-1.5 text-[13px] font-bold text-peza-brown">Which CV?</p><Select value={cvId} onChange={setCvId} options={cvs.map((c) => [String(c.id), `${c.title}${c.fullName ? ` (${c.fullName})` : ""}`])} /></div>
          <div>
            <div className="mb-1.5 flex items-center justify-between"><p className="text-[13px] font-bold text-peza-brown">Cover letter (optional)</p>
              <button onClick={() => draft.mutate({ cvId: Number(cvId), opportunityId: id })} disabled={!cvId || draft.isPending} className="text-[13px] font-bold text-peza-orange disabled:opacity-50">{draft.isPending ? "Writing…" : "Draft one from my CV"}</button></div>
            <textarea value={letter} onChange={(e) => setLetter(e.target.value)} rows={8} maxLength={5000} className="w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[14px] outline-none focus:border-peza-orange" placeholder="A few lines on why you want this and what you bring." />
            <p className="mt-1 text-[12px] text-stone-500">The draft only uses what's in your CV. Read it and make it yours before sending.</p>
          </div>
          <p className="rounded-xl bg-stone-50 p-3 text-[12px] text-stone-600">{org} will see this CV and letter. Your phone and email are shared only as written in your CV.</p>
          <PrimaryButton className="w-full" loading={apply.isPending} disabled={!cvId} onClick={() => apply.mutate({ id, cvId: Number(cvId), coverLetter: letter.trim() || undefined })}>Send application</PrimaryButton>
        </div>
      )}
    </Dialog>
  );
}

function ReportDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const [reason, setReason] = useState<string>("");
  const [details, setDetails] = useState("");
  const report = trpc.opps.report.useMutation({ onSuccess: (r) => { toast.success(r.already ? "You've already reported this. Thank you." : "Thank you. The PEZA team will check this listing."); onClose(); }, onError: (e) => toast.error(e.message) });
  return (
    <Dialog title="Report this listing" onClose={onClose}>
      <p className="text-sm text-stone-600">Reports are private. The poster won't see who sent them.</p>
      <fieldset className="mt-3 space-y-1.5"><legend className="sr-only">Reason</legend>
        {REPORT_REASON_KEYS.map((k) => (
          <label key={k} className={cx("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-3", reason === k ? "border-peza-orange bg-orange-50" : "border-peza-cream-dark")}>
            <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} className="h-4 w-4 accent-peza-orange" /><span className="text-[14px] font-semibold text-stone-800">{REPORT_REASONS[k]}</span>
          </label>
        ))}
      </fieldset>
      <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} maxLength={1000} placeholder="What happened? (optional)" className="mt-3 w-full rounded-xl border-2 border-peza-cream-dark p-3 text-[14px] outline-none focus:border-peza-orange" />
      <div className="mt-4 flex gap-2"><SecondaryButton className="flex-1" onClick={onClose}>Cancel</SecondaryButton><PrimaryButton className="flex-[2]" disabled={!reason} loading={report.isPending} onClick={() => report.mutate({ id, reason: reason as never, details: details.trim() || undefined })}>Send report</PrimaryButton></div>
    </Dialog>
  );
}
