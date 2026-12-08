import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Briefcase, Building2, Flag, ShieldCheck, Clock, Link2Off, AlertTriangle, Check, X, Trash2, Pause, Pencil, ExternalLink, FileText, Play, Plus, Users, Send, Bot } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { DEPARTMENTS, DEPARTMENT_KEYS, REPORT_REASONS, EMPLOYER_KINDS, categoryLabel, type Department } from "../../../shared/opportunities";
import { ListingForm, fromRow, toInput, blankListing, errorText, type ListingDraft } from "@/components/opportunities/ListingForm";
import { Badge, Button, Card, Confirm, Field, PageHeader, Pager, Panel, SearchBox, Stat, Table, Tabs, Toolbar } from "./ui";
import { ago, cx, useDebounced, when } from "./format";

const OPP_BADGE: Record<string, string> = { pending_review: "pending", published: "live", paused: "hidden", closed: "cancelled", expired: "cancelled", draft: "customer", rejected: "rejected", removed: "rejected" };
const OPP_LABEL: Record<string, string> = { pending_review: "Waiting", published: "Live", paused: "Paused", closed: "Closed", expired: "Expired", draft: "Draft", rejected: "Rejected", removed: "Removed" };
const VER_LABEL: Record<string, string> = { employer_verified: "Verified employer", source_checked: "Source checked", unverified: "Unverified" };
const SEV: Record<string, string> = { high: "text-rose-700", medium: "text-amber-700", low: "text-stone-500" };

// ── Overview ────────────────────────────────────────────────────────────────
export function OppOverview() {
  const { data } = trpc.oppAdmin.overview.useQuery();
  if (!data) return <p className="text-sm text-stone-400">Loading…</p>;
  const { k } = data;
  return (
    <div>
      <PageHeader title="Opportunities" subtitle="Live numbers from PEZA. Interviews and offers count only what employers reported, never guesses." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Live listings" value={k.live} icon={Briefcase} tone="emerald" hint={`${k.expiringSoon} closing within 7 days`} />
        <Stat label="Waiting for review" value={k.pending} icon={Clock} tone="amber" />
        <Stat label="Open reports" value={k.openReports} icon={Flag} tone="rose" />
        <Stat label="Employers" value={k.employers} icon={Building2} tone="sky" hint={`${k.verifiedEmployers} verified · ${k.pendingEmployers} pending`} />
        <Stat label="Job seekers with profiles" value={k.seekers} icon={Users} hint={`${k.users} PEZA accounts`} />
        <Stat label="Applications tracked" value={k.applications} icon={Send} hint={`${k.pezaApplications} sent through PEZA`} />
        <Stat label="Interviews (employer-reported)" value={k.interviewsReported} icon={ShieldCheck} tone="violet" hint={`${k.offersReported} offers reported`} />
        <Stat label="Broken apply links" value={k.brokenLinks} icon={Link2Off} tone={k.brokenLinks ? "rose" : "stone"} hint={k.automationFailures ? `${k.automationFailures} automation failures this week` : "Automation healthy"} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Coverage by province" pad={false}>
          <Table head={["Province", "Live listings", "Seekers"]}>{data.byProvince.map((p) => <tr key={p.province}><td className="px-4 py-2.5">{p.province}</td><td className={cx("px-4 py-2.5 tabular-nums", p.live === 0 && "font-semibold text-rose-700")}>{p.live}</td><td className="px-4 py-2.5 tabular-nums">{p.seekers}</td></tr>)}</Table>
        </Card>
        <div className="space-y-4">
          <Card title="Live by department"><ul className="space-y-1.5 text-sm">{DEPARTMENT_KEYS.map((d) => <li key={d} className="flex justify-between"><span>{DEPARTMENTS[d].label}</span><span className="tabular-nums font-medium">{data.byDept.find((x) => x.department === d)?.n ?? 0}</span></li>)}</ul></Card>
          <Card title="Most viewed categories"><ul className="space-y-1.5 text-sm">{data.byCategory.slice(0, 10).map((c) => <li key={c.department + c.category} className="flex justify-between gap-2"><span className="truncate">{categoryLabel(c.department as Department, c.category)} <span className="text-stone-400">· {DEPARTMENTS[c.department as Department]?.label}</span></span><span className="tabular-nums">{c.views} views · {c.live} live</span></li>)}{!data.byCategory.length && <li className="text-stone-400">No data yet</li>}</ul></Card>
          <Card title="Education asked for (live)"><ul className="space-y-1.5 text-sm">{data.byEducation.map((e) => <li key={e.level} className="flex justify-between"><span>{e.level.replace(/_/g, " ")}</span><span className="tabular-nums">{e.n}</span></li>)}{!data.byEducation.length && <li className="text-stone-400">No data yet</li>}</ul></Card>
          <Card title="Notifications sent (30 days)"><ul className="space-y-1.5 text-sm">{data.notices.map((n) => <li key={n.channel} className="flex justify-between"><span className="capitalize">{n.channel.replace("_", " ")}</span><span className="tabular-nums">{n.n}</span></li>)}{!data.notices.length && <li className="text-stone-400">None yet</li>}</ul></Card>
          {data.repeatOffenders.length > 0 && <Card title="Employers with repeated reports (90 days)"><ul className="space-y-1.5 text-sm">{data.repeatOffenders.map((r) => <li key={r.id} className="flex justify-between"><span>{r.name} <Badge status={r.status} /></span><span className="tabular-nums text-rose-700">{r.reports} reports</span></li>)}</ul></Card>}
        </div>
      </div>
    </div>
  );
}

