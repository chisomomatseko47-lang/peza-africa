import { useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { Ban, MessageCircle, Phone, MapPin, Bike, Store } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Badge, Button, Card, Confirm, Field, Pager, PageHeader, Panel, SearchBox, Table, Tabs, Toolbar } from "./ui";
import { ago, cx, k, useDebounced, waLink, when } from "./format";

type Filter = "all" | "open" | "pending" | "processing" | "shipped" | "delivered" | "cancelled";
const LIMIT = 25;

export default function Orders() {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const q = useDebounced(search);
  const openId = params.get("open") ? Number(params.get("open")) : null;
  const { data: badges } = trpc.admin.badges.useQuery();
  const { data, isLoading } = trpc.admin.orders.useQuery({ status: filter, search: q || undefined, limit: LIMIT, offset });

  const setOpen = (id: number | null) => { const p = new URLSearchParams(params); if (id) p.set("open", String(id)); else p.delete("open"); setParams(p, { replace: true }); };
  const change = (f: Filter) => { setFilter(f); setOffset(0); };

  return (
    <div>
      <PageHeader title="Orders" subtitle="Every order on the web shop and WhatsApp, with who is packing and delivering it." />
      <Toolbar>
        <Tabs value={filter} onChange={change} options={[
          { value: "all", label: "All" }, { value: "open", label: "Open", count: badges?.orders }, { value: "processing", label: "Processing" },
          { value: "shipped", label: "On the way" }, { value: "delivered", label: "Delivered" }, { value: "cancelled", label: "Cancelled" },
        ]} />
        <SearchBox value={search} onChange={(v) => { setSearch(v); setOffset(0); }} placeholder="Order number, name or phone" />
      </Toolbar>
      <Table loading={isLoading} empty={!data?.orders.length} head={["Order", "Customer", "Items", "Payment", "Rider", "Status", "Total"]}>
        {data?.orders.map((o) => (
          <tr key={o.id} onClick={() => setOpen(o.id)} className="cursor-pointer hover:bg-stone-50/80">
            <td className="px-4 py-3"><p className="font-medium text-stone-900">{o.orderNumber}</p><p className="text-xs text-stone-500">{ago(o.createdAt)} · {o.channel === "whatsapp" ? "WhatsApp" : "Web"}</p></td>
            <td className="px-4 py-3"><p className="text-stone-800">{o.buyer}</p><p className="text-xs text-stone-500">{o.buyerPhone}</p></td>
            <td className="px-4 py-3 text-stone-600">{o.items} {o.items === 1 ? "item" : "items"}</td>
            <td className="px-4 py-3"><p className="text-xs text-stone-700">{o.paymentMethod === "CASH_ON_DELIVERY" ? "Cash on delivery" : o.paymentMethod.replace(/_/g, " ").toLowerCase()}</p><Badge status={o.paymentStatus === "collected" || o.paymentStatus === "paid" ? "collected" : "pending"} label={o.paymentStatus === "collected" || o.paymentStatus === "paid" ? "Paid" : "Unpaid"} /></td>
            <td className="px-4 py-3 text-stone-600">{o.rider || <span className="text-stone-400">—</span>}</td>
            <td className="px-4 py-3"><Badge status={o.status} /></td>
            <td className="px-4 py-3 text-right font-medium tabular-nums text-stone-900">{k(o.total)}</td>
          </tr>
        ))}
      </Table>
      <Pager offset={offset} limit={LIMIT} total={data?.total ?? 0} onChange={setOffset} />
      <OrderPanel id={openId} onClose={() => setOpen(null)} />
    </div>
  );
}

