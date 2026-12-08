import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Activity, AlertTriangle, CheckCircle2, Gauge, Globe, KeyRound, MessageCircle, MousePointerClick, Play, Plug, Search, Sparkles, Wallet, XCircle } from "lucide-react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/router";
import { trpc } from "@/providers/trpc";
import { Badge, Button, Card, Empty, PageHeader, Panel, SearchBox, Stat, Table, Tabs } from "./ui";
import { cx, k, useDebounced } from "./format";
import { Analytics, SearchIndex, Social } from "./SeoConnectors";

type Tab = "overview" | "attribution" | "analytics" | "search" | "social" | "keywords" | "approvals" | "technical" | "content" | "competitors" | "automation" | "integrations";

const CHANNEL_LABEL: Record<string, string> = {
  organic_search: "Google & search (organic)", paid_search: "Search ads", paid_social: "Social ads", social: "Social (Facebook, Instagram, TikTok…)",
  whatsapp: "WhatsApp", ai_search: "AI assistants", email: "Email", referral: "Other websites", direct: "Direct / unknown", unattributed: "Not attributed",
};
const n = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("en-GB"));
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${(v * 100).toFixed(1)}%`);

function NotConnected({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-dashed border-stone-300 bg-stone-50/60 p-4">
      <Plug className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
      <div><p className="text-sm font-medium text-stone-700">{title}</p><p className="text-xs text-stone-500">{text}</p></div>
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-stone-500">{children}</span>;
}

export default function Seo() {
  const [tab, setTab] = useState<Tab>("overview");
  const [days, setDays] = useState(28);
  const overview = trpc.seo.overview.useQuery({ days });
  const data = overview.data;
  const pending = data?.installed ? data.approvalsPending : 0;
  return (
    <div>
      <PageHeader title="SEO & growth" subtitle="Search, social and AI discoverability, and which channels bring orders. Real connected data only."
        actions={<select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 rounded-lg border border-stone-200 bg-white px-3 text-sm">
          {[7, 28, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>} />
      <div className="mb-5"><Tabs value={tab} onChange={setTab} options={[
        { value: "overview", label: "Overview" }, { value: "attribution", label: "Sales attribution" }, { value: "analytics", label: "Analytics" },
        { value: "search", label: "Search & index" }, { value: "social", label: "Social" }, { value: "keywords", label: "Keywords" },
        { value: "approvals", label: "Approvals", count: pending }, { value: "technical", label: "Technical" }, { value: "content", label: "Content & social" },
        { value: "competitors", label: "Competitors" }, { value: "automation", label: "Automation" }, { value: "integrations", label: "Integrations" },
      ]} /></div>
      {overview.isLoading ? <Card><p className="py-10 text-center text-sm text-stone-400">Loading…</p></Card>
        : overview.error ? <Card><Empty title="Couldn't load SEO data" text={overview.error.message} /></Card>
        : !data?.installed ? (
          <Card title="Finish setup">
            <NotConnected title="The SEO tables aren't installed yet" text="Apply db/migrations/0021_seo_engine.sql in the Supabase SQL editor (it only adds new tables). Then this page fills in as the daily jobs run." />
            <div className="mt-4"><Integrations items={data?.integrations ?? []} /></div>
          </Card>
        ) : (
          <>
            {tab === "overview" && <Overview d={data} goTo={setTab} />}
            {tab === "attribution" && <Attribution days={days} channels={data.channels} />}
            {tab === "analytics" && <Analytics days={days} integrations={data.integrations} />}
            {tab === "search" && <SearchIndex integrations={data.integrations} />}
            {tab === "social" && <Social days={days} integrations={data.integrations} />}
            {tab === "keywords" && <Keywords />}
            {tab === "approvals" && <Approvals />}
            {tab === "technical" && <Technical d={data} />}
            {tab === "content" && <Content />}
            {tab === "competitors" && <Competitors />}
            {tab === "automation" && <Automation jobs={data.jobs} onRan={() => overview.refetch()} />}
            {tab === "integrations" && <Card title="Integrations"><Integrations items={data.integrations} /></Card>}
          </>
        )}
    </div>
  );
}

type OverviewData = Extract<inferRouterOutputs<AppRouter>["seo"]["overview"], { installed: true }>;

function Overview({ d, goTo }: { d: OverviewData; goTo: (t: Tab) => void }) {
  const gsc = d.searchConsole;
  const ch = (key: string) => d.channels.find((c) => c.channel === key);
  const social = d.sources.filter((s) => ["facebook", "instagram", "tiktok"].includes(s.source));
  const organic = ch("organic_search");
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="SEO health score" icon={Gauge} tone={d.health?.score == null ? "stone" : d.health.score >= 80 ? "emerald" : d.health.score >= 50 ? "amber" : "rose"} value={d.health?.score ?? "—"}
          hint={d.health ? <span>{d.health.pages} pages · {d.health.at}</span> : <span>No audit yet</span>} onClick={() => goTo("technical")} />
        <Stat label="Google clicks" icon={MousePointerClick} tone="sky" value={gsc ? n(gsc.clicks) : "—"} hint={gsc ? <span>{n(gsc.impressions)} impressions · CTR {pct(gsc.ctr)}</span> : <span>Search Console not connected</span>} />
        <Stat label="Avg. Google position" icon={Search} value={gsc?.position ? gsc.position.toFixed(1) : "—"} hint={gsc ? <span>{n(gsc.pagesWithImpressions)} pages seen in Google</span> : <span>Search Console not connected</span>} />
        <Stat label="Organic revenue" icon={Wallet} tone="emerald" value={k(organic?.revenue ?? 0)} hint={<span>{organic?.orders ?? 0} orders from organic search</span>} onClick={() => goTo("attribution")} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Organic visits" icon={Globe} value={n(organic?.sessions ?? 0)} hint={<span>First-party tracking</span>} />
        <Stat label="Social referrals" icon={Sparkles} tone="violet" value={n(social.reduce((s, x) => s + x.sessions, 0))} hint={<span>{social.map((s) => `${s.source} ${s.sessions}`).join(" · ") || "Facebook · Instagram · TikTok: none yet"}</span>} />
        <Stat label="WhatsApp referrals" icon={MessageCircle} tone="emerald" value={n(ch("whatsapp")?.sessions ?? 0)} hint={<span>{n(d.channels.reduce((s, c) => s + c.waClicks, 0))} WhatsApp clicks from the shop</span>} />
        <Stat label="Pending approvals" icon={CheckCircle2} tone={d.approvalsPending ? "amber" : "stone"} value={d.approvalsPending} hint={<span>Drafts waiting for a person</span>} onClick={() => goTo("approvals")} />
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Which channels bring orders" action={<span className="text-xs text-stone-500">{d.orders.attributed} of {d.orders.orders} orders attributed</span>}>
          {d.channels.length === 0 ? <Empty title="No tracked visits yet" text="Visits are recorded from the moment this release is live." /> : (
            <table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wide text-stone-500"><th className="pb-2">Channel</th><th className="pb-2 text-right">Visits</th><th className="pb-2 text-right">WhatsApp clicks</th><th className="pb-2 text-right">Orders</th><th className="pb-2 text-right">Revenue</th><th className="pb-2 text-right">Repeat</th></tr></thead>
              <tbody className="divide-y divide-stone-100">{d.channels.map((c) => (
                <tr key={c.channel}><td className="py-2">{CHANNEL_LABEL[c.channel] ?? c.channel}</td><td className="py-2 text-right">{n(c.sessions)}</td><td className="py-2 text-right">{n(c.waClicks)}</td><td className="py-2 text-right">{n(c.orders)}</td><td className="py-2 text-right font-medium">{k(c.revenue)}</td><td className="py-2 text-right">{n(c.repeatOrders)}</td></tr>
              ))}</tbody></table>
          )}
        </Card>
        <Card title="Product SEO completion">
          <div className="space-y-3 text-sm">
            <Bar label="Optimised (approved)" value={d.products?.optimised ?? 0} total={d.products?.eligible ?? 0} />
            <Bar label="Drafts waiting" value={d.products?.pending ?? 0} total={d.products?.eligible ?? 0} tone="amber" />
            <Bar label="No real photo" value={d.products?.noPhoto ?? 0} total={d.products?.eligible ?? 0} tone="rose" />
            <Bar label="Thin description (<80 chars)" value={d.products?.thin ?? 0} total={d.products?.eligible ?? 0} tone="rose" />
            <p className="text-xs text-stone-500">{d.products?.eligible ?? 0} live, in-stock, non-demo products are eligible.</p>
          </div>
        </Card>
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Keyword performance" action={<span className="text-xs text-stone-500">{d.keywords.verified} verified · {d.keywords.hypothesis} ideas · {d.keywords.withVolume} with volume</span>}>
          {!gsc ? <NotConnected title="Search Console not connected" text="Keyword clicks, impressions and positions come from Search Console. Until then the keyword list holds unverified ideas only." />
            : d.keywords.top.length === 0 ? <Empty title="No search data yet" text="The daily job pulls Search Console data (it lags ~3 days)." /> : (
            <table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wide text-stone-500"><th className="pb-2">Query</th><th className="pb-2 text-right">Clicks</th><th className="pb-2 text-right">Impr.</th><th className="pb-2 text-right">Pos.</th></tr></thead>
              <tbody className="divide-y divide-stone-100">{d.keywords.top.map((t) => <tr key={t.keyword}><td className="py-1.5">{t.keyword}</td><td className="py-1.5 text-right">{n(t.clicks)}</td><td className="py-1.5 text-right">{n(t.impressions)}</td><td className="py-1.5 text-right">{t.position?.toFixed(1) ?? "—"}</td></tr>)}</tbody></table>
          )}
        </Card>
        <Card title="Indexing & speed">
          <div className="space-y-2 text-sm">
            <Row label="Sitemap URLs" value={n((d.health?.summary as { sitemapUrls?: number } | undefined)?.sitemapUrls ?? null)} />
            <Row label="Pages with Google impressions" value={gsc ? n(gsc.pagesWithImpressions) : "Not connected"} />
            <Row label="Indexed pages (exact)" value={<Label>Needs Search Console</Label>} />
            {d.cwv.length === 0 ? <p className="pt-2 text-xs text-stone-500">Core Web Vitals: no PageSpeed run yet (needs PAGESPEED_API_KEY).</p>
              : d.cwv.map((c) => <Row key={c.url + c.strategy} label={`${c.url.replace(/^https?:\/\/[^/]+/, "") || "/"} (${c.strategy})`} value={`${c.performance ?? "—"} · LCP ${c.lcpMs ? (c.lcpMs / 1000).toFixed(1) + "s" : "—"}`} />)}
          </div>
        </Card>
      </div>
      <Card title="Competitor intelligence" action={<button className="text-xs font-medium text-amber-700" onClick={() => goTo("competitors")}>Manage</button>}>
        <p className="text-sm text-stone-600">{d.competitors.competitors ? `${d.competitors.competitors} competitors tracked · ${d.competitors.observations} checks in this period.` : "No competitors added yet. Add real competitors to start daily homepage checks."}</p>
      </Card>
    </div>
  );
}

function Bar({ label, value, total, tone = "emerald" }: { label: string; value: number; total: number; tone?: "emerald" | "amber" | "rose" }) {
  const w = total ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="text-stone-600">{label}</span><span className="font-medium text-stone-800">{value} / {total}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-stone-100"><div className={cx("h-1.5 rounded-full", tone === "emerald" ? "bg-emerald-500" : tone === "amber" ? "bg-amber-400" : "bg-rose-400")} style={{ width: `${w}%` }} /></div>
    </div>
  );
}
const Row = ({ label, value }: { label: string; value: ReactNode }) => <div className="flex items-center justify-between gap-3"><span className="text-stone-500">{label}</span><span className="text-right font-medium text-stone-800">{value}</span></div>;

function Attribution({ days, channels }: { days: number; channels: OverviewData["channels"] }) {
  const { data, isLoading } = trpc.seo.attribution.useQuery({ days });
  const f = Object.fromEntries((data?.funnel ?? []).map((x) => [x.type, x.n]));
  return (
    <div className="space-y-5">
      <Card title="Funnel (all channels)">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          {[["product_view", "Product views"], ["category_view", "Category views"], ["add_to_cart", "Add to cart"], ["wa_click", "WhatsApp clicks"], ["checkout_start", "Checkouts started"], ["purchase", "Purchases"]].map(([key, label]) => (
            <div key={key} className="rounded-lg bg-stone-50 p-3"><p className="text-[11px] text-stone-500">{label}</p><p className="text-lg font-semibold">{n(f[key] ?? 0)}</p></div>
          ))}
        </div>
      </Card>
      <Card title="Revenue by channel">
        {channels.length === 0 ? <Empty title="No data yet" text="Channels appear once tracked visits come in." /> : channels.map((c) => <Row key={c.channel} label={CHANNEL_LABEL[c.channel] ?? c.channel} value={`${k(c.revenue)} · ${c.orders} orders`} />)}
      </Card>
      <Table head={["Campaign", "Source / medium", "Visits", "Orders", "Revenue"]} loading={isLoading} empty={!data?.campaigns.length}>
        {data?.campaigns.map((c) => <tr key={`${c.campaign}${c.source}${c.medium}`}><td className="px-4 py-2 font-medium">{c.campaign}</td><td className="px-4 py-2 text-stone-500">{c.source ?? "—"} / {c.medium ?? "—"}</td><td className="px-4 py-2">{n(c.sessions)}</td><td className="px-4 py-2">{n(c.orders)}</td><td className="px-4 py-2">{k(c.revenue)}</td></tr>)}
      </Table>
      <Table head={["Product", "Views", "WhatsApp clicks", "Add to cart", "Orders", "Revenue", "Top channel"]} loading={isLoading} empty={!data?.products.length}>
        {data?.products.map((p) => <tr key={p.productId}><td className="px-4 py-2 font-medium">{p.name}</td><td className="px-4 py-2">{n(p.views)}</td><td className="px-4 py-2">{n(p.waClicks)}</td><td className="px-4 py-2">{n(p.addToCart)}</td><td className="px-4 py-2">{n(p.orders)}</td><td className="px-4 py-2">{k(p.revenue)}</td><td className="px-4 py-2 text-stone-500">{p.topChannel ? CHANNEL_LABEL[p.topChannel] ?? p.topChannel : "—"}</td></tr>)}
      </Table>
      <Card title="Keywords → revenue" action={<Label>Estimate</Label>}>
        <p className="mb-3 text-xs text-stone-500">Google hides the search term from websites. Revenue from organic orders is shared across the Search Console queries that brought clicks to the same landing page, in proportion to clicks. Treat it as a guide, not an exact figure.</p>
        {!data?.keywords.length ? <Empty title="Nothing to show yet" text="Needs Search Console data and at least one organic order." /> : (
          <table className="w-full text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-wide text-stone-500"><th className="pb-2">Query</th><th className="pb-2">Landing page</th><th className="pb-2 text-right">Clicks</th><th className="pb-2 text-right">Est. revenue</th></tr></thead>
            <tbody className="divide-y divide-stone-100">{data.keywords.map((q) => <tr key={q.query + q.landingPage}><td className="py-1.5">{q.query}</td><td className="py-1.5 text-stone-500">{q.landingPage || "/"}</td><td className="py-1.5 text-right">{n(q.clicks)}</td><td className="py-1.5 text-right">{k(q.estRevenue)}</td></tr>)}</tbody></table>
        )}
      </Card>
    </div>
  );
}

function Keywords() {
  const [search, setSearch] = useState("");
  const [confidence, setConfidence] = useState<"" | "verified" | "estimated" | "hypothesis">("");
  const q = useDebounced(search);
  const { data, isLoading, refetch } = trpc.seo.keywords.useQuery({ search: q || undefined, confidence: confidence || undefined, limit: 100, offset: 0 });
  const add = trpc.seo.addKeyword.useMutation({ onSuccess: () => { toast.success("Keyword saved"); setNewKw(""); refetch(); }, onError: (e) => toast.error(e.message) });
  const [newKw, setNewKw] = useState("");
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex gap-2"><SearchBox value={search} onChange={setSearch} placeholder="Search keywords" />
          <select value={confidence} onChange={(e) => setConfidence(e.target.value as typeof confidence)} className="h-9 rounded-lg border border-stone-200 bg-white px-2 text-sm">
            <option value="">All sources</option><option value="verified">Verified (real data)</option><option value="hypothesis">Ideas (unverified)</option>
          </select></div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newKw.trim()) add.mutate({ keyword: newKw, platform: "google" }); }}>
          <input value={newKw} onChange={(e) => setNewKw(e.target.value)} placeholder="Add a keyword to track" className="h-9 w-56 rounded-lg border border-stone-200 px-3 text-sm" />
          <Button type="submit" tone="primary" loading={add.isPending}>Add</Button>
        </form>
      </div>
      <p className="text-xs text-stone-500">Volume, competition and difficulty stay empty until a real source (Search Console, Keyword Planner) provides them. "Ideas" come from the catalogue or Gemini and are not measured.</p>
      <Table head={["Keyword", "Intent", "Cluster", "Target", "Clicks", "Impr.", "Position", "Volume", "Opportunity", "Source", "Updated"]} loading={isLoading} empty={!data?.items.length}>
        {data?.items.map((r) => {
          const x = r as Record<string, string | number | null>;
          return (
            <tr key={String(x.id)}>
              <td className="px-4 py-2 font-medium">{x.keyword}</td><td className="px-4 py-2 text-stone-500">{x.intent}</td><td className="px-4 py-2 text-stone-500">{x.cluster ?? "—"}</td>
              <td className="px-4 py-2 text-stone-500">{x.targetUrl ?? "—"}</td><td className="px-4 py-2">{n(x.clicks as number | null)}</td><td className="px-4 py-2">{n(x.impressions as number | null)}</td>
              <td className="px-4 py-2">{x.position != null ? Number(x.position).toFixed(1) : "—"}</td><td className="px-4 py-2">{x.volume != null ? `${n(x.volume as number)} (${x.volumeSource})` : "—"}</td>
              <td className="px-4 py-2">{x.opportunity ?? "—"}</td><td className="px-4 py-2"><Badge status={x.confidence === "verified" ? "approved" : "pending"} label={`${x.source} · ${x.confidence}`} /></td><td className="px-4 py-2 text-stone-500">{x.updated}</td>
            </tr>
          );
        })}
      </Table>
      {!!data?.clusters.length && <Card title="Clusters"><div className="flex flex-wrap gap-2">{data.clusters.map((c) => <span key={c.name} className="rounded-md bg-stone-100 px-2 py-1 text-xs">{c.name} <span className="text-stone-400">· {c.type} · {c.n}</span></span>)}</div></Card>}
    </div>
  );
}

function Approvals() {
  const [status, setStatus] = useState<"pending" | "approved" | "applied" | "rejected">("pending");
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.seo.approvals.useQuery({ status, limit: 50 });
  const [open, setOpen] = useState<NonNullable<typeof data>[number] | null>(null);
  const [applyDescription, setApplyDescription] = useState(false);
  const [note, setNote] = useState("");
  const done = (msg: string) => { toast.success(msg); setOpen(null); setNote(""); utils.seo.approvals.invalidate(); utils.seo.overview.invalidate(); };
  const decide = trpc.seo.decide.useMutation({ onSuccess: (r) => done(r.status === "applied" ? "Published to the product page" : r.status === "approved" ? "Approved: ready to post by hand" : "Rejected"), onError: (e) => toast.error(e.message) });
  const posted = trpc.seo.markPosted.useMutation({ onSuccess: () => done("Marked as posted"), onError: (e) => toast.error(e.message) });
  const p = (open?.proposed ?? {}) as Record<string, unknown>;
  return (
    <div className="space-y-4">
      <Tabs value={status} onChange={setStatus} options={[{ value: "pending", label: "Waiting" }, { value: "approved", label: "Approved (to post)" }, { value: "applied", label: "Published / posted" }, { value: "rejected", label: "Rejected" }]} />
      <p className="text-xs text-stone-500">Nothing is published without a decision here. Approving product SEO updates that product page's title, description, H1 and alt text. Approving a social draft only marks it ready: a person posts it in the app, then marks it posted.</p>
      <Table head={["Draft", "Type", "Platform", "Made by", "Created"]} loading={isLoading} empty={!data?.length}>
        {data?.map((a) => (
          <tr key={a.id} className="cursor-pointer hover:bg-stone-50" onClick={() => { setOpen(a); setApplyDescription(false); }}>
            <td className="px-4 py-2 font-medium">{a.title}</td><td className="px-4 py-2 text-stone-500">{a.kind.replace("_", " ")}</td><td className="px-4 py-2 text-stone-500">{a.platform}</td><td className="px-4 py-2 text-stone-500">{a.generatedBy}</td><td className="px-4 py-2 text-stone-500">{a.createdAt}</td>
          </tr>
        ))}
      </Table>
      <Panel open={!!open} onClose={() => setOpen(null)} title={open?.title} subtitle={open ? `${open.kind.replace("_", " ")} · ${open.platform} · ${open.generatedBy}` : undefined}
        footer={open && (open.status === "pending" ? (<>
          <Button tone="danger" onClick={() => decide.mutate({ id: open.id, decision: "reject", note: note || undefined })} loading={decide.isPending}>Reject</Button>
          <Button tone="primary" onClick={() => decide.mutate({ id: open.id, decision: "approve", note: note || undefined, applyDescription })} loading={decide.isPending}>{open.kind === "product_seo" ? "Approve & publish" : "Approve"}</Button>
        </>) : open.status === "approved" && open.kind === "social_post" ? <Button tone="primary" onClick={() => posted.mutate({ id: open.id })} loading={posted.isPending}>Mark as posted</Button> : null)}>
        {open && (
          <div className="space-y-4 text-sm">
            {open.rationale && <p className="text-stone-600">{open.rationale}</p>}
            {open.kind === "product_seo" ? (<>
              <Field2 label="SEO title" value={p.seoTitle} /><Field2 label="Meta description" value={p.metaDescription} /><Field2 label="H1" value={p.h1} /><Field2 label="Image alt text" value={p.imageAlt} />
              <div className="rounded-lg border border-stone-200 p-3"><p className="text-[11px] font-medium uppercase tracking-wide text-stone-500">Description</p>
                <p className="mt-1 text-stone-500">Current: {String((open.current as Record<string, unknown> | null)?.description ?? "—")}</p>
                {p.description ? <><p className="mt-2 text-stone-800">Proposed: {String(p.description)}</p>
                  {open.status === "pending" && <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={applyDescription} onChange={(e) => setApplyDescription(e.target.checked)} /> Also replace the live product description</label>}</>
                  : <p className="mt-2 text-xs text-stone-500">{String(p.descriptionNote ?? "No description change proposed.")}</p>}
              </div>
              <Field2 label="Internal links to add" value={(p.internalLinks as { href: string; anchor: string }[] | undefined)?.map((l) => `${l.anchor} → ${l.href}`).join("\n")} />
              <Field2 label="Keyword clusters" value={(p.keywordClusters as string[] | undefined)?.join(", ")} />
              <details><summary className="cursor-pointer text-xs text-stone-500">Structured data (JSON-LD)</summary><pre className="mt-2 max-h-64 overflow-auto rounded bg-stone-50 p-2 text-[11px]">{JSON.stringify(p.structuredData, null, 2)}</pre></details>
            </>) : (
              Object.entries(p).filter(([key]) => key !== "kind").map(([key, v]) => <Field2 key={key} label={key.replace(/([A-Z])/g, " $1")} value={Array.isArray(v) ? v.join(" ") : typeof v === "object" ? JSON.stringify(v) : v} copy />)
            )}
            {open.status === "pending" && <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="h-16 w-full rounded-lg border border-stone-200 p-2 text-sm" />}
          </div>
        )}
      </Panel>
    </div>
  );
}

function Field2({ label, value, copy }: { label: string; value: unknown; copy?: boolean }) {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value);
  return (
    <div className="rounded-lg border border-stone-200 p-3">
      <div className="flex items-center justify-between"><p className="text-[11px] font-medium uppercase tracking-wide text-stone-500">{label}</p>
        {copy && <button className="text-[11px] text-amber-700" onClick={() => { navigator.clipboard?.writeText(text); toast.success("Copied"); }}>Copy</button>}</div>
      <p className="mt-1 whitespace-pre-wrap break-words text-stone-800">{text}</p>
    </div>
  );
}

function Technical({ d }: { d: OverviewData }) {
  const [code, setCode] = useState<string | undefined>();
  const issues = trpc.seo.issues.useQuery({ code }, { enabled: !!d.health });
  if (!d.health) return <Card><Empty title="No technical audit yet" text="Run the daily schedule from Automation, or wait for 06:00 Lusaka." /></Card>;
  const sev: Record<string, string> = { critical: "bg-rose-100 text-rose-700", high: "bg-orange-100 text-orange-700", medium: "bg-amber-100 text-amber-800", low: "bg-stone-100 text-stone-600" };
  return (
    <div className="space-y-5">
      <Card title={`Latest audit · ${d.health.at}`} action={<span className="text-xs text-stone-500">Score {d.health.score} · {d.health.pages} pages</span>}>
        {d.health.issues.length === 0 ? <p className="text-sm text-emerald-700">No issues found.</p> : (
          <div className="divide-y divide-stone-100">{d.health.issues.map((i) => (
            <button key={i.code + i.severity} onClick={() => setCode(code === i.code ? undefined : i.code)} className={cx("flex w-full items-center gap-3 py-2 text-left text-sm hover:bg-stone-50", code === i.code && "bg-amber-50/60")}>
              <span className={cx("w-16 rounded px-1.5 py-0.5 text-center text-[10px] font-semibold uppercase", sev[i.severity])}>{i.severity}</span>
              <span className="flex-1">{i.message}<span className="ml-2 text-xs text-stone-400">{i.code}</span></span><span className="text-xs text-stone-500">{i.n} URL{i.n === 1 ? "" : "s"}</span>
            </button>
          ))}</div>
        )}
      </Card>
      {code && <Table head={["URL", "Issue", "Detail"]} loading={issues.isLoading} empty={!issues.data?.length}>
        {issues.data?.map((i, idx) => <tr key={idx}><td className="px-4 py-2 font-mono text-xs">{i.url}</td><td className="px-4 py-2">{i.message}</td><td className="max-w-md truncate px-4 py-2 text-xs text-stone-500">{JSON.stringify(i.detail)}</td></tr>)}
      </Table>}
    </div>
  );
}

function Content() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.seo.content.useQuery();
  const set = trpc.seo.setContentStatus.useMutation({ onSuccess: () => utils.seo.content.invalidate() });
  return (
    <div className="space-y-4">
      <Card title="Platform notes">
        <ul className="space-y-1 text-sm text-stone-600">
          <li><b>Facebook / Instagram / TikTok:</b> drafts only. Publishing APIs are not connected, so approved drafts are posted by hand.</li>
          <li><b>WhatsApp:</b> catalogue and profile wording are drafts to enter by hand. The Infobip/Meta number setup is never changed by this system.</li>
          <li><b>AI search:</b> /llms.txt, consistent business facts and structured data are served automatically; FAQ answers below need approval before publishing.</li>
        </ul>
      </Card>
      <Table head={["Opportunity", "Platform", "Type", "Keywords", "Why", "Status", ""]} loading={isLoading} empty={!data?.length}>
        {data?.map((c) => (
          <tr key={c.id}><td className="px-4 py-2 font-medium">{c.title}</td><td className="px-4 py-2 text-stone-500">{c.platform}</td><td className="px-4 py-2 text-stone-500">{c.kind}</td><td className="px-4 py-2 text-xs text-stone-500">{c.keywords.join(", ")}</td>
            <td className="max-w-xs px-4 py-2 text-xs text-stone-500">{c.rationale} <Label>{c.source}</Label></td><td className="px-4 py-2"><Badge status={c.status === "done" ? "approved" : c.status === "dismissed" ? "rejected" : "pending"} label={c.status} /></td>
            <td className="px-4 py-2 text-right">{c.status === "open" && <><button className="mr-2 text-xs text-emerald-700" onClick={() => set.mutate({ id: c.id, status: "done" })}>Done</button><button className="text-xs text-stone-500" onClick={() => set.mutate({ id: c.id, status: "dismissed" })}>Dismiss</button></>}</td></tr>
        ))}
      </Table>
      <Reports />
    </div>
  );
}

function Reports() {
  const { data } = trpc.seo.reports.useQuery();
  if (!data?.length) return <Card title="Reports"><Empty title="No reports yet" text="Weekly reports are written every Monday 06:30 Lusaka, monthly on the 1st." /></Card>;
  return (
    <Card title="Reports">
      <div className="space-y-4">{data.slice(0, 6).map((r) => {
        const b = r.body as { recommendations?: string[]; orders?: { total: number; revenue: number; organicOrders: number; organicRevenue: number }; searchConsole?: { clicks: number; impressions: number } | null };
        return (
          <div key={r.id} className="rounded-lg border border-stone-200 p-3 text-sm">
            <p className="font-medium">{r.period === "weekly" ? "Weekly" : "Monthly"} report · {r.start} → {r.end}</p>
            <p className="mt-1 text-xs text-stone-500">Orders {b.orders?.total ?? 0} ({k(b.orders?.revenue ?? 0)}) · organic {b.orders?.organicOrders ?? 0} ({k(b.orders?.organicRevenue ?? 0)}) · Google clicks {b.searchConsole ? n(b.searchConsole.clicks) : "not connected"}</p>
            {!!b.recommendations?.length && <ul className="mt-2 list-disc pl-5 text-stone-700">{b.recommendations.map((x) => <li key={x}>{x}</li>)}</ul>}
          </div>
        );
      })}</div>
    </Card>
  );
}

function Competitors() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.seo.competitors.useQuery();
  const add = trpc.seo.addCompetitor.useMutation({ onSuccess: () => { utils.seo.competitors.invalidate(); setForm({ name: "", url: "", market: "zambia" }); toast.success("Added"); }, onError: (e) => toast.error(e.message) });
  const remove = trpc.seo.removeCompetitor.useMutation({ onSuccess: () => utils.seo.competitors.invalidate() });
  const [form, setForm] = useState<{ name: string; url: string; market: "zambia" | "africa" | "international" }>({ name: "", url: "", market: "zambia" });
  return (
    <div className="space-y-4">
      <Card title="Add a competitor">
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); add.mutate({ name: form.name, url: form.url || undefined, market: form.market }); }}>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="h-9 rounded-lg border border-stone-200 px-3 text-sm" />
          <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" className="h-9 flex-1 rounded-lg border border-stone-200 px-3 text-sm" />
          <select value={form.market} onChange={(e) => setForm({ ...form, market: e.target.value as typeof form.market })} className="h-9 rounded-lg border border-stone-200 bg-white px-2 text-sm"><option value="zambia">Zambia</option><option value="africa">Africa</option><option value="international">International</option></select>
          <Button type="submit" tone="primary" loading={add.isPending}>Add</Button>
        </form>
        <p className="mt-2 text-xs text-stone-500">The daily job checks each homepage (title, description, structured data types). We look, never copy: no scraping behind logins and no comparison claims without dated evidence.</p>
      </Card>
      <Table head={["Name", "Market", "URL", "Last check", ""]} loading={isLoading} empty={!data?.length}>
        {data?.map((c) => { const l = c.lastCheck as { status?: number; title?: string; schemaTypes?: string[] } | null; return (
          <tr key={c.id}><td className="px-4 py-2 font-medium">{c.name}</td><td className="px-4 py-2 text-stone-500">{c.market}</td><td className="px-4 py-2 text-xs text-stone-500">{c.url ?? "—"}</td>
            <td className="px-4 py-2 text-xs text-stone-500">{l ? `${c.lastAt} · ${l.status} · ${l.title ?? ""} · ${(l.schemaTypes ?? []).join(", ")}` : "Not checked yet"}</td>
            <td className="px-4 py-2 text-right"><button className="text-xs text-rose-600" onClick={() => remove.mutate({ id: c.id })}>Remove</button></td></tr>
        ); })}
      </Table>
    </div>
  );
}

function Automation({ jobs, onRan }: { jobs: OverviewData["jobs"]; onRan: () => void }) {
  const run = trpc.seo.run.useMutation({ onSuccess: (r) => { const res = ("results" in r && r.results) || []; toast.success(`Ran ${res.length} job(s)`); onRan(); }, onError: (e) => toast.error(e.message) });
  const tone: Record<string, string> = { ok: "approved", partial: "pending", skipped: "customer", failed: "rejected", running: "pending" };
  return (
    <div className="space-y-4">
      <Card title="Schedules (Africa/Lusaka)">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {([["daily", "Daily 06:00", "Technical audit, Search Console pull, keyword sync, WhatsApp order links, competitor checks"],
            ["sync", "Daily 06:15", "Search Console sitemaps and URL inspection, GA4 acquisition, Facebook, Instagram and TikTok insights"],
            ["weekly", "Mondays 06:30", "Keyword seeds and research, product SEO drafts, social drafts, content opportunities, Meta and TikTok catalogue status, weekly report"],
            ["monthly", "1st of the month 07:30", "Core Web Vitals (PageSpeed) and monthly report"]] as const).map(([s, when, what]) => (
            <div key={s} className="rounded-lg border border-stone-200 p-3">
              <p className="text-sm font-medium capitalize">{s} <span className="font-normal text-stone-500">· {when}</span></p><p className="mt-1 text-xs text-stone-500">{what}</p>
              <div className="mt-3"><Button size="sm" icon={Play} loading={run.isPending && run.variables?.schedule === s} onClick={() => run.mutate({ schedule: s })}>Run now</Button></div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-stone-500">Jobs research, audit, draft and report only. Anything that changes the live site waits in Approvals.</p>
      </Card>
      <Table head={["Job", "Trigger", "Status", "Started (Lusaka)", "Took", "Result"]} empty={!jobs.length}>
        {jobs.map((j) => <tr key={j.id}><td className="px-4 py-2 font-medium">{j.job.replace(/_/g, " ")}</td><td className="px-4 py-2 text-stone-500">{j.trigger}</td><td className="px-4 py-2"><Badge status={tone[j.status] ?? "pending"} label={j.status} /></td>
          <td className="px-4 py-2 text-stone-500">{j.started}</td><td className="px-4 py-2 text-stone-500">{j.ms != null ? `${(j.ms / 1000).toFixed(1)}s` : "—"}</td><td className="max-w-md truncate px-4 py-2 text-xs text-stone-500">{j.error ?? JSON.stringify(j.summary)}</td></tr>)}
      </Table>
    </div>
  );
}

function Integrations({ items }: { items: { key: string; name: string; status: string; detail: string; needs: string[] }[] }) {
  const [results, setResults] = useState<Record<string, { ok: boolean; detail: string }>>({});
  const check = trpc.seo.checkIntegrations.useMutation({ onSuccess: (r) => { setResults(r); const list = Object.values(r); toast[list.length && list.every((x) => x.ok) ? "success" : list.length ? "error" : "info"](list.length ? `${list.filter((x) => x.ok).length} of ${list.length} connections work` : "Nothing to test yet: no credentials are set"); } });
  const icon = (s: string) => s === "connected" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : s === "configured" ? <KeyRound className="h-4 w-4 text-amber-600" /> : s === "not_built" ? <AlertTriangle className="h-4 w-4 text-stone-400" /> : <XCircle className="h-4 w-4 text-stone-400" />;
  const label: Record<string, string> = { connected: "Connected", configured: "Credentials set, not yet proven", not_connected: "Not connected", not_built: "Not built yet" };
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button size="sm" icon={Activity} onClick={() => check.mutate()} loading={check.isPending}>Test connections</Button></div>
      {items.map((i) => (
        <div key={i.key} className="rounded-lg border border-stone-200 p-3">
          <div className="flex items-center gap-2">{icon(i.status)}<p className="text-sm font-medium">{i.name}</p><span className="ml-auto text-xs text-stone-500">{label[i.status] ?? i.status}</span></div>
          <p className="mt-1 text-xs text-stone-500">{i.detail}</p>
          {results[i.key] && <p className={cx("mt-1 text-xs", results[i.key].ok ? "text-emerald-700" : "text-rose-700")}>Live test: {results[i.key].detail}</p>}
          {i.status !== "connected" && i.needs.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-stone-600">{i.needs.map((x) => <li key={x}>{x}</li>)}</ul>}
        </div>
      ))}
    </div>
  );
}

