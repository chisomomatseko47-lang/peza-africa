import { useState } from "react";
import { toast } from "sonner";
import { Check, X, PauseCircle, PlayCircle, MessageCircle, Store } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Avatar, Badge, Button, Card, Confirm, Field, PageHeader, Panel, SearchBox, Table, Tabs, Toolbar } from "./ui";
import { ago, k, useDebounced, waLink, when } from "./format";

type Status = "all" | "pending" | "approved" | "suspended" | "rejected";
type Decision = "approve" | "reject" | "suspend" | "reinstate";
const DECISION: Record<Decision, { title: string; text: string; label: string; tone: "success" | "danger" | "primary"; note: "optional" | "required" }> = {
  approve: { title: "Approve this seller?", text: "Their products go live in the shop and on WhatsApp straight away, and they're notified.", label: "Approve seller", tone: "success", note: "optional" },
  reject: { title: "Reject this application?", text: "They're told it wasn't approved, with your reason. They can apply again.", label: "Reject", tone: "danger", note: "required" },
  suspend: { title: "Suspend this seller?", text: "All their products are hidden from shoppers until you reinstate them. Open orders stay as they are.", label: "Suspend seller", tone: "danger", note: "required" },
  reinstate: { title: "Reinstate this seller?", text: "Their products become visible to shoppers again.", label: "Reinstate", tone: "success", note: "optional" },
};

export default function Sellers() {
  const [status, setStatus] = useState<Status>("pending");
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const [openId, setOpenId] = useState<string | null>(null);
  const [decision, setDecision] = useState<{ userId: string; d: Decision } | null>(null);
  const utils = trpc.useUtils();
  const { data: badges } = trpc.admin.badges.useQuery();
  const { data, isLoading } = trpc.admin.sellers.useQuery({ status, search: q || undefined });
  const review = trpc.admin.reviewSeller.useMutation({
    onSuccess: (_r, v) => { toast.success({ approve: "Seller approved", reject: "Application rejected", suspend: "Seller suspended", reinstate: "Seller reinstated" }[v.decision]); setDecision(null); utils.admin.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const open = data?.find((s) => s.id === openId);
  const actions = (s: { id: string; status: string }, size: "sm" | "md" = "sm") => <>
    {s.status === "pending" && <><Button size={size} tone="success" icon={Check} onClick={() => setDecision({ userId: s.id, d: "approve" })}>Approve</Button><Button size={size} icon={X} onClick={() => setDecision({ userId: s.id, d: "reject" })}>Reject</Button></>}
    {s.status === "rejected" && <Button size={size} tone="success" icon={Check} onClick={() => setDecision({ userId: s.id, d: "approve" })}>Approve</Button>}
    {s.status === "approved" && <Button size={size} icon={PauseCircle} onClick={() => setDecision({ userId: s.id, d: "suspend" })}>Suspend</Button>}
    {s.status === "suspended" && <Button size={size} tone="success" icon={PlayCircle} onClick={() => setDecision({ userId: s.id, d: "reinstate" })}>Reinstate</Button>}
  </>;

  return (
    <div>
      <PageHeader title="Sellers" subtitle="Approve new sellers before their products go live. Suspending a seller hides all their products." />
      <Toolbar>
        <Tabs value={status} onChange={setStatus} options={[{ value: "pending", label: "Waiting for review", count: badges?.sellers }, { value: "approved", label: "Approved" }, { value: "suspended", label: "Suspended" }, { value: "rejected", label: "Rejected" }, { value: "all", label: "All" }]} />
        <SearchBox value={search} onChange={setSearch} placeholder="Business, name, phone or email" />
      </Toolbar>
      <Table loading={isLoading} empty={!data?.length} head={["Seller", "Contact", "Location", "Products", "Sales", "Status", ""]}>
        {data?.map((s) => (
          <tr key={s.id} onClick={() => setOpenId(s.id)} className="cursor-pointer hover:bg-stone-50/80">
            <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar name={s.businessName || s.name} /><div className="min-w-0"><p className="truncate font-medium text-stone-900">{s.businessName || s.name || "Unnamed"}</p><p className="truncate text-xs text-stone-500">{s.businessType || "—"} · applied {ago(s.appliedAt || s.createdAt)}</p></div></div></td>
            <td className="px-4 py-3"><p className="text-stone-700">{s.name}</p><p className="text-xs text-stone-500">{s.phone || s.email}</p></td>
            <td className="px-4 py-3 text-stone-600">{s.city || "—"}</td>
            <td className="px-4 py-3 tabular-nums text-stone-700">{s.products}</td>
            <td className="px-4 py-3 tabular-nums text-stone-700">{k(s.sales)}</td>
            <td className="px-4 py-3"><Badge status={s.status} /></td>
            <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><div className="flex justify-end gap-1.5">{actions(s)}</div></td>
          </tr>
        ))}
      </Table>

      <Panel open={!!open} onClose={() => setOpenId(null)} title={open?.businessName || open?.name || "Seller"} subtitle={open && <span className="flex items-center gap-2"><Badge status={open.status} /> {open.businessType}</span>}
        footer={open && actions(open, "md")}>
        {open && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              {[["Products", open.products], ["Live", open.liveProducts], ["Orders", open.orders]].map(([l, v]) => <div key={l as string} className="rounded-xl border border-stone-200 p-3"><p className="text-[11px] uppercase tracking-wider text-stone-400">{l}</p><p className="mt-1 text-lg font-semibold tabular-nums">{v}</p></div>)}
            </div>
            <Card title="Business">
              <dl className="divide-y divide-stone-100">
                <Field label="About">{open.businessDescription}</Field>
                <Field label="Sales">{k(open.sales)}</Field>
                <Field label="Address">{[open.address, open.city].filter(Boolean).join(", ")}</Field>
              </dl>
            </Card>
            <Card title="Contact">
              <dl className="divide-y divide-stone-100">
                <Field label="Owner">{open.name}</Field>
                <Field label="WhatsApp">{open.phone}</Field>
                <Field label="Email">{open.email}</Field>
              </dl>
              {waLink(open.phone) && <a href={waLink(open.phone)!} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"><MessageCircle className="h-3.5 w-3.5" /> Message on WhatsApp</a>}
            </Card>
            <Card title="Review">
              <dl className="divide-y divide-stone-100">
                <Field label="Applied">{when(open.appliedAt)}</Field>
                <Field label="Last decision">{when(open.reviewedAt)}</Field>
                {open.reviewNote && <Field label="Note">{open.reviewNote}</Field>}
              </dl>
            </Card>
            <a href={`/admin/products?seller=${encodeURIComponent(open.businessName || open.name || "")}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 hover:underline"><Store className="h-4 w-4" /> See their products</a>
          </div>
        )}
      </Panel>

      {decision && <Confirm open onClose={() => setDecision(null)} title={DECISION[decision.d].title} text={DECISION[decision.d].text} confirmLabel={DECISION[decision.d].label} tone={DECISION[decision.d].tone} note={DECISION[decision.d].note} loading={review.isPending}
        onConfirm={(note) => review.mutate({ userId: decision.userId, decision: decision.d, note: note || undefined })} />}
    </div>
  );
}