// ── Listing moderation ──────────────────────────────────────────────────────
type LStatus = "pending_review" | "flagged" | "broken" | "published" | "paused" | "rejected" | "removed" | "expired" | "all";
export function OppListings() {
  const [status, setStatus] = useState<LStatus>("pending_review");
  const [dept, setDept] = useState<Department | "">("");
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [mode, setMode] = useState<"view" | "edit" | "create">("view");
  useEffect(() => setOffset(0), [status, dept, dq]);
  const { data: badges } = trpc.oppAdmin.badges.useQuery();
  const { data, isLoading } = trpc.oppAdmin.listings.useQuery({ status, department: dept || undefined, q: dq || undefined, offset, limit: 50 });
  return (
    <div>
      <PageHeader title="Listings" subtitle="Every listing that isn't from a verified employer with zero warnings waits here. A person decides; automation only flags." actions={<Button tone="primary" icon={Plus} onClick={() => { setMode("create"); setOpen(-1); }}>Add from a source</Button>} />
      <Toolbar>
        <Tabs value={status} onChange={setStatus} options={[{ value: "pending_review", label: "Waiting", count: badges?.listings }, { value: "flagged", label: "Has warnings" }, { value: "broken", label: "Broken links" }, { value: "published", label: "Live" }, { value: "paused", label: "Paused" }, { value: "rejected", label: "Rejected" }, { value: "removed", label: "Removed" }, { value: "expired", label: "Expired" }, { value: "all", label: "All" }]} />
        <select value={dept} onChange={(e) => setDept(e.target.value as Department | "")} className="h-9 rounded-lg border border-stone-200 bg-white px-2 text-sm" aria-label="Department"><option value="">All departments</option>{DEPARTMENT_KEYS.map((d) => <option key={d} value={d}>{DEPARTMENTS[d].label}</option>)}</select>
        <SearchBox value={q} onChange={setQ} placeholder="Title or organisation" />
      </Toolbar>
      <Table loading={isLoading} empty={!data?.items.length} head={["Listing", "Poster", "Warnings", "Status", "Added"]}>
        {data?.items.map((o) => (
          <tr key={o.id} onClick={() => { setMode("view"); setOpen(o.id); }} className="cursor-pointer hover:bg-stone-50/80">
            <td className="max-w-[340px] px-4 py-3"><p className="truncate font-medium text-stone-900">{o.title}</p><p className="text-xs text-stone-500">{DEPARTMENTS[o.department as Department]?.label} · {categoryLabel(o.department as Department, o.category)}{o.deadline && ` · closes ${o.deadline}`}</p></td>
            <td className="px-4 py-3"><p className="text-stone-700">{o.organisationName}</p><p className="text-xs text-stone-500">{o.employerStatus ? `Employer: ${o.employerStatus}` : o.sourceType}</p></td>
            <td className="px-4 py-3">{o.riskScore > 0 ? <span className={cx("flex items-center gap-1 text-xs font-medium", o.riskScore >= 40 ? "text-rose-700" : "text-amber-700")}><AlertTriangle className="h-3.5 w-3.5" />{o.riskFlags.length} · score {o.riskScore}</span> : <span className="text-xs text-stone-400">None</span>}{o.reports > 0 && <p className="text-xs text-rose-700">{o.reports} open reports</p>}{o.linkStatus === "broken" && <p className="text-xs text-rose-700">Link broken</p>}{o.duplicateOf && <p className="text-xs text-amber-700">Possible duplicate</p>}</td>
            <td className="px-4 py-3"><div className="flex flex-col items-start gap-1"><Badge status={OPP_BADGE[o.status] ?? "customer"} label={OPP_LABEL[o.status]} /><span className="text-[11px] text-stone-500">{VER_LABEL[o.verification]}</span></div></td>
            <td className="px-4 py-3 text-xs text-stone-500">{ago(o.createdAt)}</td>
          </tr>
        ))}
      </Table>
      {data && data.total > 50 && <Pager offset={offset} limit={50} total={data.total} onChange={setOffset} />}
      {open !== null && <ListingPanel id={open} mode={mode} setMode={setMode} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ListingPanel({ id, mode, setMode, onClose }: { id: number; mode: "view" | "edit" | "create"; setMode: (m: "view" | "edit" | "create") => void; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data } = trpc.oppAdmin.listing.useQuery({ id }, { enabled: id > 0 });
  const { data: editable } = trpc.employer.listing.useQuery({ id }, { enabled: id > 0 && mode === "edit" });
  const [draft, setDraft] = useState<ListingDraft>(blankListing());
  const [org, setOrg] = useState("");
  const [decision, setDecision] = useState<"approve" | "reject" | "remove" | "pause" | null>(null);
  const [sourceChecked, setSourceChecked] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => { if (editable) setDraft(fromRow(editable)); }, [editable]);
  const done = () => { void utils.oppAdmin.invalidate(); };
  const review = trpc.oppAdmin.review.useMutation({ onSuccess: (r) => { toast.success(`Listing ${OPP_LABEL[r.status]?.toLowerCase() ?? r.status}`); setDecision(null); setNote(""); done(); }, onError: (e) => toast.error(e.message) });
  const edit = trpc.oppAdmin.edit.useMutation({ onSuccess: () => { toast.success("Saved. Status unchanged."); setMode("view"); done(); } });
  const create = trpc.oppAdmin.create.useMutation({ onSuccess: () => { toast.success("Added to the review queue"); done(); onClose(); } });
  const l = data?.listing as Record<string, unknown> | undefined;
  const flags = (l?.risk_flags as { code: string; severity: string; message: string }[] | undefined) ?? [];
  const status = String(l?.status ?? "");

  if (mode === "create") return (
    <Panel open onClose={onClose} title="Add a listing from a permitted source" subtitle="Only from sources PEZA may use: the employer's own site, a partner, or a licensed feed. Add the link so reviewers can check it.">
      <label className="mb-4 block text-sm"><span className="font-medium text-stone-700">Organisation name</span><input value={org} onChange={(e) => setOrg(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-stone-200 px-3" /></label>
      <ListingForm value={draft} onChange={setDraft} showSource busy={create.isPending} error={errorText(create.error)} submitLabel="Add to queue" onSubmit={() => create.mutate({ listing: toInput(draft), organisationName: org })} />
    </Panel>
  );
  if (mode === "edit") return (
    <Panel open onClose={() => setMode("view")} title="Edit listing" subtitle="Fix wrong details. The status doesn't change and the edit is logged.">
      {!editable ? <p className="text-sm text-stone-400">Loading…</p> : <ListingForm value={draft} onChange={setDraft} showSource busy={edit.isPending} error={errorText(edit.error)} submitLabel="Save changes" onSubmit={() => edit.mutate({ id, listing: toInput(draft) })} />}
    </Panel>
  );
  return (
    <Panel open onClose={onClose} title={String(l?.title ?? "Listing")} subtitle={l && <span>{String(l.organisation_name)} · {DEPARTMENTS[l.department as Department]?.label} · {VER_LABEL[String(l.verification)]}</span>}
      footer={l && <>
        <a href={`/opportunities/o/${l.slug}`} target="_blank" rel="noreferrer"><Button icon={ExternalLink}>Open</Button></a>
        <Button icon={Pencil} onClick={() => setMode("edit")}>Edit</Button>
        {status !== "published" && status !== "removed" && <Button tone="success" icon={Check} onClick={() => setDecision("approve")}>Approve</Button>}
        {status === "pending_review" && <Button icon={X} onClick={() => setDecision("reject")}>Reject</Button>}
        {status === "published" && <Button icon={Pause} onClick={() => setDecision("pause")}>Pause</Button>}
        {status !== "removed" && <Button tone="danger" icon={Trash2} onClick={() => setDecision("remove")}>Remove</Button>}
      </>}>
      {!data || !l ? <p className="text-sm text-stone-400">Loading…</p> : (
        <div className="space-y-5 text-sm">
          {decision && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
              <p className="font-semibold text-stone-900">{{ approve: "Approve and publish", reject: "Reject", remove: "Remove from PEZA", pause: "Pause" }[decision]}</p>
              {decision === "approve" && !l.employer_id && <label className="mt-2 flex items-start gap-2"><input type="checkbox" checked={sourceChecked} onChange={(e) => setSourceChecked(e.target.checked)} className="mt-1" /><span>I checked this against the original source <span className="text-stone-500">(shows "Source checked"; say what you checked below)</span></span></label>}
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} placeholder={decision === "approve" ? (sourceChecked ? "How you checked, e.g. 'Matches vacancy on employer website, 3 Dec'" : "Note (optional)") : "Reason: the poster will see this"} className="mt-2 w-full rounded-lg border border-stone-200 p-2.5" />
              <div className="mt-2 flex justify-end gap-2"><Button tone="ghost" onClick={() => setDecision(null)}>Cancel</Button><Button tone={decision === "approve" ? "success" : "danger"} loading={review.isPending} onClick={() => review.mutate({ id, decision, sourceChecked: decision === "approve" && sourceChecked, note: note.trim() || undefined })}>Confirm</Button></div>
            </div>
          )}
          {flags.length > 0 && <div className="rounded-xl bg-amber-50 p-3"><p className="mb-1 font-semibold text-amber-900">Automatic warnings (score {String(l.risk_score)})</p><ul className="space-y-1">{flags.map((f) => <li key={f.code} className={SEV[f.severity]}>• {f.message}</li>)}</ul></div>}
          {data.similar.length > 0 && <div className="rounded-xl bg-sky-50 p-3"><p className="mb-1 font-semibold text-sky-900">Possible duplicates</p><ul>{data.similar.map((s) => <li key={s.id}><a href={`/opportunities/o/${s.slug}`} target="_blank" rel="noreferrer" className="underline">{s.title}</a> · {s.organisationName} · {OPP_LABEL[s.status]}</li>)}</ul></div>}
          {data.reports.length > 0 && <div className="rounded-xl bg-rose-50 p-3"><p className="mb-1 font-semibold text-rose-900">Reports</p><ul className="space-y-1">{data.reports.map((r) => <li key={r.id}>{REPORT_REASONS[r.reason as keyof typeof REPORT_REASONS] ?? r.reason} · {r.status} · {ago(r.createdAt)}{r.details && <span className="block text-stone-600">"{r.details}"</span>}</li>)}</ul></div>}
          <dl className="grid grid-cols-2 gap-x-4">
            <Field label="Status"><Badge status={OPP_BADGE[status] ?? "customer"} label={OPP_LABEL[status]} /></Field>
            <Field label="Employer">{l.employerName ? `${l.employerName} (${l.employerStatus})` : "No employer account"}</Field>
            <Field label="Posted by">{[l.posterName, l.posterEmail, l.posterPhone].filter(Boolean).join(" · ")}</Field>
            <Field label="Source">{l.source_url ? <a href={String(l.source_url)} target="_blank" rel="noreferrer noopener" className="underline">{String(l.source_name || l.source_url)}</a> : String(l.source_type)}</Field>
            <Field label="Location">{[l.town, l.province].filter(Boolean).join(", ") || (l.nationwide ? "Nationwide" : l.work_mode === "remote" ? "Remote" : "")}</Field>
            <Field label="Deadline">{l.deadline ? String(l.deadline) : "None"}</Field>
            <Field label="Apply">{[l.apply_on_peza && "On PEZA", l.apply_url, l.apply_email, l.apply_phone].filter(Boolean).join(" · ")}</Field>
            <Field label="Link check">{l.link_status ? `${l.link_status}${l.link_checked_at ? `, ${ago(l.link_checked_at as string)}` : ""}` : "Not checked"}</Field>
          </dl>
          <div><p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-stone-400">Description</p><p className="whitespace-pre-line text-stone-800">{String(l.description ?? "")}</p></div>
          {String(l.how_to_apply ?? "") && <div><p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-stone-400">How to apply</p><p className="whitespace-pre-line text-stone-800">{String(l.how_to_apply)}</p></div>}
          <div><p className="mb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-stone-400">History</p><ol className="space-y-1.5 border-l border-stone-200 pl-3">{data.history.map((h, i) => <li key={i}><span className="font-medium">{h.action.replace(/_/g, " ")}</span> · {h.actor ?? "Poster"} · <span className="text-stone-500">{when(h.createdAt)}</span>{h.note && <span className="block text-stone-600">{h.note}</span>}</li>)}</ol></div>
        </div>
      )}
    </Panel>
  );
}

// ── Employers ───────────────────────────────────────────────────────────────
type EStatus = "pending" | "verified" | "unverified" | "rejected" | "suspended" | "all";
export function OppEmployers() {
  const [status, setStatus] = useState<EStatus>("pending");
  const [q, setQ] = useState(""); const dq = useDebounced(q);
  const [open, setOpen] = useState<number | null>(null);
  const { data: badges } = trpc.oppAdmin.badges.useQuery();
  const { data, isLoading } = trpc.oppAdmin.employers.useQuery({ status, q: dq || undefined });
  return (
    <div>
      <PageHeader title="Employers" subtitle="Verify that the organisation exists and that the person may post for it. Badges are never sold." />
      <Toolbar>
        <Tabs value={status} onChange={setStatus} options={[{ value: "pending", label: "Waiting", count: badges?.employers }, { value: "verified", label: "Verified" }, { value: "unverified", label: "Unverified" }, { value: "rejected", label: "Rejected" }, { value: "suspended", label: "Suspended" }, { value: "all", label: "All" }]} />
        <SearchBox value={q} onChange={setQ} placeholder="Name or owner email" />
      </Toolbar>
      <Table loading={isLoading} empty={!data?.length} head={["Employer", "Owner", "Live", "Reports", "Status", "Updated"]}>
        {data?.map((e) => (
          <tr key={e.id} onClick={() => setOpen(e.id)} className="cursor-pointer hover:bg-stone-50/80">
            <td className="px-4 py-3"><p className="font-medium text-stone-900">{e.name}</p><p className="text-xs text-stone-500">{EMPLOYER_KINDS[e.kind as keyof typeof EMPLOYER_KINDS]}{e.town && ` · ${e.town}`}</p></td>
            <td className="px-4 py-3"><p className="text-stone-700">{e.ownerName}</p><p className="text-xs text-stone-500">{e.ownerEmail}</p></td>
            <td className="px-4 py-3 tabular-nums">{e.live}</td>
            <td className={cx("px-4 py-3 tabular-nums", e.reports > 0 && "text-rose-700")}>{e.reports}</td>
            <td className="px-4 py-3"><Badge status={e.status === "verified" ? "approved" : e.status === "unverified" ? "customer" : e.status} label={e.status.charAt(0).toUpperCase() + e.status.slice(1)} /></td>
            <td className="px-4 py-3 text-xs text-stone-500">{ago(e.createdAt)}</td>
          </tr>
        ))}
      </Table>
      {open !== null && <EmployerPanel id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function EmployerPanel({ id, onClose }: { id: number; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data } = trpc.oppAdmin.employerDetail.useQuery({ id });
  const [d, setD] = useState<"verify" | "reject" | "suspend" | "reinstate" | null>(null);
  const review = trpc.oppAdmin.reviewEmployer.useMutation({ onSuccess: (r) => { toast.success(`Employer ${r.status}`); setD(null); void utils.oppAdmin.invalidate(); }, onError: (e) => toast.error(e.message) });
  const doc = trpc.oppAdmin.documentUrl.useMutation({ onSuccess: (r) => { if (r.url) window.open(r.url, "_blank", "noopener"); else toast.error("Storage isn't configured, so the document can't be opened"); }, onError: (e) => toast.error(e.message) });
  const e = data?.employer as Record<string, string | null> | undefined;
  const st = e?.verification_status;
  return (
    <Panel open onClose={onClose} title={e?.name ?? "Employer"} subtitle={e && `${EMPLOYER_KINDS[e.kind as keyof typeof EMPLOYER_KINDS] ?? e.kind} · ${st}`}
      footer={e && <>
        {st !== "verified" && st !== "suspended" && <Button tone="success" icon={ShieldCheck} onClick={() => setD("verify")}>Verify</Button>}
        {st === "pending" && <Button icon={X} onClick={() => setD("reject")}>Reject</Button>}
        {st !== "suspended" ? <Button tone="danger" icon={Pause} onClick={() => setD("suspend")}>Suspend</Button> : <Button icon={Play} onClick={() => setD("reinstate")}>Reinstate</Button>}
      </>}>
      {!data || !e ? <p className="text-sm text-stone-400">Loading…</p> : (
        <div className="space-y-5 text-sm">
          <dl className="grid grid-cols-2 gap-x-4">
            <Field label="Owner">{[e.ownerName, e.ownerEmail, e.ownerPhone].filter(Boolean).join(" · ")}</Field>
            <Field label="Sector">{e.sector}</Field>
            <Field label="Location">{[e.town, e.province].filter(Boolean).join(", ")}</Field>
            <Field label="Website">{e.website && <a href={e.website} target="_blank" rel="noreferrer noopener" className="underline">{e.website}</a>}</Field>
            <Field label="Email">{e.email}</Field>
            <Field label="Phone">{e.phone}</Field>
          </dl>
          {e.status_note && <p className="rounded-lg bg-stone-100 p-3">Last note: {e.status_note}</p>}
          <div>
            <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-stone-400">Verification requests</p>
            {!data.submissions.length && <p className="text-stone-500">None submitted.</p>}
            <ul className="space-y-3">{data.submissions.map((s) => (
              <li key={s.id} className="rounded-xl border border-stone-200 p-3">
                <div className="flex justify-between"><Badge status={s.status} /><span className="text-xs text-stone-500">{when(s.createdAt)}</span></div>
                <dl className="mt-1 grid grid-cols-2 gap-x-4">
                  <Field label="Registration no.">{s.registrationNumber}</Field><Field label="TPIN">{s.tpin}</Field>
                  <Field label="Contact">{`${s.contactName}, ${s.contactRole}`}</Field><Field label="Contact phone / email">{[s.contactPhone, s.contactEmail].filter(Boolean).join(" · ")}</Field>
                </dl>
                <p className="mt-1 text-stone-700">"{s.authorityStatement}"</p>
                {s.documents > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{Array.from({ length: s.documents }, (_, i) => <Button key={i} size="sm" icon={FileText} loading={doc.isPending && doc.variables?.verificationId === s.id && doc.variables.index === i} onClick={() => doc.mutate({ verificationId: s.id, index: i })}>Document {i + 1}</Button>)}</div>}
                {s.reviewNote && <p className="mt-1 text-xs text-stone-500">Review: {s.reviewNote}</p>}
              </li>))}</ul>
            <p className="mt-2 text-xs text-stone-500">Documents open through a 10-minute private link. Each view is recorded in the activity log. Check PACRA records independently before verifying.</p>
          </div>
        </div>
      )}
      <Confirm open={!!d} onClose={() => setD(null)} loading={review.isPending} confirmLabel="Confirm" tone={d === "verify" || d === "reinstate" ? "success" : "danger"} note={d === "verify" ? "optional" : "required"}
        title={{ verify: "Verify this employer?", reject: "Reject verification?", suspend: "Suspend this employer?", reinstate: "Reinstate this employer?" }[d ?? "verify"]}
        text={{ verify: "Their listings get the Verified employer badge and new listings without warnings go live without review.", reject: "They stay unverified and can try again.", suspend: "All their live and pending listings are paused and they can't post.", reinstate: "They return to unverified. Paused listings stay paused." }[d ?? "verify"]}
        onConfirm={(note) => d && review.mutate({ id, decision: d, note: note || undefined })} />
    </Panel>
  );
}

// ── Reports ─────────────────────────────────────────────────────────────────
export function OppReports() {
  const [status, setStatus] = useState<"active" | "resolved" | "dismissed" | "all">("active");
  const [act, setAct] = useState<{ id: number; action: "resolve" | "dismiss"; remove: boolean } | null>(null);
  const utils = trpc.useUtils();
  const { data: badges } = trpc.oppAdmin.badges.useQuery();
  const { data, isLoading } = trpc.oppAdmin.reports.useQuery({ status });
  const handle = trpc.oppAdmin.handleReport.useMutation({ onSuccess: (r) => { toast.success(`Report ${r.status}`); setAct(null); void utils.oppAdmin.invalidate(); }, onError: (e) => toast.error(e.message) });
  return (
    <div>
      <PageHeader title="Reports" subtitle="People flag listings they think are fake, charge fees, or are wrong. Three open reports send a listing back to review automatically." />
      <Toolbar><Tabs value={status} onChange={setStatus} options={[{ value: "active", label: "Open", count: badges?.reports }, { value: "resolved", label: "Resolved" }, { value: "dismissed", label: "Dismissed" }, { value: "all", label: "All" }]} /></Toolbar>
      <Table loading={isLoading} empty={!data?.length} head={["Listing", "Reason", "Reporter", "Status", ""]}>
        {data?.map((r) => (
          <tr key={r.id}>
            <td className="max-w-[300px] px-4 py-3"><a href={`/opportunities/o/${r.slug}`} target="_blank" rel="noreferrer" className="font-medium text-stone-900 hover:underline">{r.title}</a><p className="text-xs text-stone-500">{r.organisationName} · {OPP_LABEL[r.oppStatus]} · {r.sameListing} reports total</p></td>
            <td className="max-w-[260px] px-4 py-3"><p className="font-medium">{REPORT_REASONS[r.reason as keyof typeof REPORT_REASONS] ?? r.reason}</p>{r.details && <p className="text-xs text-stone-600">"{r.details}"</p>}{r.resolution && <p className="text-xs text-emerald-700">Outcome: {r.resolution}</p>}</td>
            <td className="px-4 py-3 text-xs text-stone-600">{r.reporter ?? "Anonymous"}<br />{ago(r.createdAt)}</td>
            <td className="px-4 py-3"><Badge status={r.status === "open" ? "pending" : r.status === "investigating" ? "processing" : r.status === "resolved" ? "approved" : "hidden"} label={r.status} /></td>
            <td className="px-4 py-3"><div className="flex justify-end gap-1.5">
              {r.status === "open" && <Button size="sm" onClick={() => handle.mutate({ id: r.id, action: "investigate" })}>Investigating</Button>}
              {["open", "investigating"].includes(r.status) && <><Button size="sm" tone="danger" icon={Trash2} onClick={() => setAct({ id: r.id, action: "resolve", remove: true })}>Remove listing</Button><Button size="sm" icon={Check} onClick={() => setAct({ id: r.id, action: "resolve", remove: false })}>Resolve</Button><Button size="sm" tone="ghost" onClick={() => setAct({ id: r.id, action: "dismiss", remove: false })}>Dismiss</Button></>}
            </div></td>
          </tr>
        ))}
      </Table>
      <Confirm open={!!act} onClose={() => setAct(null)} loading={handle.isPending} note="required" tone={act?.remove ? "danger" : "primary"} confirmLabel="Confirm"
        title={act?.remove ? "Remove the listing and close all its reports?" : act?.action === "dismiss" ? "Dismiss this report?" : "Resolve this report?"}
        text={act?.remove ? "The listing is taken off PEZA and the poster sees your reason." : "Write what you found. This is kept in the listing's history."}
        onConfirm={(note) => act && handle.mutate({ id: act.id, action: act.action, resolution: note, removeListing: act.remove })} />
    </div>
  );
}

// ── Sources, automation, plans ──────────────────────────────────────────────
export function OppAutomation() {
  const utils = trpc.useUtils();
  const { data: sources } = trpc.oppAdmin.sources.useQuery();
  const { data: runs } = trpc.oppAdmin.runs.useQuery();
  const { data: plans } = trpc.oppAdmin.plans.useQuery();
  const [src, setSrc] = useState<{ id?: number; name: string; kind: "manual" | "partner" | "feed" | "api"; url: string; termsNote: string; approved: boolean; active: boolean } | null>(null);
  const [plan, setPlan] = useState<{ id?: number; code: string; name: string; description: string; price: string; billingPeriod: string; features: string; active: boolean } | null>(null);
  const [imp, setImp] = useState<{ sourceId: number; json: string } | null>(null);
  const run = trpc.oppAdmin.runJob.useMutation({ onSuccess: (r) => { toast.success(`Done: ${JSON.stringify(r).slice(0, 140)}`); void utils.oppAdmin.runs.invalidate(); }, onError: (e) => toast.error(e.message) });
  const saveSrc = trpc.oppAdmin.saveSource.useMutation({ onSuccess: () => { toast.success("Source saved"); setSrc(null); void utils.oppAdmin.sources.invalidate(); }, onError: (e) => toast.error(e.message) });
  const savePlan = trpc.oppAdmin.savePlan.useMutation({ onSuccess: () => { toast.success("Plan saved"); setPlan(null); void utils.oppAdmin.plans.invalidate(); }, onError: (e) => toast.error(e.message) });
  const doImport = trpc.oppAdmin.import.useMutation({ onSuccess: (r) => { const ok = r.results.filter((x) => x.ok).length; toast.success(`${ok} queued for review, ${r.results.length - ok} invalid`); if (ok === r.results.length) setImp(null); void utils.oppAdmin.invalidate(); }, onError: (e) => toast.error(e.message) });
  const parsedImport = (() => { try { const v = JSON.parse(imp?.json ?? ""); return Array.isArray(v) ? v : null; } catch { return null; } })();
  const inp = "h-10 w-full rounded-lg border border-stone-200 px-3 text-sm";
  return (
    <div>
      <PageHeader title="Sources & automation" subtitle="PEZA only takes listings from employers, partners and licensed feeds. No scraping. Automation flags and expires; it never approves." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Run maintenance now" action={<Bot className="h-4 w-4 text-stone-400" />}>
          <p className="mb-3 text-sm text-stone-600">These also run daily at 06:30 Lusaka time via the cron job.</p>
          <div className="flex flex-wrap gap-2">{([["expire", "Expire past deadlines"], ["links", "Check apply links"], ["alerts", "Send alerts"], ["closing_soon", "Closing-soon reminders"], ["all", "Run all"]] as const).map(([j, l]) => <Button key={j} size="sm" tone={j === "all" ? "primary" : "secondary"} loading={run.isPending && run.variables?.job === j} onClick={() => run.mutate({ job: j })}>{l}</Button>)}</div>
        </Card>
        <Card title="Recent runs" pad={false}>
          <div className="max-h-72 overflow-y-auto"><Table empty={!runs?.length} head={["Job", "Result", "When"]}>{runs?.map((r) => <tr key={r.id}><td className="px-4 py-2 font-medium">{r.job}</td><td className="px-4 py-2 text-xs"><Badge status={r.status === "ok" ? "approved" : r.status === "failed" ? "failed" : "pending"} label={r.status} /> <span className="text-stone-500">{r.error ?? JSON.stringify(r.stats).slice(0, 80)}</span></td><td className="px-4 py-2 text-xs text-stone-500">{ago(r.startedAt)}</td></tr>)}</Table></div>
        </Card>
      </div>

      <Card className="mt-4" title="Sources" action={<Button size="sm" icon={Plus} onClick={() => setSrc({ name: "", kind: "partner", url: "", termsNote: "", approved: false, active: true })}>Add source</Button>} pad={false}>
        <Table empty={!sources?.length} head={["Source", "Terms of use", "Listings", "Status", ""]}>{sources?.map((s) => (
          <tr key={s.id}><td className="px-4 py-3"><p className="font-medium">{s.name}</p><p className="text-xs text-stone-500">{s.kind}{s.url && ` · ${s.url}`}</p></td><td className="max-w-[280px] px-4 py-3 text-xs text-stone-600">{s.termsNote ?? <span className="text-rose-700">Not recorded</span>}</td><td className="px-4 py-3 tabular-nums">{s.listings}</td>
            <td className="px-4 py-3"><Badge status={s.approved && s.active ? "approved" : "pending"} label={s.approved ? (s.active ? "Approved" : "Inactive") : "Not approved"} /></td>
            <td className="px-4 py-3"><div className="flex justify-end gap-1.5"><Button size="sm" icon={Pencil} onClick={() => setSrc({ id: s.id, name: s.name, kind: s.kind as "partner", url: s.url ?? "", termsNote: s.termsNote ?? "", approved: s.approved, active: s.active })}>Edit</Button>{s.approved && s.active && <Button size="sm" onClick={() => setImp({ sourceId: s.id, json: "" })}>Import</Button>}</div></td></tr>))}</Table>
      </Card>

      <Card className="mt-4" title="Employer pricing" action={<Button size="sm" icon={Plus} onClick={() => setPlan({ code: "", name: "", description: "", price: "", billingPeriod: "month", features: "", active: false })}>Add plan</Button>} pad={false}>
        <p className="px-4 pt-3 text-xs text-stone-500">Optional paid extras for employers only. Applying is always free, and payment never changes verification or verified ranking. Nothing is shown to employers until a plan is active. Payments (mobile money and card) aren't connected yet, so active plans show to employers as "Coming soon" and can't be bought.</p>
        <Table empty={!plans?.length} head={["Plan", "Price", "Status", ""]}>{plans?.map((p) => (
          <tr key={p.id}><td className="px-4 py-3"><p className="font-medium">{p.name}</p><p className="text-xs text-stone-500">{p.code}{p.description && ` · ${p.description}`}</p></td><td className="px-4 py-3 tabular-nums">{p.priceNgwee == null ? "On request" : `K${(p.priceNgwee / 100).toLocaleString()}${p.billingPeriod ? ` / ${p.billingPeriod}` : ""}`}</td><td className="px-4 py-3"><Badge status={p.active ? "live" : "hidden"} label={p.active ? "Active" : "Hidden"} /></td>
            <td className="px-4 py-3 text-right"><Button size="sm" icon={Pencil} onClick={() => setPlan({ id: p.id, code: p.code, name: p.name, description: p.description ?? "", price: p.priceNgwee == null ? "" : String(p.priceNgwee / 100), billingPeriod: p.billingPeriod ?? "", features: p.features.join("\n"), active: p.active })}>Edit</Button></td></tr>))}</Table>
      </Card>

      {src && <Panel open onClose={() => setSrc(null)} title={src.id ? "Edit source" : "Add source"} footer={<Button tone="primary" loading={saveSrc.isPending} onClick={() => saveSrc.mutate({ ...src, url: src.url, termsNote: src.termsNote || undefined })}>Save</Button>}>
        <div className="space-y-3 text-sm">
          <label className="block"><span className="font-medium">Name</span><input value={src.name} onChange={(e) => setSrc({ ...src, name: e.target.value })} className={inp} /></label>
          <label className="block"><span className="font-medium">Kind</span><select value={src.kind} onChange={(e) => setSrc({ ...src, kind: e.target.value as "partner" })} className={inp}><option value="partner">Partner (agreement)</option><option value="feed">Licensed feed</option><option value="api">Authorised API</option><option value="manual">Manual (admin collected)</option></select></label>
          <label className="block"><span className="font-medium">URL</span><input value={src.url} onChange={(e) => setSrc({ ...src, url: e.target.value })} className={inp} placeholder="https://" /></label>
          <label className="block"><span className="font-medium">How PEZA may use it</span><textarea value={src.termsNote} onChange={(e) => setSrc({ ...src, termsNote: e.target.value })} rows={3} className="w-full rounded-lg border border-stone-200 p-2.5" placeholder="e.g. 'Partnership agreement signed 1 Dec 2026, may republish vacancies with link back'" /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={src.approved} onChange={(e) => setSrc({ ...src, approved: e.target.checked })} /> Approved for import</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={src.active} onChange={(e) => setSrc({ ...src, active: e.target.checked })} /> Active</label>
        </div>
      </Panel>}

      {imp && <Panel open onClose={() => setImp(null)} title="Import listings" subtitle="Paste a JSON array of { organisationName, listing } from the partner's export. Every item is checked and goes to the review queue."
        footer={<Button tone="primary" disabled={!parsedImport?.length} loading={doImport.isPending} onClick={() => parsedImport && doImport.mutate({ sourceId: imp.sourceId, items: parsedImport })}>Import {parsedImport?.length ?? 0}</Button>}>
        <textarea value={imp.json} onChange={(e) => setImp({ ...imp, json: e.target.value })} rows={16} className="w-full rounded-lg border border-stone-200 p-2.5 font-mono text-xs" placeholder='[{"organisationName":"…","listing":{"department":"jobs","title":"…","category":"…","description":"…","howToApply":"…","applyUrl":"https://…","province":"Lusaka"}}]' />
        {imp.json && !parsedImport && <p className="mt-1 text-xs text-rose-700">That isn't a valid JSON array.</p>}
        {doImport.data && <ul className="mt-3 space-y-1 text-xs">{doImport.data.results.filter((r) => !r.ok).map((r) => <li key={r.index} className="text-rose-700">Item {r.index + 1}: {r.error}</li>)}</ul>}
      </Panel>}

      {plan && <Panel open onClose={() => setPlan(null)} title={plan.id ? "Edit plan" : "Add plan"} footer={<Button tone="primary" loading={savePlan.isPending} onClick={() => savePlan.mutate({ id: plan.id, code: plan.code, name: plan.name, description: plan.description || undefined, priceNgwee: plan.price.trim() ? Math.round(Number(plan.price) * 100) : undefined, billingPeriod: (plan.billingPeriod || undefined) as "once" | "month" | "year" | undefined, features: plan.features.split("\n").map((f) => f.trim()).filter(Boolean), active: plan.active })}>Save</Button>}>
        <div className="space-y-3 text-sm">
          <label className="block"><span className="font-medium">Code</span><input value={plan.code} onChange={(e) => setPlan({ ...plan, code: e.target.value })} className={inp} placeholder="featured_30d" /></label>
          <label className="block"><span className="font-medium">Name</span><input value={plan.name} onChange={(e) => setPlan({ ...plan, name: e.target.value })} className={inp} /></label>
          <label className="block"><span className="font-medium">Description</span><input value={plan.description} onChange={(e) => setPlan({ ...plan, description: e.target.value })} className={inp} /></label>
          <div className="grid grid-cols-2 gap-3"><label className="block"><span className="font-medium">Price (K, blank = on request)</span><input inputMode="decimal" value={plan.price} onChange={(e) => setPlan({ ...plan, price: e.target.value })} className={inp} /></label>
            <label className="block"><span className="font-medium">Billing</span><select value={plan.billingPeriod} onChange={(e) => setPlan({ ...plan, billingPeriod: e.target.value })} className={inp}><option value="once">Once</option><option value="month">Month</option><option value="year">Year</option></select></label></div>
          <label className="block"><span className="font-medium">Features (one per line)</span><textarea value={plan.features} onChange={(e) => setPlan({ ...plan, features: e.target.value })} rows={4} className="w-full rounded-lg border border-stone-200 p-2.5" /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={plan.active} onChange={(e) => setPlan({ ...plan, active: e.target.checked })} /> Show to employers</label>
        </div>
      </Panel>}
    </div>
  );
}
