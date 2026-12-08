import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { FileText, Trophy, Zap, MessageCircle, Inbox, CheckCircle2 } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { TRADE_CATEGORIES, TRADE_CATEGORY_KEYS, INCOTERMS, INCOTERM_KEYS, UNITS, formatUsd, decimal, quoteTotals, rankQuotes, type TradeCategory, type Incoterm, type Unit } from "../../../shared/trade";
import { Page, Title, Card, Field, Input, Select, TextArea, Button, LinkButton, Loading, ErrorState, Empty, TierBadge } from "./ui";
import { day, cx } from "./format";

const catLabel = (c: string) => TRADE_CATEGORIES[c as TradeCategory] ?? c;
const STATUS: Record<string, string> = { open: "bg-emerald-50 text-emerald-800", awarded: "bg-sky-50 text-sky-800", closed: "bg-stone-100 text-stone-600", cancelled: "bg-stone-100 text-stone-600" };
const Pill = ({ s }: { s: string }) => <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-bold capitalize", STATUS[s] ?? "bg-stone-100 text-stone-600")}>{s}</span>;
const plusDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

// ── New RFQ ──────────────────────────────────────────────────────────────────
export function RfqNew() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const productId = params.get("productId") ? Number(params.get("productId")) : undefined;
  const supplierId = params.get("supplierId") ? Number(params.get("supplierId")) : undefined;
  const product = trpc.trade.product.useQuery({ id: productId! }, { enabled: !!productId });
  const p = product.data as { title: string; category: string; moq: number; unit: Unit; supplierName: string } | null | undefined;
  const [f, setF] = useState({ title: "", details: "", category: (params.get("category") as TradeCategory) || "electronics", quantity: params.get("qty") ?? "", unit: "piece" as Unit, targetUnitPriceUsd: "", incoterm: "CIF" as Incoterm, destinationCity: "Lusaka", neededBy: "" });
  const [touchedFromProduct, setTouched] = useState(false);
  if (p && !touchedFromProduct) { setTouched(true); setF((x) => ({ ...x, title: x.title || p.title, category: p.category as TradeCategory, unit: p.unit, quantity: x.quantity || String(p.moq) })); }
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const create = trpc.trade.createRfq.useMutation({ onSuccess: (r) => { toast.success("Request sent. You'll be notified when quotes arrive."); navigate(`/suppliers/rfq/${r.id}`); }, onError: (e) => toast.error(e.message) });
  const qty = Math.floor(Number(f.quantity));
  const belowMoq = !!p && qty > 0 && qty < p.moq;

  return (
    <Page className="max-w-2xl">
      <Title sub={p ? <>Asking <b>{p.supplierName}</b> for a binding quote.</> : supplierId ? "This request goes to one supplier only." : "Verified suppliers in this category will see your request and send quotes. Your name and phone stay private."}>Request a quote</Title>
      <Card>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate({ productId, supplierId: productId ? undefined : supplierId, title: f.title, details: f.details, category: f.category, quantity: qty, unit: f.unit, targetUnitPriceUsd: f.targetUnitPriceUsd || undefined, incoterm: f.incoterm, destinationCity: f.destinationCity, neededBy: f.neededBy || undefined }); }}>
          <Field label="What do you want to buy?"><Input required minLength={5} maxLength={140} value={f.title} onChange={set("title")} placeholder="e.g. 20000mAh power banks with USB-C" /></Field>
          <Field label="Details" hint="Colours, sizes, packaging, branding, certificates you need."><TextArea maxLength={3000} value={f.details} onChange={set("details")} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><Select value={f.category} onChange={set("category")} disabled={!!p}>{TRADE_CATEGORY_KEYS.map((c) => <option key={c} value={c}>{TRADE_CATEGORIES[c]}</option>)}</Select></Field>
            <Field label="Unit"><Select value={f.unit} onChange={set("unit")} disabled={!!p}>{UNITS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
            <Field label="Quantity" error={belowMoq ? `Minimum order is ${p!.moq}` : null}><Input required type="number" inputMode="numeric" min={p?.moq ?? 1} value={f.quantity} onChange={set("quantity")} /></Field>
            <Field label="Target price $ / unit" hint="Optional"><Input inputMode="decimal" value={f.targetUnitPriceUsd} onChange={set("targetUnitPriceUsd")} placeholder="e.g. 6.00" /></Field>
            <Field label="Delivery terms"><Select value={f.incoterm} onChange={set("incoterm")}>{INCOTERM_KEYS.map((t) => <option key={t} value={t}>{INCOTERMS[t]}</option>)}</Select></Field>
            <Field label="Deliver to (city)"><Input required value={f.destinationCity} onChange={set("destinationCity")} /></Field>
            <Field label="Needed by" hint="Optional" className="col-span-2 sm:col-span-1"><Input type="date" min={plusDays(1)} value={f.neededBy} onChange={set("neededBy")} /></Field>
          </div>
          <Button type="submit" className="w-full" loading={create.isPending} disabled={belowMoq || !(qty > 0)}><FileText className="h-4 w-4" /> Send request</Button>
        </form>
      </Card>
    </Page>
  );
}