function OrderPanel({ id, onClose }: { id: number | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [confirm, setConfirm] = useState(false);
  const { data, isLoading } = trpc.admin.orderDetail.useQuery({ id: id ?? 0 }, { enabled: !!id });
  const cancel = trpc.admin.cancelOrder.useMutation({
    onSuccess: (r) => { toast.success(r.refundNeeded ? "Order cancelled. It was paid online, so refund the customer." : "Order cancelled and stock returned"); setConfirm(false); utils.admin.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const o = data?.order;
  const canCancel = o && ["pending", "paid", "processing"].includes(o.status);

  return (
    <Panel open={!!id} onClose={onClose} title={o ? `Order ${o.orderNumber}` : "Order"} subtitle={o && <span className="flex items-center gap-2"><Badge status={o.status} /> placed {when(o.createdAt)}</span>}
      footer={o && <>{canCancel && <Button tone="danger" icon={Ban} onClick={() => setConfirm(true)}>Cancel order</Button>}<Button onClick={onClose}>Close</Button></>}>
      {isLoading || !data || !o ? <p className="text-sm text-stone-400">Loading…</p> : (
        <div className="space-y-5">
          <Card pad={false}>
            <ul className="divide-y divide-stone-100">
              {data.items.map((it) => (
                <li key={it.id} className="flex gap-3 p-4">
                  {it.productImage ? <img src={it.productImage} alt="" className="h-14 w-14 rounded-lg border border-stone-100 object-cover" /> : <div className="h-14 w-14 rounded-lg bg-stone-100" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-stone-900">{it.productName}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-stone-500"><Store className="h-3 w-3" /> {it.seller}{it.sellerPhone && <a href={waLink(it.sellerPhone)!} target="_blank" rel="noreferrer" className="ml-1 text-emerald-700 hover:underline">WhatsApp</a>}</p>
                    <div className="mt-1.5 flex items-center gap-2"><Badge status={it.fulfillmentStatus} />{it.fulfillmentUpdatedAt && <span className="text-[11px] text-stone-400">{ago(it.fulfillmentUpdatedAt)}</span>}</div>
                  </div>
                  <div className="text-right"><p className="text-sm font-medium tabular-nums">{k(it.total)}</p><p className="text-xs text-stone-500">{it.quantity} × {k(it.price)}</p></div>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t border-stone-100 bg-stone-50/60 p-4 text-sm">
              <div className="flex justify-between text-stone-600"><dt>Subtotal</dt><dd className="tabular-nums">{k(o.subtotal)}</dd></div>
              <div className="flex justify-between text-stone-600"><dt>Delivery</dt><dd className="tabular-nums">{k(o.shipping)}</dd></div>
              <div className="flex justify-between font-semibold text-stone-900"><dt>Total</dt><dd className="tabular-nums">{k(o.total)}</dd></div>
            </dl>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card title="Customer">
              <p className="text-sm font-medium text-stone-900">{o.buyer || "Customer"}</p>
              <p className="mt-2 flex items-start gap-2 text-sm text-stone-600"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400" />{o.deliveryAddress || "No address"}</p>
              <p className="mt-1 flex items-center gap-2 text-sm text-stone-600"><Phone className="h-3.5 w-3.5 text-stone-400" />{o.deliveryPhone || o.buyerPhone}</p>
              {waLink(o.deliveryPhone || o.buyerPhone) && <a href={waLink(o.deliveryPhone || o.buyerPhone)!} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"><MessageCircle className="h-3.5 w-3.5" /> Message on WhatsApp</a>}
            </Card>
            <Card title="Delivery & payment">
              <dl>
                <Field label="Rider">{o.rider ? <span className="flex items-center gap-1.5"><Bike className="h-3.5 w-3.5 text-stone-400" />{o.rider} {o.riderPhone && <a href={waLink(o.riderPhone)!} className="text-emerald-700 hover:underline" target="_blank" rel="noreferrer">· WhatsApp</a>}</span> : "Not assigned yet"}</Field>
                {o.riderEarning > 0 && <Field label="Rider earns">{k(o.riderEarning)}</Field>}
                <Field label="Payment">{o.paymentMethod === "CASH_ON_DELIVERY" ? "Cash on delivery" : o.paymentMethod} · {o.paymentStatus}</Field>
                {o.paymentReference && <Field label="Reference">{o.paymentReference}</Field>}
              </dl>
            </Card>
          </div>

          <Card title="WhatsApp notifications" pad={false}>
            {data.messages.length === 0 ? <p className="p-4 text-sm text-stone-400">None sent for this order.</p> : (
              <ul className="divide-y divide-stone-100">
                {data.messages.map((m) => (
                  <li key={m.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                    <span className="w-14 shrink-0 text-xs capitalize text-stone-500">{m.role}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-mono text-xs text-stone-700">{m.template}</p>{m.lastError && <p className="truncate text-[11px] text-rose-600">{m.lastError}</p>}</div>
                    <Badge status={m.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {data.history.length > 0 && (
            <Card title="Admin history">
              <ol className="space-y-2">{data.history.map((h, i) => <li key={i} className={cx("text-sm text-stone-600")}><span className="font-medium text-stone-800">{h.actor || "Admin"}</span> · {h.action.replace(/\./g, " ")} · <span className="text-stone-400">{when(h.createdAt)}</span></li>)}</ol>
            </Card>
          )}
        </div>
      )}
      {confirm && <Confirm open onClose={() => setConfirm(false)} title={`Cancel ${o?.orderNumber}?`} text="Stock is returned to the sellers and the customer is told in the app. This can't be undone." confirmLabel="Cancel order" tone="danger" note="required" loading={cancel.isPending} onConfirm={(reason) => id && cancel.mutate({ id, reason })} />}
    </Panel>
  );
}
