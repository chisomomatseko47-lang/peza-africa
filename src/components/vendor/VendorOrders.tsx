import { useState } from "react";
import { toast } from "sonner";
import { ClipboardList, MapPin, Phone, PackageCheck, Truck, CheckCircle2, Bike } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { formatK } from "@/lib/money";

type Filter = "open" | "pending" | "packed" | "shipped" | "delivered" | "all";
type Action = "pack" | "ship" | "deliver";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "open", label: "To do" },
  { key: "pending", label: "New" },
  { key: "packed", label: "Packed" },
  { key: "shipped", label: "On the way" },
  { key: "delivered", label: "Delivered" },
  { key: "all", label: "All" },
];

const STATUS_STYLE: Record<string, { label: string; className: string }> = {
  pending: { label: "New", className: "bg-amber-50 text-amber-700" },
  packed: { label: "Packed", className: "bg-teal-50 text-teal-700" },
  shipped: { label: "On the way", className: "bg-blue-50 text-blue-700" },
  delivered: { label: "Delivered", className: "bg-green-50 text-green-700" },
  cancelled: { label: "Cancelled", className: "bg-red-50 text-red-700" },
};

const EMPTY_TEXT: Record<Filter, string> = {
  open: "Nothing to do right now. New orders will show here as soon as a customer buys one of your products.",
  pending: "No new orders waiting to be packed.",
  packed: "No packed orders waiting to go out.",
  shipped: "No orders on the way.",
  delivered: "No delivered orders yet.",
  all: "No orders yet. Share your products on WhatsApp to get your first sale.",
};

function waLink(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}