// ── Lists ────────────────────────────────────────────────────────────────────
export default function Rfqs() {
  const mine = trpc.trade.myRfqs.useQuery();
  const sup = trpc.trade.mySupplier.useQuery();
  const verified = !!sup.data && sup.data.supplier.tier !== "unverified";
  const [tab, setTab] = useState<"mine" | "open">("mine");
  const open = trpc.trade.openRfqs.useQuery(undefined, { enabled: verified && tab === "open" });

  return (
    <Page>
      <Title action={<LinkButton to="/suppliers/rfq/new"><FileText className="h-4 w-4" /> New request</LinkButton>}>Requests for quote</Title>
      {verified && (
        <div className="mb-4 inline-flex rounded-xl bg-white p-1 ring-1 ring-peza-cream-dark">
          {([["mine", "My requests"], ["open", "Quote on requests"]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cx("rounded-lg px-3.5 py-1.5 text-sm font-bold", tab === k ? "bg-peza-brown text-white" : "text-peza-brown")}>{l}</button>)}
        </div>
      )}
      {tab === "mine" ? (
        mine.isLoading ? <Loading /> : mine.error ? <ErrorState message="Couldn't load your requests." onRetry={() => mine.refetch()} /> : !mine.data?.length ? (
          <Empty icon={FileText} title="No requests yet" text="Post what you need and verified suppliers will send you quotes to compare." action={<LinkButton to="/suppliers/rfq/new">Post a request</LinkButton>} />
        ) : (
          <div className="space-y-2">{(mine.data as { id: number; title: string; quantity: number; unit: string; status: string; quoteCount: number; bestUnitPriceUsd: string | null; createdAt: Date; supplierName: string | null; category: string }[]).map((r) => (
            <Link key={r.id} to={`/suppliers/rfq/${r.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 hover:shadow-peza">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-peza-brown">{r.title}</p>
                <p className="text-xs text-gray-500">{r.quantity.toLocaleString()} {r.unit}(s) · {catLabel(r.category)} · {day(r.createdAt)}{r.supplierName ? ` · to ${r.supplierName}` : ""}</p>
              </div>
              <div className="text-right"><Pill s={r.status} /><p className="mt-1 text-xs font-semibold text-gray-600">{r.quoteCount} quote{r.quoteCount === 1 ? "" : "s"}{r.bestUnitPriceUsd ? ` · best ${formatUsd(r.bestUnitPriceUsd)}` : ""}</p></div>
            </Link>
          ))}</div>
        )
      ) : open.isLoading ? <Loading /> : open.error ? <ErrorState message={open.error.message} /> : !open.data?.length ? <Empty icon={Inbox} title="No open requests right now" text="New buyer requests in your categories will show here." /> : (
        <div className="space-y-2">{(open.data as { id: number; title: string; quantity: number; unit: string; category: string; incoterm: string; destinationCity: string; sentToYou: boolean; myQuoteStatus: string | null; quoteCount: number; createdAt: Date }[]).map((r) => (
          <Link key={r.id} to={`/suppliers/rfq/${r.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 hover:shadow-peza">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-peza-brown">{r.sentToYou && <span className="mr-1.5 rounded bg-peza-orange px-1.5 py-0.5 text-[10px] text-white">For you</span>}{r.title}</p>
              <p className="text-xs text-gray-500">{r.quantity.toLocaleString()} {r.unit}(s) · {r.incoterm} {r.destinationCity} · {catLabel(r.category)} · {day(r.createdAt)}</p>
            </div>
            <span className="text-xs font-bold text-gray-600">{r.myQuoteStatus ? <span className="text-emerald-700">You quoted</span> : `${r.quoteCount} quote${r.quoteCount === 1 ? "" : "s"}`}</span>
          </Link>
        ))}</div>
      )}
    </Page>
  );
}

// ── Detail ───────────────────────────────────────────────────────────────────
type Quote = { id: number; supplierId: number; unitPriceUsd: string; quantity: number; incoterm: string; freightUsd: string; insuranceUsd: string; leadTimeDays: number; validUntil: string; depositPercent: number; notes: string; status: string; supplierName: string; supplierSlug: string; supplierCountry: string; supplierTier: string; threadId: number | null };
type Rfq = { id: number; title: string; details: string; category: string; quantity: number; unit: string; targetUnitPriceUsd: string | null; incoterm: Incoterm; destinationCity: string; destinationCountry: string; neededBy: string | null; status: string; expiresAt: Date; createdAt: Date; buyerFirstName: string; orderId: number | null };

export function RfqDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const q = trpc.trade.rfq.useQuery({ id: Number(id) });
  const accept = trpc.trade.acceptQuote.useMutation({ onSuccess: (r) => { toast.success(`Order ${r.orderNumber} opened`); utils.trade.invalidate(); navigate(`/suppliers/orders/${r.orderId}`); }, onError: (e) => toast.error(e.message) });
  const cancel = trpc.trade.cancelRfq.useMutation({ onSuccess: () => { toast.success("Request cancelled"); utils.trade.invalidate(); }, onError: (e) => toast.error(e.message) });
  const [confirm, setConfirm] = useState<Quote | null>(null);

  if (q.isLoading) return <Page><Loading /></Page>;
  if (q.error) return <Page><ErrorState message={q.error.message} /></Page>;
  const data = q.data!;
  const rfq = data.rfq as unknown as Rfq;

  const header = (
    <Card className="mb-4">
      <div className="flex flex-wrap items-start justify-between gap-2"><h1 className="text-lg font-extrabold text-peza-brown">{rfq.title}</h1><Pill s={rfq.status} /></div>
      <p className="mt-1 text-sm text-gray-600">{rfq.quantity.toLocaleString()} {rfq.unit}(s) · {rfq.incoterm} to {rfq.destinationCity}, {rfq.destinationCountry} · {catLabel(rfq.category)}{rfq.targetUnitPriceUsd ? ` · target ${formatUsd(rfq.targetUnitPriceUsd)}/unit` : ""}{rfq.neededBy ? ` · needed by ${day(rfq.neededBy)}` : ""}</p>
      {rfq.details && <p className="mt-2 whitespace-pre-line text-sm text-gray-700">{rfq.details}</p>}
      {data.view === "supplier" && <p className="mt-2 text-xs text-gray-400">Posted by {rfq.buyerFirstName} · closes {day(rfq.expiresAt)}</p>}
    </Card>
  );

  if (data.view === "supplier") return <Page className="max-w-3xl">{header}<QuoteForm rfq={rfq} existing={data.myQuote as Quote | null} today={data.today} /></Page>;

  const quotes = data.quotes as Quote[];
  const live = rankQuotes(quotes.filter((x) => x.status === "submitted"));
  const others = quotes.filter((x) => x.status !== "submitted");

  return (
    <Page className="max-w-4xl">
      {header}
      {rfq.orderId && <LinkButton to={`/suppliers/orders/${rfq.orderId}`} tone="dark" className="mb-4 w-full"><CheckCircle2 className="h-4 w-4" /> View your trade order</LinkButton>}
      <h2 className="mb-2 text-base font-extrabold text-peza-brown">Quotes {live.length > 0 && <span className="text-sm font-semibold text-gray-500">· cheapest first</span>}</h2>
      {!quotes.length ? <Empty icon={Inbox} title="No quotes yet" text="Verified suppliers have been told about your request. You'll get a notification when a quote arrives." /> : (
        <div className="space-y-3">
          {[...live, ...others.map((x) => ({ ...x, totalCents: quoteTotals(x).totalCents, best: false, fastest: false }))].map((x) => {
            const expired = x.validUntil < data.today;
            const canAccept = rfq.status === "open" && x.status === "submitted" && !expired;
            return (
              <Card key={x.id} className={cx(x.best && x.status === "submitted" && "ring-2 ring-peza-orange")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link to={`/suppliers/s/${x.supplierSlug}`} className="text-sm font-bold text-peza-brown hover:underline">{x.supplierName}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5"><TierBadge tier={x.supplierTier} /><span className="text-xs text-gray-500">{x.supplierCountry}</span>
                      {x.best && x.status === "submitted" && <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-peza-orange"><Trophy className="h-3 w-3" />Lowest total</span>}
                      {x.fastest && x.status === "submitted" && <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700"><Zap className="h-3 w-3" />Fastest</span>}
                      {x.status !== "submitted" && <Pill s={x.status} />}
                    </div>
                  </div>
                  <div className="text-right"><p className="text-xl font-extrabold text-peza-orange">{formatUsd(decimal(x.totalCents))}</p><p className="text-[11px] text-gray-500">{x.incoterm} total</p></div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                  <div><dt className="text-gray-400">Unit price</dt><dd className="font-bold text-peza-brown">{formatUsd(x.unitPriceUsd)} × {x.quantity.toLocaleString()}</dd></div>
                  <div><dt className="text-gray-400">Freight + insurance</dt><dd className="font-bold text-peza-brown">{formatUsd(decimal(quoteTotals(x).freightCents + quoteTotals(x).insuranceCents))}</dd></div>
                  <div><dt className="text-gray-400">Lead time</dt><dd className="font-bold text-peza-brown">{x.leadTimeDays} days</dd></div>
                  <div><dt className="text-gray-400">Deposit</dt><dd className="font-bold text-peza-brown">{x.depositPercent}%</dd></div>
                  <div><dt className="text-gray-400">Valid until</dt><dd className={cx("font-bold", expired ? "text-rose-600" : "text-peza-brown")}>{day(x.validUntil)}{expired && " (expired)"}</dd></div>
                </dl>
                {x.notes && <p className="mt-2 rounded-lg bg-peza-cream/50 px-3 py-2 text-xs text-gray-700">{x.notes}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {canAccept && <Button size="sm" tone="success" onClick={() => setConfirm(x)}>Accept quote</Button>}
                  {x.threadId && <LinkButton to={`/suppliers/deals/${x.threadId}`} tone="ghost" className="!py-1.5 !text-xs"><MessageCircle className="h-3.5 w-3.5" /> Negotiate</LinkButton>}
                  <LinkButton to={`/suppliers/landed-cost?qty=${x.quantity}&goods=${decimal(quoteTotals(x).goodsCents)}&freight=${x.freightUsd}&insurance=${x.insuranceUsd}`} tone="ghost" className="!py-1.5 !text-xs">Landed cost</LinkButton>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {rfq.status === "open" && <button onClick={() => cancel.mutate({ id: rfq.id })} disabled={cancel.isPending} className="mt-6 text-sm font-semibold text-rose-600 underline">Cancel this request</button>}

      {confirm && (
        <div role="dialog" aria-modal className="fixed inset-0 z-50 grid place-items-end bg-black/40 sm:place-items-center" onClick={() => setConfirm(null)}>
          <div className="w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-extrabold text-peza-brown">Accept {confirm.supplierName}'s quote?</h3>
            <p className="mt-2 text-sm text-gray-600">This opens a binding trade order for <b>{formatUsd(decimal(quoteTotals(confirm).totalCents))}</b> ({confirm.incoterm}). Other quotes will be declined.</p>
            <ul className="mt-3 space-y-1 text-sm text-gray-700"><li>1. Pay the {confirm.depositPercent}% deposit into PEZA escrow. Production starts once PEZA confirms it.</li>{confirm.depositPercent < 100 && <li>2. Pay the balance before the goods ship. It stays in escrow.</li>}<li>{confirm.depositPercent < 100 ? 3 : 2}. The supplier is paid only after you accept the goods.</li></ul>
            <div className="mt-5 flex gap-2"><Button tone="ghost" className="flex-1" onClick={() => setConfirm(null)}>Not yet</Button><Button tone="success" className="flex-1" loading={accept.isPending} onClick={() => accept.mutate({ quoteId: confirm.id })}>Accept and open order</Button></div>
          </div>
        </div>
      )}
    </Page>
  );
}

function QuoteForm({ rfq, existing, today }: { rfq: Rfq; existing: Quote | null; today: string }) {
  const utils = trpc.useUtils();
  const navigate = useNavigate();
  const [f, setF] = useState({ unitPriceUsd: existing?.unitPriceUsd ?? "", quantity: String(existing?.quantity ?? rfq.quantity), incoterm: (existing?.incoterm ?? rfq.incoterm) as Incoterm, freightUsd: existing?.freightUsd ?? "0", insuranceUsd: existing?.insuranceUsd ?? "0", leadTimeDays: String(existing?.leadTimeDays ?? ""), validUntil: existing?.validUntil && existing.validUntil >= today ? existing.validUntil : plusDays(14), depositPercent: String(existing?.depositPercent ?? 30), notes: existing?.notes ?? "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = trpc.trade.submitQuote.useMutation({ onSuccess: (r) => { toast.success(r.revised ? "Quote updated" : "Quote sent to the buyer"); utils.trade.invalidate(); navigate(`/suppliers/deals/${r.threadId}`); }, onError: (e) => toast.error(e.message) });
  const withdraw = trpc.trade.withdrawQuote.useMutation({ onSuccess: () => { toast.success("Quote withdrawn"); utils.trade.invalidate(); }, onError: (e) => toast.error(e.message) });
  const locked = !!existing && (existing.status === "accepted" || existing.status === "declined");
  const valid = /^\d+(\.\d{1,2})?$/;
  const total = valid.test(f.unitPriceUsd) && Number(f.quantity) >= 1 && valid.test(f.freightUsd || "0") && valid.test(f.insuranceUsd || "0") ? quoteTotals({ unitPriceUsd: f.unitPriceUsd, quantity: Math.floor(Number(f.quantity)), freightUsd: f.freightUsd || "0", insuranceUsd: f.insuranceUsd || "0" }).totalCents : null;

  if (locked) return <Card><p className="text-sm font-semibold text-peza-brown">Your quote was {existing!.status}.</p>{existing!.threadId && <LinkButton to={`/suppliers/deals/${existing!.threadId}`} tone="ghost" className="mt-3">Open the conversation</LinkButton>}</Card>;
  if (rfq.status !== "open") return <Card><p className="text-sm font-semibold text-peza-brown">This request is closed.</p></Card>;

  return (
    <Card>
      <h2 className="mb-1 text-base font-extrabold text-peza-brown">{existing?.status === "submitted" ? "Update your quote" : "Send a binding quote"}</h2>
      <p className="mb-4 text-xs text-gray-500">If the buyer accepts, these exact figures become the order. The buyer pays into PEZA escrow; you're paid after they accept the goods.</p>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit.mutate({ rfqId: rfq.id, unitPriceUsd: f.unitPriceUsd, quantity: Math.floor(Number(f.quantity)), incoterm: f.incoterm, freightUsd: f.freightUsd || "0", insuranceUsd: f.insuranceUsd || "0", leadTimeDays: Math.floor(Number(f.leadTimeDays)), validUntil: f.validUntil, depositPercent: Math.floor(Number(f.depositPercent)), notes: f.notes }); }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Unit price $"><Input required inputMode="decimal" value={f.unitPriceUsd} onChange={set("unitPriceUsd")} placeholder="6.20" /></Field>
          <Field label="Quantity"><Input required type="number" min={1} value={f.quantity} onChange={set("quantity")} /></Field>
          <Field label="Incoterm"><Select value={f.incoterm} onChange={set("incoterm")}>{INCOTERM_KEYS.map((t) => <option key={t}>{t}</option>)}</Select></Field>
          <Field label="Lead time (days)"><Input required type="number" min={1} max={365} value={f.leadTimeDays} onChange={set("leadTimeDays")} /></Field>
          <Field label="Freight $" hint={f.incoterm === "EXW" || f.incoterm === "FOB" ? "Usually 0 for EXW/FOB" : "To the destination"}><Input inputMode="decimal" value={f.freightUsd} onChange={set("freightUsd")} /></Field>
          <Field label="Insurance $"><Input inputMode="decimal" value={f.insuranceUsd} onChange={set("insuranceUsd")} /></Field>
          <Field label="Deposit %" hint="10–100% paid before production"><Input required type="number" min={10} max={100} value={f.depositPercent} onChange={set("depositPercent")} /></Field>
          <Field label="Valid until"><Input required type="date" min={today} value={f.validUntil} onChange={set("validUntil")} /></Field>
        </div>
        <Field label="Notes for the buyer"><TextArea maxLength={2000} value={f.notes} onChange={set("notes")} placeholder="Packaging, branding, payment notes, certificates…" /></Field>
        <div className="flex items-center justify-between rounded-xl bg-peza-cream/60 px-4 py-3"><span className="text-sm font-bold text-peza-brown">Quote total</span><span className="text-lg font-extrabold text-peza-orange">{total !== null ? formatUsd(decimal(total)) : "—"}</span></div>
        <Button type="submit" className="w-full" loading={submit.isPending}>{existing?.status === "submitted" ? "Update quote" : "Send quote"}</Button>
        {existing?.status === "submitted" && <button type="button" onClick={() => withdraw.mutate({ quoteId: existing.id })} className="w-full text-sm font-semibold text-rose-600 underline">Withdraw quote</button>}
      </form>
    </Card>
  );
}
