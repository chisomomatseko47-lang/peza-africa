import { useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { Briefcase, ShieldCheck, MessageCircle, CircleDollarSign, Truck, Check, Lock, Undo2, AlertTriangle } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { ORDER_STATUS_LABEL, formatUsd, type TradeOrderStatus } from "../../../shared/trade";
import { Page, Title, Card, Loading, ErrorState, Empty, OrderStatusPill, TierBadge, Button, LinkButton, Input, TextArea, Field } from "./ui";
import { day, when, cx } from "./format";

export default function TradeOrders() {
  const q = trpc.trade.myOrders.useQuery();
  return (
    <Page className="max-w-3xl">
      <Title sub="Orders you placed as a buyer and orders you're fulfilling as a supplier.">Trade orders</Title>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState message="Couldn't load your orders." onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <Empty icon={Briefcase} title="No trade orders yet" text="Accept a supplier's quote on one of your requests to open an order." action={<LinkButton to="/suppliers/rfqs" tone="ghost">See my requests</LinkButton>} />
      ) : (
        <div className="space-y-2">
          {(q.data as { id: number; orderNumber: string; title: string; quantity: number; unit: string; totalUsd: string; status: string; side: string; supplierName: string; updatedAt: Date }[]).map((o) => (
            <Link key={o.id} to={`/suppliers/orders/${o.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 hover:shadow-peza">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-gray-400">{o.orderNumber} · {o.side === "buyer" ? `from ${o.supplierName}` : "you're supplying"}</p>
                <p className="truncate text-sm font-bold text-peza-brown">{o.title}</p>
                <p className="text-xs text-gray-500">{o.quantity.toLocaleString()} {o.unit}(s) · updated {day(o.updatedAt)}</p>
              </div>
              <div className="text-right"><p className="text-sm font-extrabold text-peza-orange">{formatUsd(o.totalUsd)}</p><OrderStatusPill status={o.status} /></div>
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}

const STEPS: TradeOrderStatus[] = ["pending_deposit", "in_production", "shipped", "delivered", "completed"];
const MILESTONE: Record<string, { label: string; icon: typeof Lock; tone: string }> = {
  awaiting_funds: { label: "Waiting for payment", icon: CircleDollarSign, tone: "bg-amber-50 text-amber-800" },
  funded: { label: "Held in escrow", icon: Lock, tone: "bg-sky-50 text-sky-800" },
  released: { label: "Paid to supplier", icon: Check, tone: "bg-emerald-50 text-emerald-800" },
  refunded: { label: "Refunded to buyer", icon: Undo2, tone: "bg-stone-100 text-stone-700" },
};
const ACTION_COPY: Partial<Record<TradeOrderStatus, { button: string; tone: "primary" | "success" | "danger" | "ghost"; needs?: "note" | "tracking"; help: string }>> = {
  shipped: { button: "Mark as shipped", tone: "primary", needs: "tracking", help: "Add the bill of lading, airway bill or courier tracking number." },
  delivered: { button: "I've received the goods", tone: "success", help: "Confirm the shipment arrived. Check it before you accept it." },
  completed: { button: "Accept goods and release payment", tone: "success", help: "The supplier is paid from escrow. This can't be undone." },
  disputed: { button: "Report a problem", tone: "danger", needs: "note", help: "PEZA pauses the payment and helps both sides sort it out. Describe what went wrong." },
  cancelled: { button: "Cancel order", tone: "ghost", needs: "note", help: "Any money already in escrow is refunded to the buyer." },
  in_production: { button: "Resume production", tone: "primary", needs: "note", help: "Admin: send the order back to production." },
};
const EVENT_TEXT: Record<string, string> = { created: "Order opened", escrow_funded: "Payment received into escrow", escrow_released: "Escrow paid to the supplier", escrow_refunded: "Escrow refunded to the buyer" };

export function TradeOrder() {
  const { id } = useParams();
  const utils = trpc.useUtils();
  const q = trpc.trade.order.useQuery({ id: Number(id) });
  const [action, setAction] = useState<TradeOrderStatus | null>(null);
  const [note, setNote] = useState("");
  const [tracking, setTracking] = useState("");
  const [fund, setFund] = useState<{ id: number; ref: string } | null>(null);
  const done = () => { setAction(null); setNote(""); setTracking(""); setFund(null); utils.trade.invalidate(); };
  const setStatus = trpc.trade.setOrderStatus.useMutation({ onSuccess: (r) => { toast.success(`Order is now: ${ORDER_STATUS_LABEL[r.status]}`); done(); }, onError: (e) => toast.error(e.message) });
  const confirmFunds = trpc.trade.confirmFunds.useMutation({ onSuccess: () => { toast.success("Payment recorded"); done(); }, onError: (e) => toast.error(e.message) });

  if (q.isLoading) return <Page className="max-w-3xl"><Loading /></Page>;
  if (q.error) return <Page className="max-w-3xl"><ErrorState message={q.error.message} /></Page>;
  const { order: o, side, milestones, events, next, isAdmin } = q.data! as typeof q.data & { order: { id: number; orderNumber: string; title: string; quantity: number; unit: string; unitPriceUsd: string; goodsUsd: string; freightUsd: string; insuranceUsd: string; totalUsd: string; incoterm: string; destinationCity: string; leadTimeDays: number | null; depositPercent: number; status: TradeOrderStatus; trackingRef: string | null; createdAt: Date; supplierName: string; supplierSlug: string; supplierTier: string; buyerName: string; threadId: number | null; rfqId: number | null } };
  // The server says which side the viewer is on; a PEZA admin who isn't a party acts as "admin".
  const actAsAdmin = side === "admin" && isAdmin;
  const actions = next;
  const blocked = actions.find((a) => !a.check.ok)?.check;
  const stepIdx = STEPS.indexOf(o.status);
  const copy = action ? ACTION_COPY[action] : null;

  return (
    <Page className="max-w-3xl">
      <Card className="mb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><p className="text-xs font-bold text-gray-400">{o.orderNumber} · opened {day(o.createdAt)}</p><h1 className="text-lg font-extrabold text-peza-brown">{o.title}</h1></div>
          <OrderStatusPill status={o.status} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
          {side === "buyer" || actAsAdmin ? <><Link to={`/suppliers/s/${o.supplierSlug}`} className="font-semibold text-peza-brown underline">{o.supplierName}</Link><TierBadge tier={o.supplierTier} /></> : <span>Buyer: <b className="text-peza-brown">{o.buyerName}</b></span>}
          {actAsAdmin && <span>· Buyer: <b className="text-peza-brown">{o.buyerName}</b></span>}
        </div>
        {o.status !== "cancelled" && o.status !== "disputed" && (
          <ol className="mt-4 grid grid-cols-5 gap-1" aria-label="Order progress">
            {STEPS.map((s, i) => <li key={s} className="text-center"><div className={cx("h-1.5 rounded-full", i <= stepIdx ? "bg-peza-orange" : "bg-peza-cream-dark")} /><p className={cx("mt-1 text-[10px] font-semibold leading-tight", i <= stepIdx ? "text-peza-brown" : "text-gray-400")}>{ORDER_STATUS_LABEL[s]}</p></li>)}
          </ol>
        )}
        {o.status === "disputed" && <p className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800"><AlertTriangle className="h-4 w-4" />In dispute. Payments are frozen until PEZA resolves it.</p>}
        {o.trackingRef && <p className="mt-3 flex items-center gap-2 text-sm text-gray-700"><Truck className="h-4 w-4 text-peza-orange" />Tracking: <b>{o.trackingRef}</b></p>}
        <dl className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-peza-cream/50 p-3 text-sm sm:grid-cols-4">
          <div><dt className="text-[11px] text-gray-500">Goods</dt><dd className="font-bold text-peza-brown">{formatUsd(o.unitPriceUsd)} × {o.quantity.toLocaleString()}</dd></div>
          <div><dt className="text-[11px] text-gray-500">Freight + insurance</dt><dd className="font-bold text-peza-brown">{formatUsd(o.freightUsd)} + {formatUsd(o.insuranceUsd)}</dd></div>
          <div><dt className="text-[11px] text-gray-500">Terms</dt><dd className="font-bold text-peza-brown">{o.incoterm} {o.destinationCity}{o.leadTimeDays ? ` · ${o.leadTimeDays} days` : ""}</dd></div>
          <div><dt className="text-[11px] text-gray-500">Order total</dt><dd className="text-base font-extrabold text-peza-orange">{formatUsd(o.totalUsd)}</dd></div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          {o.threadId && !actAsAdmin && <LinkButton to={`/suppliers/deals/${o.threadId}`} tone="ghost" className="!py-2 !text-xs"><MessageCircle className="h-3.5 w-3.5" /> Deal room</LinkButton>}
          {side === "buyer" && <LinkButton to={`/suppliers/landed-cost?qty=${o.quantity}&goods=${o.goodsUsd}&freight=${o.freightUsd}&insurance=${o.insuranceUsd}`} tone="ghost" className="!py-2 !text-xs">Landed cost in Kwacha</LinkButton>}
        </div>
      </Card>

      <Card className="mb-4">
        <h2 className="mb-1 flex items-center gap-1.5 text-sm font-extrabold text-peza-brown"><ShieldCheck className="h-4 w-4 text-emerald-600" />Escrow payments</h2>
        <p className="mb-3 text-xs text-gray-500">The buyer pays PEZA, not the supplier. PEZA holds the money and pays the supplier once the buyer accepts the goods.</p>
        <ul className="space-y-2">
          {milestones.map((m) => {
            const st = MILESTONE[m.status];
            return (
              <li key={m.id} className="rounded-xl ring-1 ring-peza-cream-dark/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><p className="text-sm font-bold text-peza-brown">{m.label}</p>{m.paymentRef && <p className="text-[11px] text-gray-500">Ref {m.paymentRef}{m.fundedAt ? ` · ${when(m.fundedAt)}` : ""}</p>}</div>
                  <div className="text-right"><p className="font-extrabold text-peza-brown">{formatUsd(m.amountUsd)}</p><span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", st.tone)}><st.icon className="h-3 w-3" />{st.label}</span></div>
                </div>
                {m.status === "awaiting_funds" && side === "buyer" && !actAsAdmin && o.status !== "cancelled" && <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">Pay <b>{formatUsd(m.amountUsd)}</b> to PEZA's trade escrow account and quote <b>{o.orderNumber}</b> as the reference. PEZA will confirm here once it arrives.</p>}
                {m.status === "awaiting_funds" && actAsAdmin && o.status !== "cancelled" && o.status !== "completed" && (
                  fund?.id === m.id ? (
                    <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); confirmFunds.mutate({ milestoneId: m.id, paymentRef: fund.ref }); }}>
                      <Input autoFocus required minLength={3} value={fund.ref} onChange={(e) => setFund({ id: m.id, ref: e.target.value })} placeholder="Bank / mobile money reference" className="!py-2" />
                      <Button size="sm" tone="success" loading={confirmFunds.isPending}>Confirm</Button>
                    </form>
                  ) : <Button size="sm" tone="success" className="mt-2" onClick={() => setFund({ id: m.id, ref: "" })}>Record payment received</Button>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {actions.length > 0 && (
        <Card className="mb-4">
          <h2 className="mb-3 text-sm font-extrabold text-peza-brown">{actAsAdmin ? (o.status === "disputed" ? "Resolve dispute" : "PEZA actions") : "Next step"}</h2>
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => {
              const c = ACTION_COPY[a.to];
              return <Button key={a.to} tone={c?.tone ?? "primary"} disabled={!a.check.ok} title={a.check.ok ? undefined : a.check.message} onClick={() => setAction(a.to)}>{actAsAdmin ? `Set to: ${a.label}` : c?.button ?? a.label}</Button>;
            })}
          </div>
          {blocked && !blocked.ok && <p className="mt-2 text-xs text-gray-500">{blocked.message}</p>}
          {action && (
            <form className="mt-4 space-y-3 rounded-xl bg-peza-cream/50 p-3" onSubmit={(e) => { e.preventDefault(); setStatus.mutate({ id: o.id, to: action, note: note.trim() || undefined, trackingRef: tracking.trim() || undefined, asAdmin: actAsAdmin }); }}>
              <p className="text-sm text-gray-700">{copy?.help ?? `Move this order to “${ORDER_STATUS_LABEL[action]}”.`}</p>
              {copy?.needs === "tracking" && <Field label="Tracking / bill of lading number"><Input required value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={100} /></Field>}
              <Field label={copy?.needs === "note" || actAsAdmin ? "Reason" : "Note (optional)"}><TextArea required={copy?.needs === "note" || actAsAdmin} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className="!min-h-[60px]" /></Field>
              <div className="flex gap-2"><Button type="button" tone="ghost" onClick={() => setAction(null)}>Back</Button><Button type="submit" tone={copy?.tone === "danger" ? "danger" : "primary"} loading={setStatus.isPending}>Confirm</Button></div>
            </form>
          )}
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-sm font-extrabold text-peza-brown">History</h2>
        <ol className="relative space-y-3 border-l-2 border-peza-cream-dark pl-4">
          {(events as { id: number; action: string; toStatus: string | null; actorSide: string; actorName: string | null; note: string | null; detail: Record<string, unknown>; createdAt: Date }[]).map((e) => (
            <li key={e.id} className="text-sm">
              <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-peza-orange ring-2 ring-white" />
              <p className="font-semibold text-peza-brown">{e.action === "status" ? `Status: ${ORDER_STATUS_LABEL[e.toStatus as TradeOrderStatus] ?? e.toStatus}` : EVENT_TEXT[e.action] ?? e.action}{typeof e.detail?.amountUsd === "string" && ` · ${formatUsd(e.detail.amountUsd)}`}</p>
              <p className="text-[11px] text-gray-500">{when(e.createdAt)} · {e.actorSide === "admin" ? "PEZA" : e.actorSide}{e.actorName && e.actorSide !== "admin" ? ` (${e.actorName})` : ""}</p>
              {e.note && <p className="mt-0.5 text-xs text-gray-700">“{e.note}”</p>}
            </li>
          ))}
        </ol>
      </Card>
    </Page>
  );
}
