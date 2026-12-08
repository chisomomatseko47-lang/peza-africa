import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { ClipboardList, Bookmark, CalendarClock, ChevronDown, Trash2 } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { APPLICATION_STATUSES, SELF_STATUSES, deadlineLabel, type ApplicationStatus } from "../../../shared/opportunities";
import { Page, OppCard, CardGrid, EmptyState, Spinner, cx } from "@/components/opportunities/ui";
import { useSaveToggle } from "./useSave";

const TONE: Record<string, string> = {
  draft: "bg-stone-100 text-stone-700", ready: "bg-sky-50 text-sky-800", submitted: "bg-indigo-50 text-indigo-800", received: "bg-indigo-50 text-indigo-800", under_review: "bg-amber-50 text-amber-800",
  interview: "bg-violet-50 text-violet-800", offered: "bg-emerald-50 text-emerald-800", unsuccessful: "bg-rose-50 text-rose-800", withdrawn: "bg-stone-100 text-stone-500",
};
const when = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lusaka" });

export default function Applications() {
  const [tab, setTab] = useState<"applications" | "saved">("applications");
  const utils = trpc.useUtils();
  const { data: apps, isLoading } = trpc.opps.myApplications.useQuery();
  const { data: saved, isLoading: savedLoading } = trpc.opps.saved.useQuery();
  const { savedIds, toggle } = useSaveToggle();
  const [open, setOpen] = useState<number | null>(null);
  const track = trpc.opps.track.useMutation({ onSuccess: () => { toast.success("Updated"); void utils.opps.myApplications.invalidate(); }, onError: (e) => toast.error(e.message) });
  const remove = trpc.opps.removeTracking.useMutation({ onSuccess: () => { toast.success("Removed"); void utils.opps.myApplications.invalidate(); }, onError: (e) => toast.error(e.message) });
  const active = apps?.filter((a) => !["unsuccessful", "withdrawn"].includes(a.status)) ?? [];
  const interviews = apps?.filter((a) => a.status === "interview" && a.interviewAt && new Date(a.interviewAt) > new Date()) ?? [];

  return (
    <Page>
      <h1 className="text-[26px] font-extrabold tracking-tight text-peza-brown">My applications</h1>
      <p className="text-sm text-stone-500">Everything you've applied for or saved, in one place.</p>

      <div role="tablist" className="mt-4 inline-flex rounded-xl bg-white p-1 ring-1 ring-peza-cream-dark/80">
        {([["applications", `Applications${apps ? ` (${apps.length})` : ""}`], ["saved", `Saved${saved ? ` (${saved.length})` : ""}`]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("min-h-10 rounded-lg px-4 text-sm font-bold", tab === k ? "bg-peza-brown text-white" : "text-peza-brown/70")}>{l}</button>
        ))}
      </div>

      {tab === "applications" ? (
        isLoading ? <Spinner /> : !apps?.length ? (
          <div className="mt-4"><EmptyState icon={ClipboardList} title="No applications yet" text="When you apply through PEZA, or mark a listing as applied, it appears here so you never lose track." action={<Link to="/opportunities" className="rounded-xl bg-peza-orange px-5 py-3 text-sm font-bold text-white">Find opportunities</Link>} /></div>
        ) : (<>
          {interviews.length > 0 && (
            <div className="mt-4 rounded-2xl bg-violet-50 p-4 ring-1 ring-violet-600/20">
              <p className="flex items-center gap-2 font-extrabold text-violet-900"><CalendarClock className="h-5 w-5" aria-hidden /> Upcoming interviews</p>
              {interviews.map((a) => <p key={a.id} className="mt-1 text-sm text-violet-900">{a.title} · {a.organisationName}: <b>{new Date(a.interviewAt!).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lusaka" })}</b></p>)}
              <Link to="/opportunities/career" className="mt-2 inline-block text-sm font-bold text-violet-900 underline">Prepare for your interview</Link>
            </div>
          )}
          <p className="mt-4 text-[13px] text-stone-500">{active.length} active. Statuses marked <b>"from employer"</b> were set by the employer on PEZA. Others are what you recorded: PEZA can't confirm applications made outside PEZA.</p>
          <ul className="mt-3 space-y-2.5">
            {apps.map((a) => {
              const dl = deadlineLabel(a.deadline);
              return (
                <li key={a.id} className="rounded-2xl bg-white ring-1 ring-peza-cream-dark/80">
                  <div className="flex items-start gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <Link to={`/opportunities/o/${a.slug}`} className="text-[15px] font-bold text-peza-brown hover:underline">{a.title}</Link>
                      <p className="text-[13px] text-stone-600">{a.organisationName}{a.town ? ` · ${a.town}` : ""}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className={cx("rounded-full px-2.5 py-1 text-[12px] font-bold", TONE[a.status])}>{APPLICATION_STATUSES[a.status as ApplicationStatus]?.label}</span>
                        <span className="text-[12px] text-stone-500">{a.statusSource === "employer" ? "from employer" : a.channel === "peza" ? "sent via PEZA" : "recorded by you"} · {when(a.updatedAt)}</span>
                        {dl && !dl.closed && ["draft", "ready"].includes(a.status) && <span className={cx("text-[12px] font-semibold", dl.urgent ? "text-rose-600" : "text-stone-500")}>{dl.text}</span>}
                      </div>
                      {a.employerNote && <p className="mt-2 rounded-lg bg-stone-50 p-2 text-[13px] text-stone-700">Employer: {a.employerNote}</p>}
                    </div>
                    <button onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id} aria-label="Details and update" className="grid h-10 w-10 place-items-center rounded-full hover:bg-peza-cream"><ChevronDown className={cx("h-5 w-5 text-peza-brown transition", open === a.id && "rotate-180")} /></button>
                  </div>
                  {open === a.id && (
                    <div className="border-t border-peza-cream-dark/70 px-4 pb-4 pt-3">
                      <ol className="space-y-1.5 border-l-2 border-peza-cream-dark pl-3">
                        {a.events.map((e, i) => <li key={i} className="text-[13px] text-stone-700"><b>{APPLICATION_STATUSES[e.status as ApplicationStatus]?.label}</b> <span className="text-stone-500">· {e.source === "employer" ? "employer" : "you"} · {when(e.createdAt)}</span>{e.note && <span className="block text-stone-500">{e.note}</span>}</li>)}
                      </ol>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {a.channel === "external" ? (<>
                          <label className="text-[13px] font-semibold text-peza-brown">Update:
                            <select value={a.status} onChange={(e) => track.mutate({ id: a.oppId, status: e.target.value as (typeof SELF_STATUSES)[number] })} className="ml-2 h-10 rounded-lg border border-peza-cream-dark bg-white px-2">
                              {SELF_STATUSES.map((s) => <option key={s} value={s}>{APPLICATION_STATUSES[s].label}</option>)}
                            </select>
                          </label>
                          <button onClick={() => remove.mutate({ applicationId: a.id })} className="inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-[13px] font-bold text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" aria-hidden /> Remove</button>
                        </>) : a.status !== "withdrawn" && !["offered", "unsuccessful"].includes(a.status) && (
                          <button onClick={() => { if (confirm("Withdraw this application? The employer will see it as withdrawn.")) track.mutate({ id: a.oppId, status: "withdrawn" }); }} className="min-h-10 rounded-lg px-3 text-[13px] font-bold text-rose-600 hover:bg-rose-50">Withdraw application</button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>)
      ) : savedLoading ? <Spinner /> : !saved?.length ? (
        <div className="mt-4"><EmptyState icon={Bookmark} title="Nothing saved yet" text="Tap the bookmark on any opportunity to keep it here. We'll remind you before saved deadlines." action={<Link to="/opportunities" className="rounded-xl bg-peza-orange px-5 py-3 text-sm font-bold text-white">Browse opportunities</Link>} /></div>
      ) : (
        <div className="mt-4"><CardGrid>{saved.map((o) => <div key={o.id} className={cx(o.status !== "published" && "opacity-60")}><OppCard o={o} saved={savedIds.has(o.id)} onSave={() => toggle(o.id)} />{o.status !== "published" && <p className="mt-1 text-center text-[12px] text-stone-500">No longer open</p>}</div>)}</CardGrid></div>
      )}
    </Page>
  );
}
