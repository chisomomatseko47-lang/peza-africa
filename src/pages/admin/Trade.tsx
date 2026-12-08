import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Lock, AlertTriangle, Briefcase, FileText, Check, X, ExternalLink } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { VERIFICATION_TIERS, ORDER_STATUS_LABEL, formatUsd, type VerificationTier, type TradeOrderStatus } from "../../../shared/trade";
import { Badge, Button, Card, Confirm, PageHeader, Stat, Table, Tabs, Empty } from "./ui";
import { ago } from "./format";

type Tab = "verifications" | "funds" | "disputes" | "active";

/** PEZA trade desk: verify suppliers, record escrow payments, settle disputes. */
export default function Trade() {
  const [tab, setTab] = useState<Tab>("verifications");
  const overview = trpc.trade.adminOverview.useQuery(undefined, { refetchInterval: 60_000 });
  const c = overview.data;
  return (
    <div>
      <PageHeader title="Suppliers Hub" subtitle="Verify suppliers, confirm money received into escrow, and resolve trade disputes." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Verifications" value={c?.verifications ?? "–"} icon={ShieldCheck} tone="amber" onClick={() => setTab("verifications")} />
        <Stat label="Awaiting funds" value={c?.awaitingFunds ?? "–"} icon={Lock} tone="sky" onClick={() => setTab("funds")} />
        <Stat label="Disputes" value={c?.disputes ?? "–"} icon={AlertTriangle} tone="rose" onClick={() => setTab("disputes")} />
        <Stat label="Active orders" value={c?.active ?? "–"} icon={Briefcase} tone="emerald" onClick={() => setTab("active")} />
      </div>
      <div className="mb-4"><Tabs value={tab} onChange={setTab} options={[{ value: "verifications", label: "Verifications", count: c?.verifications }, { value: "funds", label: "Awaiting funds", count: c?.awaitingFunds }, { value: "disputes", label: "Disputes", count: c?.disputes }, { value: "active", label: "Active orders" }]} /></div>
      {tab === "verifications" ? <Verifications /> : <Orders filter={tab === "funds" ? "awaiting_funds" : tab === "disputes" ? "disputed" : "active"} />}
    </div>
  );
}

function Verifications() {
  const [status, setStatus] = useState<"pending" | "approved" | "rejected">("pending");
  const [decide, setDecide] = useState<{ id: number; decision: "approve" | "reject"; name: string; tier: VerificationTier } | null>(null);
  const utils = trpc.useUtils();
  const list = trpc.trade.adminVerifications.useQuery({ status });
  const review = trpc.trade.reviewVerification.useMutation({ onSuccess: (_r, v) => { toast.success(v.decision === "approve" ? "Supplier verified" : "Application rejected"); setDecide(null); utils.trade.invalidate(); }, onError: (e) => toast.error(e.message) });
  const doc = trpc.trade.verificationDocument.useMutation({ onSuccess: (r) => window.open(r.url, "_blank", "noopener"), onError: (e) => toast.error(e.message) });
  type V = { id: number; supplierName: string; supplierSlug: string; country: string; city: string; currentTier: VerificationTier; requestedTier: VerificationTier; registrationNumber: string; taxNumber: string | null; exportLicenceNumber: string | null; auditReportRef: string | null; contactName: string; contactRole: string; contactPhone: string; documentCount: number; status: string; reviewNote: string | null; createdAt: Date };

  return (
    <Card pad={false} title="Supplier verification" action={<select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="rounded-md border border-stone-200 px-2 py-1 text-xs"><option value="pending">Waiting</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>}>
      <Table head={["Supplier", "Requested", "Evidence", "Contact", "Sent", ""]} loading={list.isLoading} empty={!list.data?.length}>
        {(list.data as V[] | undefined)?.map((v) => (
          <tr key={v.id} className="align-top">
            <td className="px-4 py-3"><a href={`/suppliers/s/${v.supplierSlug}`} target="_blank" rel="noreferrer" className="font-medium text-stone-900 hover:underline">{v.supplierName}</a><p className="text-xs text-stone-500">{v.city}, {v.country} · now {VERIFICATION_TIERS[v.currentTier]?.short}</p></td>
            <td className="px-4 py-3"><Badge status="pending" label={VERIFICATION_TIERS[v.requestedTier]?.label} /><p className="mt-1 max-w-[220px] text-[11px] text-stone-500">{VERIFICATION_TIERS[v.requestedTier]?.evidence}</p></td>
            <td className="px-4 py-3 text-xs text-stone-700">
              <p>Reg: <b>{v.registrationNumber}</b></p>{v.taxNumber && <p>Tax: {v.taxNumber}</p>}{v.exportLicenceNumber && <p>Export: <b>{v.exportLicenceNumber}</b></p>}{v.auditReportRef && <p>Audit: <b>{v.auditReportRef}</b></p>}
              <div className="mt-1 flex flex-wrap gap-1">{Array.from({ length: v.documentCount }, (_, i) => <button key={i} onClick={() => doc.mutate({ id: v.id, index: i })} className="inline-flex items-center gap-1 rounded border border-stone-200 px-1.5 py-0.5 text-[11px] hover:bg-stone-50"><FileText className="h-3 w-3" />Doc {i + 1}<ExternalLink className="h-3 w-3" /></button>)}</div>
            </td>
            <td className="px-4 py-3 text-xs text-stone-700">{v.contactName}<p className="text-stone-500">{v.contactRole} · {v.contactPhone}</p></td>
            <td className="px-4 py-3 text-xs text-stone-500">{ago(v.createdAt)}</td>
            <td className="px-4 py-3">{v.status === "pending" ? <div className="flex gap-1.5"><Button size="sm" tone="success" icon={Check} onClick={() => setDecide({ id: v.id, decision: "approve", name: v.supplierName, tier: v.requestedTier })}>Approve</Button><Button size="sm" icon={X} onClick={() => setDecide({ id: v.id, decision: "reject", name: v.supplierName, tier: v.requestedTier })}>Reject</Button></div> : v.reviewNote ? <p className="max-w-[200px] text-xs text-stone-500">{v.reviewNote}</p> : null}</td>
          </tr>
        ))}
      </Table>
      <Confirm open={!!decide} loading={review.isPending} onClose={() => setDecide(null)}
        title={decide?.decision === "approve" ? `Verify ${decide?.name}?` : `Reject ${decide?.name}?`}
        text={decide?.decision === "approve" ? <>They get the <b>{decide && VERIFICATION_TIERS[decide.tier].label}</b> badge, their active products go live and they can quote on requests. Only approve after checking the documents against the registry.</> : "They're told why and can apply again."}
        confirmLabel={decide?.decision === "approve" ? "Verify supplier" : "Reject"} tone={decide?.decision === "approve" ? "success" : "danger"} note={decide?.decision === "approve" ? "optional" : "required"}
        onConfirm={(note) => decide && review.mutate({ id: decide.id, decision: decide.decision, note: note || undefined })} />
    </Card>
  );
}

