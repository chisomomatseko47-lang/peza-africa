import { useState } from "react";
import { Store, Bike, ShoppingBag, Package, ShieldCheck, MessageSquare, Upload, Newspaper, Activity as ActivityIcon } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Card, Empty, PageHeader, Pager } from "./ui";
import { ago, when } from "./format";

const LIMIT = 50;
const LABELS: Record<string, string> = {
  "seller.approve": "approved a seller", "seller.reject": "rejected a seller application", "seller.suspend": "suspended a seller", "seller.reinstate": "reinstated a seller",
  "rider.application.approved": "approved a rider", "rider.application.rejected": "rejected a rider application", "rider.revoked": "removed a rider's access",
  "order.cancelled": "cancelled an order", "product.updated": "changed a product", "vendor.addProduct": "listed a new product", "vendor.fulfilment.pack": "packed an order", "vendor.fulfilment.ship": "set off to deliver an order", "vendor.fulfilment.deliver": "delivered an order",
  "user.admin.granted": "gave someone admin access", "user.admin.removed": "removed someone's admin access", "messages.retried": "retried WhatsApp messages", "story.published": "published a story", "story.publish": "published a story", "story.reject": "asked for changes to a story", "story.unpublish": "took down a story", "story.feature": "featured a story", "story.unfeature": "unfeatured a story",
};
const icon = (action: string) => action.startsWith("seller") || action.startsWith("vendor") ? Store : action.startsWith("rider") ? Bike : action.startsWith("order") ? ShoppingBag : action.startsWith("product") ? Package : action.startsWith("user") ? ShieldCheck : action.startsWith("messages") ? MessageSquare : action.startsWith("story") ? Newspaper : action.startsWith("import") ? Upload : ActivityIcon;

function describe(detail: unknown): string | null {
  if (!detail || typeof detail !== "object") return null;
  const d = detail as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof d.name === "string") parts.push(d.name);
  if (typeof d.orderNumber === "string") parts.push(d.orderNumber);
  if (typeof d.reason === "string") parts.push(`“${d.reason}”`);
  if (typeof d.note === "string" && d.note) parts.push(`“${d.note}”`);
  if (typeof d.isActive === "boolean") parts.push(d.isActive ? "shown in shop" : "hidden from shop");
  if (typeof d.featured === "boolean") parts.push(d.featured ? "featured" : "unfeatured");
  if (typeof d.isDeal === "boolean") parts.push(d.isDeal ? "added to deals" : "removed from deals");
  if (typeof d.stock === "number") parts.push(`stock set to ${d.stock}`);
  return parts.length ? parts.join(" · ") : null;
}

export default function Activity() {
  const [offset, setOffset] = useState(0);
  const { data, isLoading } = trpc.admin.activity.useQuery({ limit: LIMIT, offset });
  return (
    <div>
      <PageHeader title="Activity log" subtitle="Who did what in PEZA Admin and the seller dashboard. Kept for accountability." />
      <Card pad={false}>
        {isLoading ? <p className="p-6 text-sm text-stone-400">Loading…</p> : !data?.length ? <Empty title="No activity yet" /> : (
          <ol className="divide-y divide-stone-100">
            {data.map((a) => { const Icon = icon(a.action); const extra = describe(a.detail); return (
              <li key={a.id} className="flex items-start gap-3.5 px-5 py-3.5">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-600"><Icon className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-stone-700"><span className="font-medium text-stone-900">{a.actor || "Someone"}</span> {LABELS[a.action] ?? a.action.replace(/\./g, " ")} <span className="text-stone-400">· {a.targetType} {a.targetType === "profile" ? "" : `#${a.targetId}`}</span></p>
                  {extra && <p className="mt-0.5 truncate text-xs text-stone-500">{extra}</p>}
                </div>
                <time title={when(a.createdAt)} className="shrink-0 text-xs text-stone-400">{ago(a.createdAt)}</time>
              </li>); })}
          </ol>
        )}
      </Card>
      <Pager offset={offset} limit={LIMIT} total={data && data.length === LIMIT ? offset + LIMIT + 1 : offset + (data?.length ?? 0)} onChange={setOffset} />
    </div>
  );
}
