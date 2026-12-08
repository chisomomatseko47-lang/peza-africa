// Dashboard tabs for the growth connectors: Search & index, Analytics (GA4 + first-party),
// and Social (Facebook, Instagram, TikTok). Real data only; a missing connector says
// exactly which settings it still needs.

import { BarChart3, Plug, type LucideIcon } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Card, Empty, Stat as UiStat, Table } from "./ui";
import { k } from "./format";

export interface IntegrationItem { key: string; name: string; status: string; detail: string; needs: string[] }

const Stat = ({ label, value, icon = BarChart3 }: { label: string; value: string; icon?: LucideIcon }) => <UiStat label={label} value={value} icon={icon} />;
const n = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Math.round(v).toLocaleString("en-GB"));

function Needs({ items, keys }: { items: IntegrationItem[]; keys: string[] }) {
  const missing = items.filter((i) => keys.includes(i.key) && i.status === "not_connected");
  if (!missing.length) return null;
  return (
    <div className="space-y-2">
      {missing.map((i) => (
        <div key={i.key} className="flex items-start gap-3 rounded-lg border border-dashed border-stone-300 bg-stone-50/60 p-4">
          <Plug className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
          <div>
            <p className="text-sm font-medium text-stone-700">{i.name}: not connected</p>
            <p className="text-xs text-stone-500">{i.detail}</p>
            {i.needs.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-stone-600">{i.needs.map((x) => <li key={x}>{x}</li>)}</ul>}
          </div>
        </div>
      ))}
    </div>
  );
}

const NotInstalled = () => <Card><Empty title="Connector tables aren't installed yet" text="Apply db/migrations/0023_growth_connectors.sql in the Supabase SQL editor (it only adds new tables)." /></Card>;

export function SearchIndex({ integrations }: { integrations: IntegrationItem[] }) {
  const q = trpc.seo.indexStatus.useQuery();
  const d = q.data;
  if (q.isLoading) return <Card><p className="py-10 text-center text-sm text-stone-400">Loading…</p></Card>;
  if (q.error) return <Card><Empty title="Couldn't load index status" text={q.error.message} /></Card>;
  if (!d?.installed) return <><Needs items={integrations} keys={["search_console"]} /><div className="mt-4"><NotInstalled /></div></>;
  return (
    <div className="space-y-5">
      <Needs items={integrations} keys={["search_console"]} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="URLs inspected" value={n(d.inspected)} />
        <Stat label="Indexed (Google verdict PASS)" value={n(d.passing)} />
        <Stat label="Sitemaps known to Google" value={n(d.sitemaps.length)} />
      </div>
      <Card title="Sitemaps (as Google reports them)">
        {d.sitemaps.length === 0 ? <Empty title="No sitemap data yet" text="Runs daily at 06:15 Lusaka once Search Console is connected. Submit https://shop.peza.africa/sitemap.xml in Search Console if it isn't listed." /> : (
          <Table head={["Sitemap", "Submitted URLs", "Indexed", "Errors", "Warnings", "Last read by Google"]}>
            {d.sitemaps.map((s) => <tr key={s.path}><td className="px-4 py-2 font-mono text-xs">{s.path}</td><td className="px-4 py-2">{n(s.submitted)}</td>
              <td className="px-4 py-2">{s.indexed === null ? <span className="text-stone-400" title="Google no longer reports this for most sites">not reported</span> : n(s.indexed)}</td>
              <td className="px-4 py-2">{n(s.errors)}</td><td className="px-4 py-2">{n(s.warnings)}</td><td className="px-4 py-2 text-stone-500">{s.lastDownloaded ?? (s.isPending ? "pending" : "—")}</td></tr>)}
          </Table>
        )}
      </Card>
      <Card title="Index coverage of inspected URLs">
        {d.coverage.length === 0 ? <Empty title="No URL inspections yet" text="About 20 URLs a day are inspected (GSC_INSPECT_DAILY), home and categories first." /> : (
          <div className="flex flex-wrap gap-2">{d.coverage.map((c) => <span key={c.state} className="rounded-full bg-stone-100 px-3 py-1 text-xs">{c.state}: <b>{c.n}</b></span>)}</div>
        )}
      </Card>
      {d.urls.length > 0 && (
        <Table head={["URL", "Verdict", "Coverage", "Last crawl", "Google's canonical", "Checked"]}>
          {d.urls.map((u) => <tr key={u.url}><td className="px-4 py-2 font-mono text-xs">{u.url.replace("https://shop.peza.africa", "")}</td>
            <td className="px-4 py-2">{u.error ? <span className="text-rose-600" title={u.error}>error</span> : u.verdict ?? "—"}</td><td className="px-4 py-2 text-xs">{u.coverage ?? u.error ?? "—"}</td>
            <td className="px-4 py-2 text-stone-500">{u.lastCrawl ?? "—"}</td><td className="max-w-xs truncate px-4 py-2 font-mono text-xs text-stone-500">{u.googleCanonical && u.googleCanonical !== u.userCanonical ? u.googleCanonical : "same"}</td>
            <td className="px-4 py-2 text-stone-500">{u.at}</td></tr>)}
        </Table>
      )}
    </div>
  );
}

export function Analytics({ days, integrations }: { days: number; integrations: IntegrationItem[] }) {
  const q = trpc.seo.analytics.useQuery({ days });
  const d = q.data;
  if (q.isLoading) return <Card><p className="py-10 text-center text-sm text-stone-400">Loading…</p></Card>;
  if (q.error) return <Card><Empty title="Couldn't load analytics" text={q.error.message} /></Card>;
  if (!d?.installed) return <><Needs items={integrations} keys={["ga4_data", "ga4_events"]} /><div className="mt-4"><NotInstalled /></div></>;
  const hasGa4 = d.ga4.sessions > 0 || !!d.ga4.lastDate;
  return (
    <div className="space-y-5">
      <Needs items={integrations} keys={["ga4_data", "ga4_events"]} />
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="GA4 sessions" value={hasGa4 ? n(d.ga4.sessions) : "—"} />
        <Stat label="Peza sessions (first-party)" value={n(d.firstParty.sessions)} />
        <Stat label="Attributed orders" value={n(d.firstParty.orders)} />
        <Stat label="Attributed revenue" value={k(d.firstParty.revenue)} />
      </div>
      <p className="text-xs text-stone-500">Revenue comes from Peza's own orders, so a sale is never counted twice. GA4 revenue is shown only as a cross-check.{d.ga4.lastDate ? ` GA4 data up to ${d.ga4.lastDate}.` : ""} GA4 and Peza name some referrers differently (for example m.facebook.com vs facebook), so rows may not line up one to one.</p>
      <Table head={["Source / medium", "Campaign", "GA4 sessions", "GA4 key events", "Peza sessions", "Orders", "Revenue", "GA4 revenue (check)"]} empty={!d.campaigns.length}>
        {d.campaigns.map((c, i) => <tr key={i}><td className="px-4 py-2">{c.source} / {c.medium}</td><td className="px-4 py-2 text-stone-500">{c.campaign}</td>
          <td className="px-4 py-2">{n(c.ga4Sessions)}</td><td className="px-4 py-2">{n(c.ga4KeyEvents)}</td><td className="px-4 py-2">{n(c.sessions)}</td>
          <td className="px-4 py-2">{n(c.orders)}</td><td className="px-4 py-2 font-medium">{k(c.revenue)}</td><td className="px-4 py-2 text-stone-400">{c.ga4Revenue ? k(c.ga4Revenue) : "—"}</td></tr>)}
      </Table>
      <Card title="Landing pages">
        {d.landingPages.length === 0 ? <Empty title="No landing-page data yet" text="Fills in from GA4 and from Peza's own sessions." /> : (
          <Table head={["Page", "GA4 sessions", "GA4 key events", "Orders", "Revenue"]}>
            {d.landingPages.map((p) => <tr key={p.page}><td className="px-4 py-2 font-mono text-xs">{p.page || "/"}</td><td className="px-4 py-2">{n(p.ga4Sessions)}</td><td className="px-4 py-2">{n(p.ga4KeyEvents)}</td><td className="px-4 py-2">{n(p.orders)}</td><td className="px-4 py-2">{k(p.revenue)}</td></tr>)}
          </Table>
        )}
      </Card>
      <Card title="Daily sessions">
        <div className="flex h-32 items-end gap-0.5">
          {(() => { const max = Math.max(1, ...d.trend.map((t) => Math.max(t.ga4Sessions, t.sessions))); return d.trend.map((t) => (
            <div key={t.day} className="flex flex-1 items-end gap-px" title={`${t.day}: GA4 ${t.ga4Sessions}, Peza ${t.sessions}`}>
              <div className="flex-1 rounded-t bg-sky-300" style={{ height: `${(t.ga4Sessions / max) * 100}%` }} />
              <div className="flex-1 rounded-t bg-amber-500" style={{ height: `${(t.sessions / max) * 100}%` }} />
            </div>)); })()}
        </div>
        <p className="mt-2 text-xs text-stone-500"><span className="mr-1 inline-block h-2 w-2 rounded bg-sky-300" />GA4 <span className="ml-3 mr-1 inline-block h-2 w-2 rounded bg-amber-500" />Peza first-party</p>
      </Card>
    </div>
  );
}

const PLATFORM: Record<string, string> = { facebook: "Facebook Page", instagram: "Instagram", tiktok: "TikTok", meta: "Meta catalogue" };

export function Social({ days, integrations }: { days: number; integrations: IntegrationItem[] }) {
  const q = trpc.seo.social.useQuery({ days });
  const d = q.data;
  const keys = ["facebook_page", "instagram", "tiktok_account", "meta_catalog", "tiktok_catalog"];
  if (q.isLoading) return <Card><p className="py-10 text-center text-sm text-stone-400">Loading…</p></Card>;
  if (q.error) return <Card><Empty title="Couldn't load social data" text={q.error.message} /></Card>;
  if (!d?.installed) return <><Needs items={integrations} keys={keys} /><div className="mt-4"><NotInstalled /></div></>;
  return (
    <div className="space-y-5">
      <Card title="Traffic and orders from social and WhatsApp (Peza first-party data)">
        {d.referrals.length === 0 ? <Empty title="No social visits recorded yet" text="Visits are counted from links with UTM tags and from Facebook, Instagram, TikTok and WhatsApp referrers." /> : (
          <Table head={["Source", "Channel", "Sessions", "WhatsApp clicks", "Orders", "Revenue"]}>
            {d.referrals.map((r) => <tr key={r.source + r.channel}><td className="px-4 py-2">{r.source}</td><td className="px-4 py-2 text-stone-500">{r.channel.replace(/_/g, " ")}</td><td className="px-4 py-2">{n(r.sessions)}</td><td className="px-4 py-2">{n(r.waClicks)}</td><td className="px-4 py-2">{n(r.orders)}</td><td className="px-4 py-2 font-medium">{k(r.revenue)}</td></tr>)}
          </Table>
        )}
      </Card>
      <Needs items={integrations} keys={keys} />
      {d.profiles.map((p) => {
        const metrics = d.insights.filter((i) => i.platform === p.platform);
        return (
          <Card key={p.platform} title={`${PLATFORM[p.platform] ?? p.platform} · checked ${p.at}`}>
            <div className="grid gap-3 sm:grid-cols-4">
              {Object.entries(p.profile).filter(([, v]) => typeof v === "number").map(([key, v]) => <Stat key={key} label={key.replace(/_/g, " ")} value={n(v as number)} />)}
              {metrics.map((m) => <Stat key={m.metric} label={`${m.metric.replace(/_/g, " ")} (${m.days} day${m.days === 1 ? "" : "s"})`} value={n(m.total)} />)}
            </div>
            {p.errors.length > 0 && <div className="mt-3 rounded bg-amber-50 p-3 text-xs text-amber-900"><p className="font-medium">The platform rejected these metrics (no value shown for them):</p>
              <ul className="mt-1 list-disc pl-5">{p.errors.map((e) => <li key={e.metric}><b>{e.metric}</b>: {e.error}</li>)}</ul></div>}
          </Card>
        );
      })}
      <Card title="Catalogues">
        <p className="mb-3 text-xs text-stone-500">Peza has {n(d.shop.live)} live products, {n(d.shop.withPhoto)} with a real photo. Meta and TikTok catalogues need real photos.</p>
        {d.catalogs.length === 0 ? <Empty title="No catalogue checked yet" text="Checked weekly once META_CATALOG_ID or TIKTOK_CATALOG_ID is set." /> : (
          <Table head={["Platform", "Catalogue", "Products", "Checked", "Problems"]}>
            {d.catalogs.map((c) => <tr key={c.platform}><td className="px-4 py-2">{PLATFORM[c.platform] ?? c.platform}</td><td className="px-4 py-2">{c.name ?? c.catalogId}</td><td className="px-4 py-2">{n(c.productCount)}</td><td className="px-4 py-2 text-stone-500">{c.at}</td>
              <td className="max-w-md truncate px-4 py-2 text-xs text-stone-500">{c.error ?? (c.detail.feedsError as string | undefined) ?? (c.detail.productsError as string | undefined) ?? "—"}</td></tr>)}
          </Table>
        )}
      </Card>
    </div>
  );
}