function Orders({ filter }: { filter: "awaiting_funds" | "disputed" | "active" }) {
  const list = trpc.trade.adminOrders.useQuery({ filter });
  type O = { id: number; orderNumber: string; title: string; totalUsd: string; status: TradeOrderStatus; updatedAt: Date; supplierName: string; buyerName: string | null; milestones: { id: number; kind: string; label: string; amountUsd: string; status: string }[] | null };
  if (!list.isLoading && !list.data?.length) return <Card><Empty title="Nothing to do" text={filter === "awaiting_funds" ? "No orders are waiting for a payment to be confirmed." : filter === "disputed" ? "No open disputes." : "No active trade orders."} /></Card>;
  return (
    <Card pad={false} title={filter === "awaiting_funds" ? "Match incoming payments to these orders" : filter === "disputed" ? "Disputes" : "Active trade orders"}>
      <p className="border-b border-stone-100 px-5 py-2.5 text-xs text-stone-500">Open an order to record a payment (with its bank or mobile-money reference) or to resolve a dispute. Every action is written to the order's audit trail.</p>
      <Table head={["Order", "Buyer → supplier", "Total", "Escrow", "Status", ""]} loading={list.isLoading} empty={false}>
        {(list.data as O[] | undefined)?.map((o) => (
          <tr key={o.id}>
            <td className="px-4 py-3"><p className="font-medium text-stone-900">{o.orderNumber}</p><p className="max-w-[220px] truncate text-xs text-stone-500">{o.title}</p></td>
            <td className="px-4 py-3 text-xs text-stone-700">{o.buyerName ?? "Buyer"} → {o.supplierName}</td>
            <td className="px-4 py-3 font-medium tabular-nums">{formatUsd(o.totalUsd)}</td>
            <td className="px-4 py-3 text-xs">{(o.milestones ?? []).map((m) => <p key={m.id}>{m.kind}: {formatUsd(m.amountUsd)} · <span className={m.status === "awaiting_funds" ? "font-semibold text-amber-700" : "text-stone-500"}>{m.status.replace("_", " ")}</span></p>)}</td>
            <td className="px-4 py-3"><Badge status={o.status === "disputed" ? "failed" : o.status === "pending_deposit" ? "pending" : "processing"} label={ORDER_STATUS_LABEL[o.status]} /><p className="mt-1 text-[11px] text-stone-400">{ago(o.updatedAt)}</p></td>
            <td className="px-4 py-3"><a href={`/suppliers/orders/${o.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2.5 py-1 text-xs font-medium hover:bg-stone-50">Open <ExternalLink className="h-3 w-3" /></a></td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
