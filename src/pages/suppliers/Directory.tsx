import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { Factory, MapPin, Search, MessageCircle, FileText, Clock, Globe2, Package } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { TRADE_CATEGORIES, VERIFICATION_TIERS, DEAL_LANGUAGES, type TradeCategory, type VerificationTier, type DealLanguage } from "../../../shared/trade";
import { Page, Title, TierBadge, Loading, ErrorState, Empty, Input, Card, Button, LinkButton } from "./ui";
import { day, cx } from "./format";
import { ProductCard } from "./Discover";

const BUSINESS_TYPE: Record<string, string> = { manufacturer: "Manufacturer", trading_company: "Trading company", wholesaler: "Wholesaler", exporter: "Exporter" };
const catLabel = (c: string) => TRADE_CATEGORIES[c as TradeCategory] ?? c;

export default function Directory() {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const list = trpc.trade.suppliers.useQuery({ q: search || undefined, verifiedOnly, limit: 60, offset: 0 });

  return (
    <Page>
      <Title sub="Every supplier shows what PEZA has checked. Unverified businesses can't sell or quote until they're verified.">Suppliers</Title>
      <form onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }} className="mb-3 flex gap-2">
        <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or city" className="pl-9" aria-label="Search suppliers" /></div>
        <button className="rounded-xl bg-peza-orange px-4 text-sm font-bold text-white">Search</button>
      </form>
      <label className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-peza-brown"><input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} className="h-4 w-4 accent-peza-orange" /> Verified suppliers only</label>

      <details className="mb-4 rounded-2xl bg-white p-4 text-sm ring-1 ring-peza-cream-dark/80">
        <summary className="cursor-pointer font-bold text-peza-brown">What do the badges mean?</summary>
        <ul className="mt-3 space-y-2">
          {(Object.keys(VERIFICATION_TIERS) as VerificationTier[]).map((t) => <li key={t} className="flex flex-wrap items-center gap-2"><TierBadge tier={t} /><span className="text-gray-600">{VERIFICATION_TIERS[t].evidence || "PEZA hasn't checked this business. It can't sell or quote yet."}</span></li>)}
        </ul>
      </details>

      {list.isLoading ? <Loading /> : list.error ? <ErrorState message="Couldn't load suppliers." onRetry={() => list.refetch()} /> : !list.data?.length ? (
        <Empty title="No suppliers found" text={verifiedOnly ? "Untick “verified only” to see businesses still waiting for checks." : "Try a different search."} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.data.map((s) => (
            <Link key={s.id} to={`/suppliers/s/${s.slug}`} className="flex gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark/80 transition hover:shadow-peza focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-peza-cream">{s.image ? <img src={s.image} alt="" className="h-full w-full object-cover" /> : <Factory className="h-6 w-6 text-peza-brown/30" />}</div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-bold text-peza-brown">{s.name}</h3>
                <p className="flex items-center gap-1 text-xs text-gray-500"><MapPin className="h-3 w-3" />{s.city}, {s.country} · {BUSINESS_TYPE[s.businessType] ?? s.businessType}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><TierBadge tier={s.tier} />{s.productCount > 0 && <span className="text-[11px] font-semibold text-gray-500">{s.productCount} product{s.productCount === 1 ? "" : "s"}</span>}{s.reviewCount > 0 && <span className="text-[11px] font-semibold text-peza-orange">★ {Number(s.rating).toFixed(1)} ({s.reviewCount})</span>}</div>
                {s.description && <p className="mt-1.5 line-clamp-2 text-xs text-gray-600">{s.description}</p>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}

export function SupplierProfile() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const s = trpc.trade.supplier.useQuery({ slug });
  const products = trpc.trade.products.useQuery({ supplierId: s.data?.id as number, limit: 60, offset: 0 }, { enabled: !!s.data?.id });
  const start = trpc.trade.startThread.useMutation({ onSuccess: (r) => navigate(`/suppliers/deals/${r.id}`), onError: (e) => toast.error(e.message) });

  if (s.isLoading) return <Page><Loading /></Page>;
  if (s.error) return <Page><ErrorState message="Couldn't load this supplier." onRetry={() => s.refetch()} /></Page>;
  if (!s.data) return <Page><Empty title="Supplier not found" action={<LinkButton to="/suppliers/directory" tone="ghost">Browse suppliers</LinkButton>} /></Page>;
  const d = s.data as typeof s.data & { name: string; city: string; country: string; category: string; description: string | null; image: string | null; businessType: string; yearEstablished: number | null; exportMarkets: string[]; languages: string[]; responseHours: number | null; verifiedAt: Date | null; createdAt: Date };
  const signIn = () => navigate(`/login?redirect=${encodeURIComponent(location.pathname)}`);

  return (
    <Page>
      <Card className="mb-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-peza-cream">{d.image ? <img src={d.image} alt="" className="h-full w-full object-cover" /> : <Factory className="h-8 w-8 text-peza-brown/30" />}</div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold text-peza-brown">{d.name}</h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500"><span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{d.city}, {d.country}</span><span>{BUSINESS_TYPE[d.businessType] ?? d.businessType}</span><span>{catLabel(d.category)}</span></p>
            <div className="mt-2 flex flex-wrap items-center gap-2"><TierBadge tier={d.tier} size="md" />{d.verifiedAt && <span className="text-xs text-gray-500">Checked {day(d.verifiedAt)}</span>}</div>
          </div>
          {!d.isOwner && (
            <div className="flex gap-2 sm:flex-col">
              <Button disabled={!d.canMessage} loading={start.isPending} onClick={() => (isAuthenticated ? start.mutate({ supplierId: d.id }) : signIn())}><MessageCircle className="h-4 w-4" /> Message</Button>
              <Button tone="ghost" disabled={!d.canMessage} onClick={() => navigate(`/suppliers/rfq/new?supplierId=${d.id}&category=${d.category}`)}><FileText className="h-4 w-4" /> Request quote</Button>
            </div>
          )}
          {d.isOwner && <LinkButton to="/suppliers/sell" tone="ghost">Manage my business</LinkButton>}
        </div>
        {!d.canMessage && !d.isOwner && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">This business isn't verified on PEZA yet, so you can't message it or order from it here.</p>}
        {d.description && <p className="mt-4 whitespace-pre-line text-sm text-gray-700">{d.description}</p>}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {d.yearEstablished && <div><dt className="text-[11px] font-bold uppercase text-gray-400">Established</dt><dd className="font-semibold text-peza-brown">{d.yearEstablished}</dd></div>}
          {d.responseHours && <div><dt className="text-[11px] font-bold uppercase text-gray-400">Replies within</dt><dd className="flex items-center gap-1 font-semibold text-peza-brown"><Clock className="h-3.5 w-3.5" />{d.responseHours} h</dd></div>}
          {d.languages?.length > 0 && <div><dt className="text-[11px] font-bold uppercase text-gray-400">Languages</dt><dd className="font-semibold text-peza-brown">{d.languages.map((l) => DEAL_LANGUAGES[l as DealLanguage]?.split(" ")[0] ?? l).join(", ")}</dd></div>}
          {d.exportMarkets?.length > 0 && <div><dt className="text-[11px] font-bold uppercase text-gray-400">Exports to</dt><dd className="flex items-center gap-1 font-semibold text-peza-brown"><Globe2 className="h-3.5 w-3.5" />{d.exportMarkets.join(", ")}</dd></div>}
        </dl>
      </Card>
      <h2 className="mb-2 text-base font-extrabold text-peza-brown">Products</h2>
      {products.isLoading && d.canMessage ? <Loading /> : !products.data?.items.length ? <Empty icon={Package} title="No products listed" text={d.canMessage ? "Ask this supplier for a quote instead." : undefined} /> : (
        <div className={cx("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4")}>{products.data.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      )}
    </Page>
  );
}
