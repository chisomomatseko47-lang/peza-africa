import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { Package, MessageCircle, FileText, Calculator, Boxes, Ship, MapPin, FlaskConical } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { priceForQuantity, shipmentSize, formatUsd, INCOTERMS, TRADE_CATEGORIES, type Incoterm, type TradeCategory, type PriceTier } from "../../../shared/trade";
import { Page, TierBadge, Loading, ErrorState, Empty, Card, Button, LinkButton, Input } from "./ui";
import { cx } from "./format";

export default function ProductPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const q = trpc.trade.product.useQuery({ id: Number(id) }, { enabled: Number.isInteger(Number(id)) });
  const [qtyText, setQtyText] = useState("");
  const [img, setImg] = useState(0);
  const start = trpc.trade.startThread.useMutation({ onSuccess: (r) => navigate(`/suppliers/deals/${r.id}`), onError: (e) => toast.error(e.message) });

  const p = q.data as (NonNullable<typeof q.data> & {
    id: number; title: string; description: string; category: string; hsCode: string | null; images: string[]; moq: number; unit: string; unitWeightKg: number | null; unitsPerCarton: number | null;
    cartonLengthCm: number | null; cartonWidthCm: number | null; cartonHeightCm: number | null; cartonWeightKg: number | null; incoterms: Incoterm[]; originPort: string | null; leadTimeDaysMin: number | null; leadTimeDaysMax: number | null;
    sampleAvailable: boolean; samplePriceUsd: string | null; supplierId: number; supplierName: string; supplierSlug: string; country: string; city: string; tier: string; tiers: PriceTier[]; status: string; responseHours: number | null;
  }) | null | undefined;

  const qty = qtyText === "" ? p?.moq ?? 0 : Math.floor(Number(qtyText));
  const quote = useMemo(() => (p ? priceForQuantity(p.tiers, p.moq, qty) : null), [p, qty]);
  const size = useMemo(() => (p && quote?.ok ? shipmentSize(p, qty) : null), [p, quote, qty]);

  if (q.isLoading) return <Page><Loading /></Page>;
  if (q.error) return <Page><ErrorState message="Couldn't load this product." onRetry={() => q.refetch()} /></Page>;
  if (!p) return <Page><Empty icon={Package} title="Product not found" text="It may have been removed, or the supplier isn't verified yet." action={<LinkButton to="/suppliers" tone="ghost">Back to the hub</LinkButton>} /></Page>;

  const requireAuth = (fn: () => void) => (isAuthenticated ? fn() : navigate(`/login?redirect=${encodeURIComponent(location.pathname)}`));
  const unitPlural = `${p.unit}${p.unit.endsWith("s") ? "" : "s"}`;
  const rfqLink = `/suppliers/rfq/new?productId=${p.id}&qty=${quote?.ok ? qty : p.moq}`;
  const landedLink = quote?.ok ? `/suppliers/landed-cost?qty=${qty}&goods=${quote.totalUsd}` : "/suppliers/landed-cost";

  return (
    <Page>
      {!p.isPublic && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">{p.isOwner ? (p.status !== "active" ? "This product is a draft. Only you can see it." : "Buyers can't see this yet: your business must be verified first.") : "Not visible to buyers."}</p>}
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <div className="aspect-square overflow-hidden rounded-2xl bg-peza-cream ring-1 ring-peza-cream-dark/80">
            {p.images[img] ? <img src={p.images[img]} alt={p.title} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Package className="h-16 w-16 text-peza-brown/20" /></div>}
          </div>
          {p.images.length > 1 && <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">{p.images.map((src, i) => <button key={src} onClick={() => setImg(i)} aria-label={`Photo ${i + 1}`} className={cx("h-16 w-16 shrink-0 overflow-hidden rounded-xl ring-2", i === img ? "ring-peza-orange" : "ring-transparent")}><img src={src} alt="" className="h-full w-full object-cover" /></button>)}</div>}
        </div>

        <div className="space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-peza-orange">{TRADE_CATEGORIES[p.category as TradeCategory] ?? p.category}{p.hsCode && <span className="ml-2 text-gray-400">HS {p.hsCode}</span>}</p>
            <h1 className="mt-1 text-xl font-extrabold leading-snug text-peza-brown sm:text-2xl">{p.title}</h1>
            <Link to={`/suppliers/s/${p.supplierSlug}`} className="mt-2 inline-flex flex-wrap items-center gap-2 text-sm font-semibold text-peza-brown hover:underline">{p.supplierName} <span className="inline-flex items-center gap-0.5 font-normal text-gray-500"><MapPin className="h-3.5 w-3.5" />{p.city}, {p.country}</span><TierBadge tier={p.tier} /></Link>
          </div>

          <Card className="!p-0 overflow-hidden">
            <table className="w-full text-sm">
              <caption className="bg-peza-cream/60 px-4 py-2 text-left text-xs font-bold uppercase tracking-wide text-peza-brown/70">Wholesale price per {p.unit}</caption>
              <tbody>
                {p.tiers.map((t, i) => (
                  <tr key={t.minQty} className={cx("border-t border-peza-cream-dark/60", quote?.ok && quote.tierIndex === i && "bg-orange-50")}>
                    <td className="px-4 py-2.5 font-semibold text-gray-600">{t.minQty.toLocaleString()}{t.maxQty ? `–${t.maxQty.toLocaleString()}` : "+"} {unitPlural}</td>
                    <td className="px-4 py-2.5 text-right text-base font-extrabold text-peza-orange">{formatUsd(t.unitPriceUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card>
            <label className="block text-xs font-bold text-gray-600" htmlFor="qty">How many {unitPlural}? <span className="font-normal text-gray-400">(minimum {p.moq.toLocaleString()})</span></label>
            <div className="mt-1 flex items-center gap-2">
              <Input id="qty" type="number" inputMode="numeric" min={p.moq} step={1} value={qtyText} placeholder={String(p.moq)} onChange={(e) => setQtyText(e.target.value)} className="max-w-[160px] text-lg" />
              <span className="text-sm text-gray-500">{unitPlural}</span>
            </div>
            {quote && !quote.ok && <p className="mt-2 text-sm font-semibold text-rose-600">{quote.message}</p>}
            {quote?.ok && (
              <div className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between"><span className="text-gray-500">Unit price</span><span className="font-bold text-peza-brown">{formatUsd(quote.unitPriceUsd)}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Goods total ({p.incoterms[0]})</span><span className="text-lg font-extrabold text-peza-orange">{formatUsd(quote.totalUsd)}</span></div>
                {quote.nextTier && <p className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">Order {quote.nextTier.minQty.toLocaleString()}+ to pay {formatUsd(quote.nextTier.unitPriceUsd)} each.</p>}
                {size && <p className="flex items-center gap-1.5 pt-1 text-xs text-gray-500"><Boxes className="h-3.5 w-3.5" />{size.cartons} carton{size.cartons === 1 ? "" : "s"} · {size.cbm} m³ · {size.grossKg ? `${size.grossKg} kg gross` : "weight not given"} · air chargeable {size.chargeableAirKg} kg</p>}
              </div>
            )}
            <p className="mt-3 text-[11px] text-gray-400">Freight, insurance and the final price are confirmed in the supplier's quote. You pay into PEZA escrow, not to the supplier directly.</p>
            {!p.isOwner && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Button onClick={() => requireAuth(() => navigate(rfqLink))} disabled={!p.isPublic}><FileText className="h-4 w-4" /> Request a quote</Button>
                <Button tone="ghost" loading={start.isPending} disabled={!p.isPublic} onClick={() => requireAuth(() => start.mutate({ supplierId: p.supplierId, productId: p.id }))}><MessageCircle className="h-4 w-4" /> Message supplier</Button>
                <LinkButton to={landedLink} tone="ghost" className="sm:col-span-2"><Calculator className="h-4 w-4" /> Estimate landed cost in Kwacha</LinkButton>
              </div>
            )}
            {p.isOwner && <LinkButton to={`/suppliers/sell/product/${p.id}`} tone="dark" className="mt-3 w-full">Edit product</LinkButton>}
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        {p.description && <Card><h2 className="mb-2 text-sm font-extrabold text-peza-brown">About this product</h2><p className="whitespace-pre-line text-sm text-gray-700">{p.description}</p></Card>}
        <Card>
          <h2 className="mb-2 text-sm font-extrabold text-peza-brown">Trade details</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
            <Spec label="Incoterms" value={<span className="flex flex-wrap gap-1">{p.incoterms.map((t) => <span key={t} title={INCOTERMS[t]} className="rounded bg-peza-cream px-1.5 py-0.5 text-xs font-bold text-peza-brown">{t}</span>)}</span>} />
            <Spec label="Lead time" value={p.leadTimeDaysMin ? `${p.leadTimeDaysMin}${p.leadTimeDaysMax ? `–${p.leadTimeDaysMax}` : "+"} days` : "Ask supplier"} />
            <Spec label="Ships from" value={p.originPort ? <span className="inline-flex items-center gap-1"><Ship className="h-3.5 w-3.5" />{p.originPort}</span> : p.city} />
            <Spec label="Unit weight" value={p.unitWeightKg ? `${p.unitWeightKg} kg` : "—"} />
            <Spec label="Per carton" value={p.unitsPerCarton ? `${p.unitsPerCarton} ${unitPlural}` : "—"} />
            <Spec label="Carton size" value={p.cartonLengthCm && p.cartonWidthCm && p.cartonHeightCm ? `${p.cartonLengthCm} × ${p.cartonWidthCm} × ${p.cartonHeightCm} cm` : "—"} />
            <Spec label="Carton weight" value={p.cartonWeightKg ? `${p.cartonWeightKg} kg` : "—"} />
            <Spec label="Samples" value={p.sampleAvailable ? <span className="inline-flex items-center gap-1"><FlaskConical className="h-3.5 w-3.5" />{Number(p.samplePriceUsd) > 0 ? formatUsd(p.samplePriceUsd) : "Free"}</span> : "Not offered"} />
          </dl>
        </Card>
      </div>
    </Page>
  );
}

const Spec = ({ label, value }: { label: string; value: ReactNode }) => <div><dt className="text-[11px] font-bold uppercase text-gray-400">{label}</dt><dd className="font-semibold text-peza-brown">{value}</dd></div>;
