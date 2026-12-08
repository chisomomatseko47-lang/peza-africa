import { useState } from "react";
import { toast } from "sonner";
import { Store, Clock, ShieldAlert, CheckCircle2, Truck, Wallet, Users } from "lucide-react";
import { trpc } from "@/providers/trpc";

type Status = "none" | "pending" | "rejected" | "suspended" | "approved";
type Prefill = { businessName?: string | null; businessType?: string | null; businessDescription?: string | null; phone?: string | null; city?: string | null; address?: string | null; reviewNote?: string | null; appliedAt?: Date | string | null };

const TYPES = ["Phones & electronics", "Fashion & shoes", "Beauty & personal care", "Groceries", "Home & living", "Baby & kids", "Automotive", "Agriculture", "Other"];

export default function SellerApplication({ status, prefill }: { status: Status; prefill: Prefill }) {
  const utils = trpc.useUtils();
  const [editing, setEditing] = useState(status === "none" || status === "rejected");
  const [form, setForm] = useState({ businessName: prefill.businessName ?? "", businessType: prefill.businessType ?? "", businessDescription: prefill.businessDescription ?? "", phone: prefill.phone ?? "", city: prefill.city ?? "", address: prefill.address ?? "" });
  const apply = trpc.vendor.applyAsSeller.useMutation({
    onSuccess: () => { toast.success("Application sent. PEZA will review it shortly."); setEditing(false); utils.vendor.sellerStatus.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const input = "w-full rounded-xl border border-peza-cream-dark bg-white px-3.5 py-2.5 text-sm text-peza-brown outline-none focus:border-peza-orange focus:ring-4 focus:ring-peza-orange/10";

  if (status === "suspended") return (
    <Shell icon={<ShieldAlert className="h-7 w-7 text-red-600" />} tone="bg-red-50" title="Your seller account is suspended">
      <p className="text-sm text-gray-600">Your products are hidden from shoppers for now.{prefill.reviewNote ? ` Reason: ${prefill.reviewNote}` : ""}</p>
      <p className="mt-2 text-sm text-gray-600">Contact PEZA support on WhatsApp to sort it out.</p>
    </Shell>
  );

  if (status === "pending" && !editing) return (
    <Shell icon={<Clock className="h-7 w-7 text-amber-600" />} tone="bg-amber-50" title="Your application is being reviewed">
      <p className="text-sm text-gray-600">Thanks for applying to sell on PEZA as <b>{form.businessName}</b>. We usually review applications within one working day. You'll get a notification when you're approved.</p>
      <button onClick={() => setEditing(true)} className="mt-4 text-sm font-semibold text-peza-orange">Update my details</button>
    </Shell>
  );

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-peza-brown to-[#5d3a2e] p-6 text-white">
        <Store className="h-8 w-8 text-peza-gold" />
        <h1 className="mt-3 text-2xl font-extrabold">Sell on PEZA</h1>
        <p className="mt-1 text-sm text-white/75">Reach buyers across Zambia on the web and WhatsApp. Tell us about your business and we'll approve you.</p>
        <div className="mt-5 grid grid-cols-3 gap-2 text-center text-[11px]">
          {[[Users, "Buyers nationwide"], [Truck, "PEZA riders deliver"], [Wallet, "Cash on delivery"]].map(([Icon, label]) => { const I = Icon as typeof Users; return <div key={label as string} className="rounded-xl bg-white/10 px-2 py-3"><I className="mx-auto mb-1 h-4 w-4 text-peza-gold" />{label as string}</div>; })}
        </div>
      </div>

      {status === "rejected" && <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Your last application wasn't approved{prefill.reviewNote ? `: ${prefill.reviewNote}` : "."} Update your details and send it again.</div>}

      <form onSubmit={(e) => { e.preventDefault(); apply.mutate({ ...form, businessDescription: form.businessDescription || undefined, address: form.address || undefined }); }} className="mt-5 space-y-4 rounded-3xl border border-peza-cream-dark bg-white p-5 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-xs font-semibold text-peza-brown">Business name *</span><input required value={form.businessName} onChange={set("businessName")} className={input} placeholder="e.g. Mwila Electronics" /></label>
          <label className="block"><span className="mb-1 block text-xs font-semibold text-peza-brown">What do you sell? *</span>
            <select required value={form.businessType} onChange={set("businessType")} className={input}><option value="">Choose…</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </label>
          <label className="block"><span className="mb-1 block text-xs font-semibold text-peza-brown">WhatsApp number *</span><input required value={form.phone} onChange={set("phone")} className={input} placeholder="097 123 4567" inputMode="tel" /></label>
          <label className="block"><span className="mb-1 block text-xs font-semibold text-peza-brown">Town / city *</span><input required value={form.city} onChange={set("city")} className={input} placeholder="Lusaka" /></label>
        </div>
        <label className="block"><span className="mb-1 block text-xs font-semibold text-peza-brown">Shop or pickup address</span><input value={form.address} onChange={set("address")} className={input} placeholder="Where riders collect orders" /></label>
        <label className="block"><span className="mb-1 block text-xs font-semibold text-peza-brown">About your business</span><textarea value={form.businessDescription} onChange={set("businessDescription")} rows={3} className={input} placeholder="How long you've been selling, where you get stock, anything that helps us approve you" /></label>
        <button type="submit" disabled={apply.isPending} className="flex w-full items-center justify-center gap-2 rounded-xl bg-peza-orange py-3 text-sm font-bold text-white disabled:opacity-60">
          <CheckCircle2 className="h-4 w-4" /> {apply.isPending ? "Sending…" : status === "pending" ? "Update application" : "Send application"}
        </button>
        <p className="text-center text-[11px] text-gray-400">Your products go live once PEZA approves your account.</p>
      </form>
    </div>
  );
}

function Shell({ icon, tone, title, children }: { icon: React.ReactNode; tone: string; title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${tone}`}>{icon}</span>
      <h1 className="mt-4 text-xl font-extrabold text-peza-brown">{title}</h1>
      <div className="mt-2">{children}</div>
    </div>
  );
}
