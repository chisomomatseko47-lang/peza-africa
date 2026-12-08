import { useNavigate } from "react-router";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { Wallet, ShoppingBag, Truck, Users, Store, Bike, Package, MessageSquareWarning, ArrowRight, AlertTriangle } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Badge, Card, Empty, PageHeader, Stat } from "./ui";
import { ago, k } from "./format";

const STATUS_ORDER = ["pending", "processing", "paid", "shipped", "delivered", "cancelled"];
const STATUS_COLOR: Record<string, string> = { pending: "#f59e0b", processing: "#0ea5e9", paid: "#0284c7", shipped: "#8b5cf6", delivered: "#10b981", cancelled: "#a8a29e" };

export default function Overview() {
  const navigate = useNavigate();
  const { data, isLoading } = trpc.admin.overview.useQuery(undefined, { refetchInterval: 60_000 });
  const { data: badges } = trpc.admin.badges.useQuery();
  const kp = data?.kpis;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const trend = kp && kp.gmvPrev30 > 0 ? ((kp.gmv30 - kp.gmvPrev30) / kp.gmvPrev30) * 100 : null;
  const statusTotal = data?.byStatus.reduce((s, r) => s + r.n, 0) ?? 0;
  const todo = kp ? [
    { n: kp.sellersPending, label: "seller applications to review", to: "/admin/sellers" },
    { n: kp.ridersPending, label: "rider applications to review", to: "/admin/riders" },
    { n: badges?.stories ?? 0, label: "stories waiting to be published", to: "/admin/stories" },
    { n: kp.openOrders, label: "orders waiting to be packed or picked up", to: "/admin/orders" },
    { n: kp.messagesFailed, label: "WhatsApp messages that failed", to: "/admin/messages" },
    { n: kp.productsLow, label: "products low on stock (5 or fewer)", to: "/admin/products" },
  ].filter((t) => t.n > 0) : [];

  return (
    <div>
      <PageHeader title={`${greeting}`} subtitle={`Here's how PEZA is doing · ${format(new Date(), "EEEE d MMMM")}`} />

      {todo.length > 0 && (
        <div className="mb-6 overflow-hidden rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white">
          <div className="flex items-center gap-2 border-b border-amber-100 px-5 py-2.5 text-[13px] font-semibold text-amber-900"><AlertTriangle className="h-4 w-4" /> Needs your attention</div>
          <div className="divide-y divide-amber-100/70">
            {todo.map((t) => (
              <button key={t.to + t.label} onClick={() => navigate(t.to)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left text-sm text-stone-700 hover:bg-amber-50/80">
                <span className="min-w-[28px] rounded-md bg-amber-400 px-1.5 py-0.5 text-center text-xs font-bold text-stone-900">{t.n}</span>
                <span className="flex-1">{t.label}</span>
                <ArrowRight className="h-4 w-4 text-amber-700/60" />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales · 30 days" icon={Wallet} tone="emerald" value={isLoading ? "…" : k(kp?.gmv30)} trend={trend} hint={<span>vs previous 30 days</span>} />
        <Stat label="Orders today" icon={ShoppingBag} tone="sky" value={isLoading ? "…" : kp?.ordersToday} hint={<span>{kp?.openOrders ?? 0} open · avg {k(kp?.avgOrder)}</span>} onClick={() => navigate("/admin/orders")} />
        <Stat label="On the road" icon={Truck} tone="violet" value={isLoading ? "…" : kp?.inTransit} hint={<span>{kp?.ridersOnline ?? 0} riders online now</span>} onClick={() => navigate("/admin/riders")} />
        <Stat label="Customers" icon={Users} tone="amber" value={isLoading ? "…" : kp?.usersTotal} hint={<span>+{kp?.usersNew7 ?? 0} this week</span>} onClick={() => navigate("/admin/people")} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Sales · last 14 days" action={<span className="text-xs text-stone-500">All time {k(kp?.gmv)}</span>}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.series ?? []} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f59e0b" stopOpacity={0.35} /><stop offset="100%" stopColor="#f59e0b" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="#f0eeeb" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#a8a29e" }} tickFormatter={(d: string) => format(new Date(d), "d MMM")} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#a8a29e" }} tickFormatter={(v: number) => (v >= 1000 ? `K${(v / 1000).toFixed(0)}k` : `K${v}`)} width={56} />
                <Tooltip cursor={{ stroke: "#d6d3d1" }} content={({ active, payload }) => active && payload?.length ? (
                  <div className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs shadow-lg">
                    <p className="font-medium text-stone-900">{format(new Date(payload[0].payload.day), "EEE d MMM")}</p>
                    <p className="text-stone-600">{k(payload[0].payload.revenue)} · {payload[0].payload.orders} orders</p>
                  </div>) : null} />
                <Area type="monotone" dataKey="revenue" stroke="#d97706" strokeWidth={2} fill="url(#rev)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Orders by status" action={<span className="text-xs text-stone-500">{kp?.ordersTotal ?? 0} total</span>}>
          {statusTotal === 0 ? <Empty title="No orders yet" text="They'll show here as they come in." /> : (
            <>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-stone-100">
                {STATUS_ORDER.map((s) => { const n = data?.byStatus.find((r) => r.status === s)?.n ?? 0; return n ? <div key={s} style={{ width: `${(n / statusTotal) * 100}%`, background: STATUS_COLOR[s] }} /> : null; })}
              </div>
              <ul className="mt-4 space-y-2.5">
                {STATUS_ORDER.map((s) => { const n = data?.byStatus.find((r) => r.status === s)?.n ?? 0; return (
                  <li key={s} className="flex items-center gap-2.5 text-sm">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLOR[s] }} />
                    <span className="flex-1 text-stone-600">{s === "shipped" ? "On the way" : s[0].toUpperCase() + s.slice(1)}</span>
                    <span className="tabular-nums font-medium text-stone-900">{n}</span>
                  </li>); })}
              </ul>
            </>
          )}
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Active sellers" icon={Store} value={kp?.sellersActive ?? "…"} hint={<span>{kp?.sellersPending ?? 0} waiting for approval</span>} onClick={() => navigate("/admin/sellers")} />
        <Stat label="Active riders" icon={Bike} value={kp?.ridersActive ?? "…"} hint={<span>{kp?.ridersPending ?? 0} waiting for approval</span>} onClick={() => navigate("/admin/riders")} />
        <Stat label="Products" icon={Package} value={kp?.productsTotal ?? "…"} hint={<span>{kp?.productsHidden ?? 0} hidden · {kp?.productsLow ?? 0} low stock</span>} onClick={() => navigate("/admin/products")} />
        <Stat label="Failed messages" icon={MessageSquareWarning} tone={kp?.messagesFailed ? "rose" : "stone"} value={kp?.messagesFailed ?? "…"} hint={<span>WhatsApp notifications</span>} onClick={() => navigate("/admin/messages")} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Latest orders" pad={false} action={<button onClick={() => navigate("/admin/orders")} className="text-xs font-medium text-amber-700 hover:text-amber-800">View all →</button>}>
          {!data?.recent.length ? <Empty title="No orders yet" /> : (
            <ul className="divide-y divide-stone-100">
              {data.recent.map((o) => (
                <li key={o.id}>
                  <button onClick={() => navigate(`/admin/orders?open=${o.id}`)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-stone-50">
                    <div className="min-w-0 flex-1"><p className="text-sm font-medium text-stone-900">{o.orderNumber}</p><p className="truncate text-xs text-stone-500">{o.buyer || "Customer"} · {o.channel === "whatsapp" ? "WhatsApp" : "Web"} · {ago(o.createdAt)}</p></div>
                    <Badge status={o.status} />
                    <span className="w-24 text-right text-sm font-medium tabular-nums text-stone-900">{k(o.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Top sellers" pad={false}>
          {!data?.topSellers.length ? <Empty title="No sales yet" /> : (
            <ol className="divide-y divide-stone-100">
              {data.topSellers.map((s, i) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-stone-100 text-[11px] font-semibold text-stone-600">{i + 1}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-stone-900">{s.name}</p><p className="text-xs text-stone-500">{s.units} units sold</p></div>
                  <span className="text-sm font-medium tabular-nums">{k(s.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
