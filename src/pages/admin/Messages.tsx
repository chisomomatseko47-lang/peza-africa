import { useState } from "react";
import { toast } from "sonner";
import { RotateCcw, Info } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Badge, Button, Pager, PageHeader, Table, Tabs, Toolbar } from "./ui";
import { ago, when } from "./format";

type Status = "problems" | "pending" | "sent" | "all";
const LIMIT = 40;
const mask = (p: string | null) => (p ? p.replace(/^(\d{3})\d+(\d{3})$/, "$1•••••$2") : "—");

export default function Messages() {
  const [status, setStatus] = useState<Status>("problems");
  const [offset, setOffset] = useState(0);
  const utils = trpc.useUtils();
  const { data: badges } = trpc.admin.badges.useQuery();
  const { data, isLoading } = trpc.admin.messages.useQuery({ status, limit: LIMIT, offset });
  const retry = trpc.admin.retryMessages.useMutation({ onSuccess: (r) => { toast.success(`${r.retried} message(s) queued again`); utils.admin.invalidate(); }, onError: (e) => toast.error(e.message) });
  const failedIds = data?.messages.filter((m) => m.status === "failed" || m.status === "dead").map((m) => m.id) ?? [];

  return (
    <div>
      <PageHeader title="WhatsApp messages" subtitle="Order updates sent to buyers, sellers and the ops team. Failed ones retry by themselves; you can also retry now."
        actions={failedIds.length > 0 && <Button tone="primary" icon={RotateCcw} loading={retry.isPending} onClick={() => retry.mutate({ ids: failedIds })}>Retry {failedIds.length} on this page</Button>} />
      <div className="mb-4 flex gap-2.5 rounded-xl border border-sky-100 bg-sky-50/70 p-3.5 text-sm text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Messages usually fail because a template isn't approved yet in Meta WhatsApp Manager (for example <code className="rounded bg-white/70 px-1 text-xs">peza_order_buyer_shipped</code>), or the number isn't on WhatsApp. Customers still get the update inside the app.</p>
      </div>
      <Toolbar>
        <Tabs value={status} onChange={(s) => { setStatus(s); setOffset(0); }} options={[{ value: "problems", label: "Failed", count: badges?.messages }, { value: "pending", label: "Queued" }, { value: "sent", label: "Sent" }, { value: "all", label: "All" }]} />
      </Toolbar>
      <Table loading={isLoading} empty={!data?.messages.length} head={["Message", "To", "Order", "Tries", "Status", "Last error", ""]}>
        {data?.messages.map((m) => (
          <tr key={m.id} className="hover:bg-stone-50/80">
            <td className="px-4 py-3"><p className="font-mono text-xs text-stone-800">{m.template}</p><p className="text-xs text-stone-500">{ago(m.createdAt)}</p></td>
            <td className="px-4 py-3"><p className="capitalize text-stone-700">{m.role === "ops" ? "PEZA ops" : m.role === "vendor" ? "Seller" : "Buyer"}</p><p className="font-mono text-xs text-stone-500">{mask(m.phone)}</p></td>
            <td className="px-4 py-3 text-stone-600">{m.orderNumber || "—"}</td>
            <td className="px-4 py-3 tabular-nums text-stone-600">{m.attempts}/{m.maxAttempts}</td>
            <td className="px-4 py-3"><Badge status={m.status} /><p className="mt-0.5 text-[11px] text-stone-400">{m.status === "sent" ? when(m.sentAt) : m.status === "failed" ? `next try ${ago(m.nextAttemptAt)}` : ""}</p></td>
            <td className="max-w-[280px] px-4 py-3"><p className="line-clamp-2 text-xs text-rose-700">{m.lastError || ""}</p></td>
            <td className="px-4 py-3 text-right">{(m.status === "failed" || m.status === "dead") && <Button size="sm" icon={RotateCcw} onClick={() => retry.mutate({ ids: [m.id] })}>Retry</Button>}</td>
          </tr>
        ))}
      </Table>
      <Pager offset={offset} limit={LIMIT} total={data?.total ?? 0} onChange={setOffset} />
    </div>
  );
}
