import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { Avatar, Badge, Button, Confirm, Pager, PageHeader, SearchBox, Table, Tabs, Toolbar } from "./ui";
import { ago, k, useDebounced } from "./format";

type Role = "all" | "customer" | "vendor" | "rider" | "admin";
const LIMIT = 30;

export default function People() {
  const { user } = useAuth();
  const [role, setRole] = useState<Role>("all");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [pending, setPending] = useState<{ id: string; name: string; admin: boolean } | null>(null);
  const q = useDebounced(search);
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.admin.users.useQuery({ role, search: q || undefined, limit: LIMIT, offset });
  const setAdmin = trpc.admin.setAdmin.useMutation({ onSuccess: (_r, v) => { toast.success(v.admin ? "Admin access given" : "Admin access removed"); setPending(null); utils.admin.users.invalidate(); }, onError: (e) => toast.error(e.message) });

  return (
    <div>
      <PageHeader title="Customers & staff" subtitle="Everyone with a PEZA account. Give or remove admin access here." />
      <Toolbar>
        <Tabs value={role} onChange={(r) => { setRole(r); setOffset(0); }} options={[{ value: "all", label: "Everyone" }, { value: "customer", label: "Customers" }, { value: "vendor", label: "Sellers" }, { value: "rider", label: "Riders" }, { value: "admin", label: "Admins" }]} />
        <SearchBox value={search} onChange={(v) => { setSearch(v); setOffset(0); }} placeholder="Name, phone or email" />
      </Toolbar>
      <Table loading={isLoading} empty={!data?.users.length} head={["Person", "Contact", "Role", "Orders", "Spent", "Joined", ""]}>
        {data?.users.map((u) => (
          <tr key={u.id} className="hover:bg-stone-50/80">
            <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar name={u.name || u.phone || u.email} /><div className="min-w-0"><p className="truncate font-medium text-stone-900">{u.name || "No name"}{u.id === user?.id && <span className="ml-1.5 text-xs font-normal text-stone-400">(you)</span>}</p><p className="truncate text-xs text-stone-500">{u.city || "—"}</p></div></div></td>
            <td className="px-4 py-3"><p className="text-stone-700">{u.phone || "—"}</p><p className="text-xs text-stone-500">{u.email}</p></td>
            <td className="px-4 py-3"><div className="flex flex-wrap gap-1"><Badge status={u.role} />{u.sellerStatus && u.role !== "vendor" && <Badge status={u.sellerStatus} label={`Seller ${u.sellerStatus}`} />}</div></td>
            <td className="px-4 py-3 tabular-nums text-stone-700">{u.orders}</td>
            <td className="px-4 py-3 tabular-nums text-stone-700">{k(u.spent)}</td>
            <td className="px-4 py-3 text-stone-500">{ago(u.createdAt)}</td>
            <td className="px-4 py-3 text-right">
              {u.role === "admin"
                ? u.id !== user?.id && <Button size="sm" icon={ShieldOff} onClick={() => setPending({ id: u.id, name: u.name || "this person", admin: false })}>Remove admin</Button>
                : u.role !== "rider" && <Button size="sm" tone="ghost" icon={ShieldCheck} onClick={() => setPending({ id: u.id, name: u.name || "this person", admin: true })}>Make admin</Button>}
            </td>
          </tr>
        ))}
      </Table>
      <Pager offset={offset} limit={LIMIT} total={data?.total ?? 0} onChange={setOffset} />
      {pending && <Confirm open onClose={() => setPending(null)} title={pending.admin ? `Make ${pending.name} an admin?` : `Remove admin from ${pending.name}?`}
        text={pending.admin ? "Admins can approve sellers and riders, cancel orders, hide products and give other people admin access." : "They'll lose access to PEZA Admin straight away."}
        confirmLabel={pending.admin ? "Make admin" : "Remove admin"} tone={pending.admin ? "primary" : "danger"} loading={setAdmin.isPending} onConfirm={() => setAdmin.mutate({ userId: pending.id, admin: pending.admin })} />}
    </div>
  );
}
