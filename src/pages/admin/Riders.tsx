import { useState } from "react";
import { toast } from "sonner";
import { Check, X, UserMinus, MessageCircle, Circle } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Avatar, Badge, Button, Card, Confirm, Field, PageHeader, Panel, SearchBox, Table, Tabs, Toolbar } from "./ui";
import { ago, cx, k, useDebounced, waLink, when } from "./format";

type Status = "all" | "pending" | "approved" | "rejected";
type Action = { kind: "approve" | "reject"; applicationId: number } | { kind: "revoke"; userId: string };

export default function Riders() {
  const [status, setStatus] = useState<Status>("pending");
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const [openId, setOpenId] = useState<number | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const utils = trpc.useUtils();
  const { data: badges } = trpc.admin.badges.useQuery();
  const { data, isLoading } = trpc.admin.riders.useQuery({ status, search: q || undefined }, { refetchInterval: 60_000 });
  const done = (msg: string) => { toast.success(msg); setAction(null); utils.admin.invalidate(); };
  const review = trpc.rider.reviewApplication.useMutation({ onSuccess: (_r, v) => done(v.decision === "approved" ? "Rider approved. They can go online now." : "Application rejected"), onError: (e) => toast.error(e.message) });
  const revoke = trpc.admin.revokeRider.useMutation({ onSuccess: () => done("Rider access removed"), onError: (e) => toast.error(e.message) });
  const open = data?.find((r) => r.applicationId === openId);
  const isActive = (r: { status: string; role: string }) => r.status === "approved" && r.role === "rider";
  const actions = (r: { applicationId: number; userId: string; status: string; role: string }, size: "sm" | "md" = "sm") => <>
    {r.status === "pending" && <><Button size={size} tone="success" icon={Check} onClick={() => setAction({ kind: "approve", applicationId: r.applicationId })}>Approve</Button><Button size={size} icon={X} onClick={() => setAction({ kind: "reject", applicationId: r.applicationId })}>Reject</Button></>}
    {isActive(r) && <Button size={size} icon={UserMinus} onClick={() => setAction({ kind: "revoke", userId: r.userId })}>Remove access</Button>}
  </>;
  const incomplete = (r: { vehicleType: string; serviceArea: string | null }) => r.vehicleType === "To be provided" || r.serviceArea === "To be provided";

  return (
    <div>
      <PageHeader title="Riders" subtitle="Approve delivery riders, see who is online and how many deliveries each has done." />
      <Toolbar>
        <Tabs value={status} onChange={setStatus} options={[{ value: "pending", label: "Waiting for review", count: badges?.riders }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected / removed" }, { value: "all", label: "All" }]} />
        <SearchBox value={search} onChange={setSearch} placeholder="Name, phone or plate" />
      </Toolbar>
      <Table loading={isLoading} empty={!data?.length} head={["Rider", "Vehicle", "Area", "Deliveries", "Earned", "Status", ""]}>
        {data?.map((r) => (
          <tr key={r.applicationId} onClick={() => setOpenId(r.applicationId)} className="cursor-pointer hover:bg-stone-50/80">
            <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="relative"><Avatar name={r.name || r.phone} />{isActive(r) && <Circle className={cx("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white", r.online ? "fill-emerald-500 text-emerald-500" : "fill-stone-300 text-stone-300")} />}</div><div className="min-w-0"><p className="truncate font-medium text-stone-900">{r.name || "Unnamed"}</p><p className="truncate text-xs text-stone-500">{r.phone || r.email}</p></div></div></td>
            <td className="px-4 py-3"><p className="text-stone-700">{r.vehicleType}</p><p className="text-xs text-stone-500">{r.vehicleRegistration || "No plate"}</p></td>
            <td className="px-4 py-3 text-stone-600">{r.serviceArea || "—"}</td>
            <td className="px-4 py-3 tabular-nums text-stone-700">{r.deliveries}{r.active > 0 && <span className="ml-1 text-xs text-violet-600">(+{r.active} now)</span>}</td>
            <td className="px-4 py-3 tabular-nums text-stone-700">{k(r.earnings)}</td>
            <td className="px-4 py-3"><div className="flex flex-col items-start gap-1"><Badge status={r.status} label={isActive(r) ? (r.online ? "Online" : "Approved") : undefined} />{r.status === "pending" && incomplete(r) && <span className="text-[11px] text-amber-700">Details missing</span>}</div></td>
            <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><div className="flex justify-end gap-1.5">{actions(r)}</div></td>
          </tr>
        ))}
      </Table>

      <Panel open={!!open} onClose={() => setOpenId(null)} title={open?.name || "Rider"} subtitle={open && <span className="flex items-center gap-2"><Badge status={open.status} /> applied {ago(open.createdAt)}</span>} footer={open && actions(open, "md")}>
        {open && (
          <div className="space-y-4">
            {open.status === "pending" && incomplete(open) && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">This rider started an application but hasn't filled in their vehicle and area yet. Message them before approving.</div>}
            <div className="grid grid-cols-3 gap-3">
              {[["Delivered", open.deliveries], ["On the way", open.active], ["Earned", k(open.earnings)]].map(([l, v]) => <div key={l as string} className="rounded-xl border border-stone-200 p-3"><p className="text-[11px] uppercase tracking-wider text-stone-400">{l}</p><p className="mt-1 text-lg font-semibold tabular-nums">{v}</p></div>)}
            </div>
            <Card title="Vehicle">
              <dl className="divide-y divide-stone-100">
                <Field label="Type">{open.vehicleType}</Field>
                <Field label="Registration">{open.vehicleRegistration}</Field>
                <Field label="Service area">{open.serviceArea}</Field>
                <Field label="Notes">{open.notes}</Field>
              </dl>
            </Card>
            <Card title="Contact">
              <dl className="divide-y divide-stone-100">
                <Field label="Phone">{open.phone}</Field>
                <Field label="Email">{open.email}</Field>
                <Field label="Last seen online">{open.lastSeen ? when(open.lastSeen) : "Never"}</Field>
              </dl>
              {waLink(open.phone) && <a href={waLink(open.phone)!} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"><MessageCircle className="h-3.5 w-3.5" /> Message on WhatsApp</a>}
            </Card>
            {(open.reviewedAt || open.reviewNote) && <Card title="Review"><dl className="divide-y divide-stone-100"><Field label="Decided">{when(open.reviewedAt)}</Field><Field label="Note">{open.reviewNote}</Field></dl></Card>}
          </div>
        )}
      </Panel>

      {action?.kind === "approve" && <Confirm open onClose={() => setAction(null)} title="Approve this rider?" text="They become a PEZA rider straight away, can go online and claim deliveries." confirmLabel="Approve rider" tone="success" note="optional" loading={review.isPending} onConfirm={(note) => review.mutate({ applicationId: action.applicationId, decision: "approved", reviewNote: note || undefined })} />}
      {action?.kind === "reject" && <Confirm open onClose={() => setAction(null)} title="Reject this application?" text="They're told it wasn't approved, with your reason. They can apply again with new details." confirmLabel="Reject" tone="danger" note="required" loading={review.isPending} onConfirm={(note) => review.mutate({ applicationId: action.applicationId, decision: "rejected", reviewNote: note })} />}
      {action?.kind === "revoke" && <Confirm open onClose={() => setAction(null)} title="Remove rider access?" text="They go offline and can't claim deliveries any more. A rider who is mid-delivery can't be removed until they finish." confirmLabel="Remove access" tone="danger" note="required" loading={revoke.isPending} onConfirm={(note) => revoke.mutate({ userId: action.userId, note })} />}
    </div>
  );
}