export default function VendorOrders() {
  const [filter, setFilter] = useState<Filter>("open");
  const [confirmingCash, setConfirmingCash] = useState<number | null>(null);
  const [cashChecked, setCashChecked] = useState(false);
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.vendor.orders.useQuery({ filter });
  const update = trpc.vendor.updateFulfilment.useMutation({
    onSuccess: (res) => {
      const msg = { packed: "Marked as packed", shipped: "Marked as on the way", delivered: "Marked as delivered" }[res.itemStatus as "packed" | "shipped" | "delivered"] ?? "Updated";
      toast.success(res.orderStatus === "delivered" ? `${msg}. Order complete.` : msg);
      setConfirmingCash(null);
      setCashChecked(false);
      utils.vendor.orders.invalidate();
      utils.vendor.salesSummary.invalidate();
      utils.vendor.topProducts.invalidate();
    },
    onError: (err) => toast.error(err.message || "Couldn't update the order"),
  });

  function run(orderId: number, action: Action, cashCollected?: boolean) {
    update.mutate({ orderId, action, cashCollected });
  }

  const counts = data?.counts;
  const orders = data?.orders ?? [];

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-6">
      <div className="flex items-center gap-2 mb-3">
        <ClipboardList className="w-5 h-5 text-peza-orange" />
        <h2 className="font-extrabold text-peza-brown">Orders</h2>
        {!!counts?.pending && <span className="ml-auto text-xs font-bold bg-peza-orange text-white rounded-full px-2.5 py-0.5">{counts.pending} new</span>}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-3 -mx-1 px-1">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)} className={`shrink-0 text-xs font-bold px-3 py-1.5 rounded-full border ${filter === f.key ? "bg-peza-brown text-white border-peza-brown" : "bg-white text-peza-brown border-gray-200"}`}>
            {f.label}
            {counts && f.key in counts && counts[f.key as keyof typeof counts] > 0 ? ` (${counts[f.key as keyof typeof counts]})` : ""}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-400 py-6 text-center">Loading orders…</p>
      ) : orders.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">{EMPTY_TEXT[filter]}</p>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => {
            const status = o.orderStatus === "pending" ? { label: "Awaiting confirmation", className: "bg-gray-100 text-gray-600" } : STATUS_STYLE[o.myStatus] ?? STATUS_STYLE.pending;
            const busy = update.isPending && update.variables?.orderId === o.orderId;
            const wa = waLink(o.deliveryPhone);
            const canAct = o.orderStatus !== "pending";
            return (
              <div key={o.orderId} className="border border-gray-100 rounded-xl p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-peza-brown truncate">{o.orderNumber}</p>
                    <p className="text-xs text-gray-400">
                      {new Date(o.createdAt).toLocaleString("en-ZM", { timeZone: "Africa/Lusaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {o.buyerName}
                    </p>
                  </div>
                  <span className={`shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full ${status.className}`}>{status.label}</span>
                </div>

                <ul className="mt-2 space-y-1">
                  {o.items.map((i) => (
                    <li key={i.id} className="flex justify-between gap-2 text-sm">
                      <span className="truncate text-peza-brown">{i.productName} <span className="text-gray-400">x{i.quantity}</span></span>
                      <span className="shrink-0 text-gray-600">{formatK(i.total)}</span>
                    </li>
                  ))}
                </ul>

                {o.collectAmount !== null ? (
                  <div className="border-t border-gray-100 mt-2 pt-2 text-sm space-y-0.5">
                    <div className="flex justify-between text-gray-500"><span>Delivery fee (yours if you deliver)</span><span>{formatK(o.deliveryFee)}</span></div>
                    <div className="flex justify-between font-bold"><span className="text-peza-brown">{o.isCashOnDelivery ? "Collect from customer" : "Order total"}</span><span className="text-peza-orange">{formatK(o.collectAmount)}</span></div>
                  </div>
                ) : (
                  <div className="flex justify-between text-sm font-bold border-t border-gray-100 mt-2 pt-2">
                    <span className="text-peza-brown">Your items</span>
                    <span className="text-peza-orange">{formatK(o.myTotal)}</span>
                  </div>
                )}

                <div className="mt-2 space-y-1 text-xs text-gray-500">
                  {o.deliveryAddress && <p className="flex gap-1.5"><MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />{o.deliveryAddress}</p>}
                  {o.deliveryPhone && (
                    <p className="flex gap-1.5 items-center"><Phone className="w-3.5 h-3.5 shrink-0" />
                      {wa ? <a href={wa} target="_blank" rel="noreferrer" className="text-green-600 font-semibold">{o.deliveryPhone} · WhatsApp</a> : o.deliveryPhone}
                    </p>
                  )}
                  {o.riderAssigned ? <p className="flex gap-1.5 items-center text-blue-600"><Bike className="w-3.5 h-3.5" />A PEZA rider is delivering this order.</p>
                    : o.isMultiSeller && o.myStatus !== "delivered" && <p className="flex gap-1.5 items-center text-blue-600"><Bike className="w-3.5 h-3.5" />Has items from other sellers. Pack yours and a PEZA rider will collect them and deliver everything in one trip.</p>}
                </div>

                {!canAct && <p className="mt-3 text-xs text-gray-400">You can start packing once PEZA confirms this order.</p>}

                {canAct && confirmingCash === o.orderId ? (
                  <div className="mt-3 rounded-xl bg-amber-50 p-3 space-y-2">
                    <label className="flex items-start gap-2 text-sm text-peza-brown">
                      <input type="checkbox" checked={cashChecked} onChange={(e) => setCashChecked(e.target.checked)} className="mt-1" />
                      I have received {formatK(o.collectAmount ?? o.myTotal)} from the customer (cash or mobile money).
                    </label>
                    <div className="flex gap-2">
                      <button disabled={!cashChecked || busy} onClick={() => run(o.orderId, "deliver", true)} className="flex-1 bg-green-600 text-white text-sm font-bold py-2 rounded-lg disabled:opacity-50">Confirm delivered</button>
                      <button onClick={() => { setConfirmingCash(null); setCashChecked(false); }} className="px-3 py-2 rounded-lg border border-gray-200 text-sm font-semibold text-peza-brown">Cancel</button>
                    </div>
                  </div>
                ) : canAct && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {o.myStatus === "packed" && (o.isMultiSeller || o.riderAssigned) && <p className="text-xs text-teal-700 font-semibold">Packed. Waiting for the PEZA rider.</p>}
                    {o.myStatus === "pending" && (
                      <button disabled={busy} onClick={() => run(o.orderId, "pack")} className="flex-1 min-w-[8rem] flex items-center justify-center gap-1.5 bg-peza-orange text-white text-sm font-bold py-2 rounded-lg disabled:opacity-60"><PackageCheck className="w-4 h-4" /> Mark packed</button>
                    )}
                    {(o.myStatus === "pending" || o.myStatus === "packed") && !o.riderAssigned && !o.isMultiSeller && (
                      <button disabled={busy} onClick={() => run(o.orderId, "ship")} className={`flex-1 min-w-[8rem] flex items-center justify-center gap-1.5 text-sm font-bold py-2 rounded-lg disabled:opacity-60 ${o.myStatus === "packed" ? "bg-peza-orange text-white" : "border border-peza-orange text-peza-orange"}`}><Truck className="w-4 h-4" /> I'm delivering it</button>
                    )}
                    {o.myStatus === "shipped" && !o.riderAssigned && !o.isMultiSeller && (
                      <button disabled={busy} onClick={() => (o.isCashOnDelivery ? setConfirmingCash(o.orderId) : run(o.orderId, "deliver"))} className="flex-1 flex items-center justify-center gap-1.5 bg-green-600 text-white text-sm font-bold py-2 rounded-lg disabled:opacity-60"><CheckCircle2 className="w-4 h-4" /> Mark delivered</button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
