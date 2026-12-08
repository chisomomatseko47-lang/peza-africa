import { useState } from "react";
import { Link } from "react-router";
import { Search, Package, FileText, Calculator, ShieldCheck, Clock } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { TRADE_CATEGORIES, TRADE_CATEGORY_KEYS, formatUsd, type TradeCategory } from "../../../shared/trade";
import { Page, Title, TierBadge, Loading, ErrorState, Empty, LinkButton, Input, Select } from "./ui";
import { cx } from "./format";

const PAGE = 24;

export function ProductCard({ p }: { p: { id: number; title: string; image: string | null; moq: number; unit: string; fromPriceUsd: string | null; supplierName: string; country: string; tier: string; leadTimeDaysMin: number | null; leadTimeDaysMax: number | null; sampleAvailable: boolean } }) {
  const lead = p.leadTimeDaysMin && p.leadTimeDaysMax ? `${p.leadTimeDaysMin}–${p.leadTimeDaysMax} days` : p.leadTimeDaysMin ? `${p.leadTimeDaysMin}+ days` : null;
  return (
    <Link to={`/suppliers/p/${p.id}`} className="group flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-peza-cream-dark/80 transition hover:shadow-peza focus:outline-none focus-visible:ring-2 focus-visible:ring-peza-orange">
      <div className="aspect-[4/3] bg-peza-cream">
        {p.image ? <img src={p.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Package className="h-10 w-10 text-peza-brown/20" /></div>}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <h3 className="line-clamp-2 text-[13px] font-bold leading-snug text-peza-brown">{p.title}</h3>
        <p className="mt-1.5 text-base font-extrabold text-peza-orange">{p.fromPriceUsd ? <>from {formatUsd(p.fromPriceUsd)}<span className="text-[11px] font-semibold text-gray-400"> /{p.unit}</span></> : "Ask for price"}</p>
        <p className="text-[11px] font-semibold text-gray-500">Min. order {p.moq.toLocaleString()} {p.unit}{p.moq === 1 ? "" : "s"}</p>
        <div className="mt-auto pt-2">
          <p className="truncate text-[11px] text-gray-500">{p.supplierName} · {p.country}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1"><TierBadge tier={p.tier} />{lead && <span className="inline-flex items-center gap-0.5 text-[10px] text-gray-400"><Clock className="h-3 w-3" />{lead}</span>}</div>
        </div>
      </div>
    </Link>
  );
}

export default function Discover() {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<TradeCategory | "">("");
  const [minTier, setMinTier] = useState<"" | "tier_2_exporter" | "tier_3_audited">("");
  const [pages, setPages] = useState(1);
  const query = trpc.trade.products.useQuery({ q: search || undefined, category: category || undefined, minTier: minTier || undefined, limit: PAGE * pages, offset: 0 }, { placeholderData: (prev) => prev });

  return (
    <Page>
      <Title sub="Buy wholesale direct from verified factories and traders in China, Dubai, Turkey, Europe and the USA.">B2B Suppliers Hub</Title>

      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Link to="/suppliers/rfq/new" className="flex items-center gap-3 rounded-2xl bg-peza-brown p-4 text-white"><FileText className="h-6 w-6 text-peza-gold" /><div><p className="text-sm font-extrabold">Post a request for quote</p><p className="text-xs text-white/70">Tell suppliers what you need. Compare quotes.</p></div></Link>
        <Link to="/suppliers/landed-cost" className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark"><Calculator className="h-6 w-6 text-peza-orange" /><div><p className="text-sm font-extrabold text-peza-brown">Landed cost calculator</p><p className="text-xs text-gray-500">Duty, 16% VAT and clearing in Kwacha.</p></div></Link>
        <div className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-peza-cream-dark"><ShieldCheck className="h-6 w-6 text-emerald-600" /><div><p className="text-sm font-extrabold text-peza-brown">Paid through escrow</p><p className="text-xs text-gray-500">Suppliers get paid after you accept the goods.</p></div></div>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); setPages(1); }} className="mb-3 flex gap-2">
        <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products or HS code (e.g. power bank, 8507)" className="pl-9" aria-label="Search products" /></div>
        <button className="rounded-xl bg-peza-orange px-4 text-sm font-bold text-white">Search</button>
      </form>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="no-scrollbar -mx-3 flex flex-1 gap-2 overflow-x-auto px-3 sm:mx-0 sm:px-0">
          {(["", ...TRADE_CATEGORY_KEYS] as const).map((c) => (
            <button key={c || "all"} onClick={() => { setCategory(c); setPages(1); }} className={cx("shrink-0 rounded-full border-2 px-3.5 py-1.5 text-xs font-bold transition", category === c ? "border-peza-orange bg-peza-orange text-white" : "border-peza-cream-dark bg-white text-peza-brown")}>
              {c ? TRADE_CATEGORIES[c] : "All"}
            </button>
          ))}
        </div>
        <Select value={minTier} onChange={(e) => { setMinTier(e.target.value as typeof minTier); setPages(1); }} className="!w-auto !py-1.5 text-xs" aria-label="Verification level">
          <option value="">Any verified supplier</option>
          <option value="tier_2_exporter">Verified exporters+</option>
          <option value="tier_3_audited">Factory audited only</option>
        </Select>
      </div>

      {query.isLoading ? <Loading /> : query.error ? <ErrorState message="Couldn't load products." onRetry={() => query.refetch()} /> : !query.data?.items.length ? (
        <Empty icon={Package} title={search || category || minTier ? "No products match" : "No wholesale products yet"} text={search || category || minTier ? "Try another word or category, or post a request and let suppliers come to you." : "Verified suppliers are being onboarded. Post a request for quote and suppliers will reply with prices."} action={<LinkButton to="/suppliers/rfq/new">Post a request for quote</LinkButton>} />
      ) : (
        <>
          <p className="mb-2 text-xs text-gray-500">{query.data.total.toLocaleString()} product{query.data.total === 1 ? "" : "s"}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{query.data.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          {query.data.items.length < query.data.total && <div className="mt-5 text-center"><button onClick={() => setPages((n) => n + 1)} disabled={query.isFetching} className="rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-peza-brown ring-1 ring-peza-cream-dark">{query.isFetching ? "Loading…" : "Show more"}</button></div>}
        </>
      )}
    </Page>
  );
}
