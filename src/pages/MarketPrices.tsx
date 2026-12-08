import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { TrendingUp, TrendingDown, Minus, Smartphone } from "lucide-react";

type MarketRow = { id: number; item: string; price: string; change: string; isUp: boolean | null; source: string; updatedAt: string | Date };

const dateFmt = new Intl.DateTimeFormat("en-ZM", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lusaka" });
const formatDate = (d: string | Date) => {
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? "" : dateFmt.format(date);
};

function PriceRow({ m }: { m: MarketRow }) {
  const tone = m.isUp === true ? "text-peza-green" : m.isUp === false ? "text-peza-red" : "text-gray-500";
  const Trend = m.isUp === true ? TrendingUp : m.isUp === false ? TrendingDown : Minus;
  const date = formatDate(m.updatedAt);
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-snug text-peza-brown">{m.item}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-gray-500">
          {m.source}
          {date && <> · <time dateTime={new Date(m.updatedAt).toISOString()} className="whitespace-nowrap">{date}</time></>}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="whitespace-nowrap text-sm font-extrabold tabular-nums text-peza-brown">{m.price}</p>
        <p className={`mt-0.5 flex items-center justify-end gap-1 whitespace-nowrap text-[11px] font-bold tabular-nums ${tone}`}>
          <Trend className="h-3 w-3" aria-hidden />
          <span>{m.change}</span>
        </p>
      </div>
    </li>
  );
}

export default function MarketPrices() {
  const opts = { refetchInterval: 24 * 60 * 60 * 1000, staleTime: 60 * 60 * 1000 };
  const { data: commodities } = trpc.market.list.useQuery({ category: "commodities" }, opts);
  const { data: inputs } = trpc.market.list.useQuery({ category: "inputs" }, opts);
  const { data: fuel } = trpc.market.list.useQuery({ category: "fuel" }, opts);
  const { data: currency } = trpc.market.list.useQuery({ category: "currency" }, opts);
  const sections = [
    { title: "Commodities (FRA reference)", data: commodities },
    { title: "Farming inputs", data: inputs },
    { title: "Fuel", data: fuel },
    { title: "Currencies", data: currency },
  ];

  return (
    <div className="mx-auto max-w-3xl px-3 pb-10 sm:px-4">
      <div className="mb-1 mt-2 flex items-center gap-2">
        <TrendingUp className="h-6 w-6 text-peza-brown" aria-hidden />
        <h1 className="text-2xl font-extrabold text-peza-brown">Market Prices</h1>
      </div>
      <p className="mb-4 text-xs leading-relaxed text-gray-500">
        Checked daily, in Kwacha (K). Maize and rice are what the Food Reserve Agency pays farmers, not shop prices.
      </p>

      {sections.map(({ title, data }) => (
        <section key={title} aria-labelledby={`mp-${title}`} className="mb-4 overflow-hidden rounded-xl border border-peza-cream-dark bg-white">
          <div className="flex items-center justify-between bg-peza-brown px-4 py-2.5 text-white">
            <h2 id={`mp-${title}`} className="text-sm font-bold">{title}</h2>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/60">Price · Change</span>
          </div>
          {data?.length ? (
            <ul className="divide-y divide-peza-cream-dark">
              {(data as MarketRow[]).map((m) => <PriceRow key={m.id} m={m} />)}
            </ul>
          ) : (
            <p className="p-5 text-sm text-gray-500">
              No {title.toLowerCase()} feed has been published yet. <Link to="/shop?cat=agriculture" className="font-semibold text-peza-orange">Browse farm supplies</Link> in the meantime.
            </p>
          )}
        </section>
      ))}

      <p className="mt-2 flex items-center gap-2 rounded-xl bg-peza-cream px-4 py-3 text-xs text-peza-brown">
        <Smartphone className="h-4 w-4 shrink-0 text-peza-orange" aria-hidden />
        <span>No data? Dial <span className="font-mono font-bold">*384#</span> to shop via USSD.</span>
      </p>
    </div>
  );
}
