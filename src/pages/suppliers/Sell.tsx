import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { Plus, Trash2, Upload, Package, ShieldCheck, FileText, X, ImagePlus } from "lucide-react";
import { trpc } from "@/providers/trpc";
import {
  TRADE_CATEGORIES, TRADE_CATEGORY_KEYS, SOURCE_COUNTRIES, DEAL_LANGUAGES, DEAL_LANGUAGE_KEYS, VERIFICATION_TIERS, REQUESTABLE_TIERS, INCOTERMS, INCOTERM_KEYS, UNITS,
  validateTiers, tierRank, formatUsd, type TradeCategory, type DealLanguage, type RequestableTier, type Incoterm, type Unit,
} from "../../../shared/trade";
import { Page, Title, Card, Field, Input, Select, TextArea, Button, LinkButton, Loading, ErrorState, Empty, TierBadge } from "./ui";
import { num, readAsDataUrl, shrinkImage, day, cx } from "./format";

type Supplier = { id: number; name: string; slug: string; image: string | null; city: string; country: string; category: TradeCategory; description: string | null; tier: string; businessType: string; yearEstablished: number | null; exportMarkets: string[]; languages: DealLanguage[]; responseHours: number | null; status: string };

export default function Sell() {
  const q = trpc.trade.mySupplier.useQuery();
  const utils = trpc.useUtils();
  const [editing, setEditing] = useState(false);
  if (q.isLoading) return <Page><Loading /></Page>;
  if (q.error) return <Page><ErrorState message="Couldn't load your supplier account." onRetry={() => q.refetch()} /></Page>;

  if (!q.data || editing) {
    return (
      <Page className="max-w-2xl">
        <Title sub="List wholesale products and quote on requests from shop owners and distributors in Zambia and the region.">{q.data ? "Edit business profile" : "Sell to African buyers"}</Title>
        <SupplierForm initial={q.data?.supplier as Supplier | undefined} onSaved={() => { setEditing(false); utils.trade.mySupplier.invalidate(); }} onCancel={q.data ? () => setEditing(false) : undefined} />
      </Page>
    );
  }

  const s = q.data.supplier as Supplier;
  const verifications = q.data.verifications as { id: number; requestedTier: RequestableTier; status: string; reviewNote: string | null; createdAt: Date }[];
  const products = q.data.products as { id: number; title: string; status: string; moq: number; unit: string; image: string | null; fromPriceUsd: string | null }[];
  const pending = verifications.find((v) => v.status === "pending");
  const lastRejected = verifications[0]?.status === "rejected" ? verifications[0] : null;

  return (
    <Page>
      <Card className="mb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-xl font-extrabold text-peza-brown">{s.name}</h1><p className="text-sm text-gray-500">{s.city}, {s.country} · {TRADE_CATEGORIES[s.category] ?? s.category}</p><div className="mt-2"><TierBadge tier={s.tier} size="md" /></div></div>
          <div className="flex gap-2"><LinkButton to={`/suppliers/s/${s.slug}`} tone="ghost">Public page</LinkButton><Button tone="ghost" onClick={() => setEditing(true)}>Edit</Button></div>
        </div>
        {s.status !== "active" && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800">Your account is suspended. Contact PEZA.</p>}
      </Card>

      <Card className="mb-4">
        <h2 className="mb-1 flex items-center gap-1.5 text-base font-extrabold text-peza-brown"><ShieldCheck className="h-5 w-5 text-emerald-600" />Verification</h2>
        {tierRank(s.tier) === 0 && <p className="mb-3 text-sm text-gray-600">Buyers can't see your products and you can't quote until PEZA verifies your business. It's free and a person checks every application.</p>}
        {pending ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">“{VERIFICATION_TIERS[pending.requestedTier].label}” sent {day(pending.createdAt)}. PEZA usually replies within 2 working days.</p>
          : tierRank(s.tier) >= 3 ? <p className="text-sm text-gray-600">You have the highest verification level.</p>
          : <VerificationForm currentTier={s.tier} rejected={lastRejected?.reviewNote ?? null} onDone={() => utils.trade.mySupplier.invalidate()} />}
      </Card>

      <div className="mb-3 flex items-center justify-between"><h2 className="text-base font-extrabold text-peza-brown">Products</h2><LinkButton to="/suppliers/sell/product/new"><Plus className="h-4 w-4" /> Add product</LinkButton></div>
      {!products.length ? <Empty icon={Package} title="No products yet" text="Add your first product with wholesale price tiers, minimum order and carton details." /> : (
        <div className="space-y-2">{products.map((p) => (
          <Link key={p.id} to={`/suppliers/sell/product/${p.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-peza-cream-dark/80 hover:shadow-peza">
            <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-peza-cream">{p.image ? <img src={p.image} alt="" className="h-full w-full object-cover" /> : <Package className="h-6 w-6 text-peza-brown/30" />}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-peza-brown">{p.title}</p><p className="text-xs text-gray-500">MOQ {p.moq.toLocaleString()} {p.unit}{p.fromPriceUsd ? ` · from ${formatUsd(p.fromPriceUsd)}` : ""}</p></div>
            <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-bold", p.status === "active" ? (tierRank(s.tier) ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800") : "bg-stone-100 text-stone-600")}>{p.status === "active" ? (tierRank(s.tier) ? "Live" : "Waiting for verification") : "Draft"}</span>
          </Link>
        ))}</div>
      )}
      <div className="mt-6 grid gap-2 sm:grid-cols-2"><LinkButton to="/suppliers/rfqs" tone="ghost"><FileText className="h-4 w-4" /> Quote on buyer requests</LinkButton><LinkButton to="/suppliers/orders" tone="ghost">Orders you're fulfilling</LinkButton></div>
    </Page>
  );
}

function SupplierForm({ initial, onSaved, onCancel }: { initial?: Supplier; onSaved: () => void; onCancel?: () => void }) {
  const [f, setF] = useState({ name: initial?.name ?? "", businessType: (initial?.businessType ?? "manufacturer") as "manufacturer" | "trading_company" | "wholesaler" | "exporter", country: initial?.country ?? "China", city: initial?.city ?? "", category: initial?.category ?? ("electronics" as TradeCategory), description: initial?.description ?? "", yearEstablished: initial?.yearEstablished ? String(initial.yearEstablished) : "", exportMarkets: (initial?.exportMarkets ?? []).join(", "), languages: initial?.languages ?? (["en"] as DealLanguage[]), responseHours: initial?.responseHours ? String(initial.responseHours) : "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = trpc.trade.saveSupplier.useMutation({ onSuccess: () => { toast.success("Business profile saved"); onSaved(); }, onError: (e) => toast.error(e.message) });
  const verified = !!initial && tierRank(initial.tier) > 0;
  return (
    <Card>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ name: f.name, businessType: f.businessType, country: f.country, city: f.city, category: f.category, description: f.description, yearEstablished: num(f.yearEstablished), exportMarkets: f.exportMarkets.split(",").map((x) => x.trim()).filter((x) => x.length >= 2), languages: f.languages, responseHours: num(f.responseHours), image: initial?.image ?? null }); }}>
        <Field label="Registered business name" hint={verified ? "Verified: contact PEZA to change it." : "Exactly as on your business licence."}><Input required minLength={2} maxLength={120} value={f.name} onChange={set("name")} disabled={verified} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Business type"><Select value={f.businessType} onChange={set("businessType")}><option value="manufacturer">Manufacturer</option><option value="trading_company">Trading company</option><option value="wholesaler">Wholesaler</option><option value="exporter">Exporter</option></Select></Field>
          <Field label="Main category"><Select value={f.category} onChange={set("category")}>{TRADE_CATEGORY_KEYS.map((c) => <option key={c} value={c}>{TRADE_CATEGORIES[c]}</option>)}</Select></Field>
          <Field label="Country"><Select value={f.country} onChange={set("country")}>{SOURCE_COUNTRIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="City"><Input required value={f.city} onChange={set("city")} placeholder="e.g. Guangzhou" /></Field>
          <Field label="Year established"><Input type="number" min={1900} max={2100} value={f.yearEstablished} onChange={set("yearEstablished")} /></Field>
          <Field label="Reply time (hours)"><Input type="number" min={1} max={168} value={f.responseHours} onChange={set("responseHours")} placeholder="e.g. 12" /></Field>
        </div>
        <Field label="About your business"><TextArea maxLength={2000} value={f.description} onChange={set("description")} placeholder="What you make, capacity, certifications, markets you already ship to." /></Field>
        <Field label="Countries you export to" hint="Separate with commas"><Input value={f.exportMarkets} onChange={set("exportMarkets")} placeholder="Zambia, Malawi, DRC" /></Field>
        <fieldset><legend className="text-xs font-bold text-gray-600">Languages your team chats in</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">{DEAL_LANGUAGE_KEYS.map((l) => { const on = f.languages.includes(l); return <button type="button" key={l} onClick={() => setF((x) => ({ ...x, languages: on ? x.languages.filter((y) => y !== l) : [...x.languages, l] }))} className={cx("rounded-lg px-2.5 py-1.5 text-xs font-bold ring-1", on ? "bg-peza-brown text-white ring-peza-brown" : "bg-white text-peza-brown ring-peza-cream-dark")}>{DEAL_LANGUAGES[l]}</button>; })}</div>
        </fieldset>
        <div className="flex gap-2">{onCancel && <Button type="button" tone="ghost" onClick={onCancel}>Cancel</Button>}<Button type="submit" className="flex-1" loading={save.isPending} disabled={!f.languages.length}>Save profile</Button></div>
      </form>
    </Card>
  );
}

function VerificationForm({ currentTier, rejected, onDone }: { currentTier: string; rejected: string | null; onDone: () => void }) {
  const options = REQUESTABLE_TIERS.filter((t) => tierRank(t) > tierRank(currentTier));
  const [f, setF] = useState({ requestedTier: options[0] as RequestableTier, registrationNumber: "", taxNumber: "", exportLicenceNumber: "", auditReportRef: "", contactName: "", contactRole: "", contactPhone: "" });
  const [docs, setDocs] = useState<{ name: string; data: string }[]>([]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = trpc.trade.submitVerification.useMutation({ onSuccess: () => { toast.success("Sent to PEZA for review"); onDone(); }, onError: (e) => toast.error(e.message) });
  const rank = tierRank(f.requestedTier);
  const addDoc = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) { toast.error("Each document must be under 5 MB"); return; }
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) { toast.error("Upload a PDF, JPEG or PNG"); return; }
    const data = await readAsDataUrl(file);
    setDocs((d) => [...d, { name: file.name, data }].slice(0, 4));
  };
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit.mutate({ ...f, taxNumber: f.taxNumber || undefined, exportLicenceNumber: f.exportLicenceNumber || undefined, auditReportRef: f.auditReportRef || undefined, documents: docs.map((d) => d.data) }); }}>
      {rejected && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800"><b>Last application wasn't approved:</b> {rejected}</p>}
      <Field label="Level to apply for"><Select value={f.requestedTier} onChange={set("requestedTier")}>{options.map((t) => <option key={t} value={t}>{VERIFICATION_TIERS[t].label}: {VERIFICATION_TIERS[t].evidence}</option>)}</Select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Business registration no."><Input required minLength={3} value={f.registrationNumber} onChange={set("registrationNumber")} placeholder="e.g. USCC / trade licence" /></Field>
        <Field label="Tax number" hint="Optional"><Input value={f.taxNumber} onChange={set("taxNumber")} placeholder="e.g. TRN" /></Field>
        {rank >= 2 && <Field label="Export licence / customs no." className="col-span-2"><Input required value={f.exportLicenceNumber} onChange={set("exportLicenceNumber")} /></Field>}
        {rank >= 3 && <Field label="Audit firm and report number" className="col-span-2"><Input required value={f.auditReportRef} onChange={set("auditReportRef")} placeholder="e.g. SGS, report 2026-12345" /></Field>}
        <Field label="Contact name"><Input required value={f.contactName} onChange={set("contactName")} /></Field>
        <Field label="Their role"><Input required value={f.contactRole} onChange={set("contactRole")} placeholder="Director" /></Field>
        <Field label="Phone (with country code)" className="col-span-2"><Input required type="tel" value={f.contactPhone} onChange={set("contactPhone")} placeholder="+86 138 0000 0000" /></Field>
      </div>
      <div>
        <p className="text-xs font-bold text-gray-600">Documents <span className="font-normal text-gray-400">(PDF, JPEG or PNG, up to 4, 5 MB each). Kept private: only PEZA reviewers see them.</span></p>
        <ul className="mt-1 space-y-1">{docs.map((d, i) => <li key={i} className="flex items-center justify-between rounded-lg bg-peza-cream/60 px-3 py-1.5 text-xs font-semibold text-peza-brown"><span className="truncate">{d.name}</span><button type="button" aria-label={`Remove ${d.name}`} onClick={() => setDocs((x) => x.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button></li>)}</ul>
        {docs.length < 4 && <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-peza-brown ring-1 ring-peza-cream-dark"><Upload className="h-4 w-4" />Add document<input type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void addDoc(file); }} /></label>}
      </div>
      <Button type="submit" className="w-full" loading={submit.isPending} disabled={!docs.length}>Send for verification</Button>
    </form>
  );
}

// ── Product editor ───────────────────────────────────────────────────────────
type TierText = { minQty: string; maxQty: string; unitPriceUsd: string };
export function ProductEditor() {
  const { id } = useParams();
  const isNew = id === "new";
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const existing = trpc.trade.product.useQuery({ id: Number(id) }, { enabled: !isNew });
  if (!isNew && existing.isLoading) return <Page className="max-w-3xl"><Loading /></Page>;
  if (!isNew && (existing.error || !existing.data || !(existing.data as { isOwner: boolean }).isOwner)) return <Page className="max-w-3xl"><Empty icon={Package} title="Product not found" action={<LinkButton to="/suppliers/sell" tone="ghost">Back</LinkButton>} /></Page>;
  return <ProductForm key={id} initial={isNew ? null : (existing.data as unknown as ProductData)} onSaved={(r) => { utils.trade.invalidate(); toast.success(r.visible ? "Saved and live for buyers" : "Saved"); navigate("/suppliers/sell"); }} />;
}

type ProductData = { id: number; title: string; description: string; category: TradeCategory; hsCode: string | null; images: string[]; moq: number; unit: Unit; unitWeightKg: number | null; unitsPerCarton: number | null; cartonLengthCm: number | null; cartonWidthCm: number | null; cartonHeightCm: number | null; cartonWeightKg: number | null; incoterms: Incoterm[]; originPort: string | null; leadTimeDaysMin: number | null; leadTimeDaysMax: number | null; sampleAvailable: boolean; samplePriceUsd: string | null; status: string; tiers: { minQty: number; maxQty: number | null; unitPriceUsd: string }[] };

function ProductForm({ initial, onSaved }: { initial: ProductData | null; onSaved: (r: { id: number; visible: boolean }) => void }) {
  const s = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  const [f, setF] = useState({ title: initial?.title ?? "", description: initial?.description ?? "", category: initial?.category ?? ("electronics" as TradeCategory), hsCode: initial?.hsCode ?? "", moq: s(initial?.moq ?? 100), unit: initial?.unit ?? ("piece" as Unit), unitWeightKg: s(initial?.unitWeightKg), unitsPerCarton: s(initial?.unitsPerCarton), cartonLengthCm: s(initial?.cartonLengthCm), cartonWidthCm: s(initial?.cartonWidthCm), cartonHeightCm: s(initial?.cartonHeightCm), cartonWeightKg: s(initial?.cartonWeightKg), originPort: initial?.originPort ?? "", leadTimeDaysMin: s(initial?.leadTimeDaysMin), leadTimeDaysMax: s(initial?.leadTimeDaysMax), sampleAvailable: initial?.sampleAvailable ?? false, samplePriceUsd: initial?.samplePriceUsd ?? "" });
  const [incoterms, setIncoterms] = useState<Incoterm[]>(initial?.incoterms ?? ["FOB"]);
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [tiers, setTiers] = useState<TierText[]>(initial?.tiers.map((t) => ({ minQty: String(t.minQty), maxQty: s(t.maxQty), unitPriceUsd: t.unitPriceUsd })) ?? [{ minQty: "100", maxQty: "499", unitPriceUsd: "" }, { minQty: "500", maxQty: "", unitPriceUsd: "" }]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = trpc.trade.saveProduct.useMutation({ onSuccess: onSaved, onError: (e) => toast.error(e.message) });
  const upload = trpc.trade.uploadProductImage.useMutation({ onError: (e) => toast.error(e.message) });
  const archive = trpc.trade.setProductStatus.useMutation({ onSuccess: () => onSaved({ id: initial!.id, visible: false }), onError: (e) => toast.error(e.message) });

  const moq = Math.floor(Number(f.moq));
  const parsedTiers = tiers.map((t) => ({ minQty: Math.floor(Number(t.minQty)), maxQty: t.maxQty.trim() === "" ? null : Math.floor(Number(t.maxQty)), unitPriceUsd: t.unitPriceUsd.trim() }));
  const tierErrors = validateTiers(parsedTiers, moq);
  const setTier = (i: number, k: keyof TierText, v: string) => setTiers((ts) => ts.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  // A new break starts right after the previous one ends (the supplier fills in the rest).
  const addTier = () => setTiers((ts) => { const last = ts.at(-1); return [...ts, { minQty: last?.maxQty ? String(Number(last.maxQty) + 1) : "", maxQty: "", unitPriceUsd: "" }].slice(0, 10); });

  const addImage = async (file: File) => {
    let dataUrl: string;
    try { dataUrl = await shrinkImage(file); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't read that photo"); return; }
    upload.mutate({ dataUrl }, { onSuccess: (r) => setImages((x) => [...x, r.url].slice(0, 8)) });
  };

  const submit = (status: "draft" | "active") => {
    if (tierErrors.length) { toast.error(tierErrors[0]); return; }
    save.mutate({ id: initial?.id, title: f.title, description: f.description, category: f.category, hsCode: f.hsCode || undefined, images, moq, unit: f.unit, unitWeightKg: num(f.unitWeightKg), unitsPerCarton: num(f.unitsPerCarton), cartonLengthCm: num(f.cartonLengthCm), cartonWidthCm: num(f.cartonWidthCm), cartonHeightCm: num(f.cartonHeightCm), cartonWeightKg: num(f.cartonWeightKg), incoterms, originPort: f.originPort || undefined, leadTimeDaysMin: num(f.leadTimeDaysMin), leadTimeDaysMax: num(f.leadTimeDaysMax), sampleAvailable: f.sampleAvailable, samplePriceUsd: f.sampleAvailable ? f.samplePriceUsd : "", status, tiers: parsedTiers });
  };

  return (
    <Page className="max-w-3xl">
      <Title>{initial ? "Edit product" : "Add a wholesale product"}</Title>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit("active"); }}>
        <Card className="space-y-4">
          <Field label="Product name"><Input required minLength={3} maxLength={140} value={f.title} onChange={set("title")} placeholder="e.g. 20000mAh Power Bank, USB-C PD 22.5W" /></Field>
          <Field label="Description"><TextArea maxLength={4000} value={f.description} onChange={set("description")} placeholder="Specs, materials, colours, packaging, certifications (CE, FCC…)" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><Select value={f.category} onChange={set("category")}>{TRADE_CATEGORY_KEYS.map((c) => <option key={c} value={c}>{TRADE_CATEGORIES[c]}</option>)}</Select></Field>
            <Field label="HS code" hint="4–10 digits. Helps buyers estimate duty."><Input inputMode="numeric" value={f.hsCode} onChange={set("hsCode")} placeholder="e.g. 8507.60" /></Field>
          </div>
          <div>
            <p className="text-xs font-bold text-gray-600">Photos <span className="font-normal text-gray-400">(up to 8)</span></p>
            <div className="mt-1 flex flex-wrap gap-2">
              {images.map((src) => <div key={src} className="relative h-20 w-20 overflow-hidden rounded-xl ring-1 ring-peza-cream-dark"><img src={src} alt="" className="h-full w-full object-cover" /><button type="button" aria-label="Remove photo" onClick={() => setImages((x) => x.filter((y) => y !== src))} className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white"><X className="h-3.5 w-3.5" /></button></div>)}
              {images.length < 8 && <label className={cx("grid h-20 w-20 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-peza-cream-dark text-peza-brown/60", upload.isPending && "animate-pulse")}><ImagePlus className="h-6 w-6" /><input type="file" accept="image/*" className="hidden" disabled={upload.isPending} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void addImage(file); }} /></label>}
            </div>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-sm font-extrabold text-peza-brown">Wholesale pricing (USD)</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Minimum order (MOQ)"><Input required type="number" min={1} value={f.moq} onChange={(e) => { set("moq")(e); setTier(0, "minQty", e.target.value); }} /></Field>
            <Field label="Unit"><Select value={f.unit} onChange={set("unit")}>{UNITS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
          </div>
          <div className="space-y-2">
            {tiers.map((t, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                <Field label={i === 0 ? "From qty" : " "}><Input type="number" min={1} value={t.minQty} disabled={i === 0} onChange={(e) => setTier(i, "minQty", e.target.value)} aria-label={`Tier ${i + 1} from quantity`} /></Field>
                <Field label={i === 0 ? "To qty" : " "}><Input type="number" min={1} value={t.maxQty} placeholder={i === tiers.length - 1 ? "and up" : ""} onChange={(e) => setTier(i, "maxQty", e.target.value)} aria-label={`Tier ${i + 1} to quantity`} /></Field>
                <Field label={i === 0 ? "$ per unit" : " "}><Input inputMode="decimal" required value={t.unitPriceUsd} onChange={(e) => setTier(i, "unitPriceUsd", e.target.value)} placeholder="0.00" aria-label={`Tier ${i + 1} unit price`} /></Field>
                <button type="button" disabled={tiers.length === 1} onClick={() => setTiers((ts) => ts.filter((_, j) => j !== i))} aria-label={`Remove tier ${i + 1}`} className="mb-1 rounded-lg p-2 text-gray-400 hover:text-rose-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
          {tiers.length < 10 && <button type="button" onClick={addTier} className="inline-flex items-center gap-1 text-xs font-bold text-peza-orange"><Plus className="h-3.5 w-3.5" />Add price break</button>}
          {tierErrors.length > 0 && tiers.some((t) => t.unitPriceUsd) && <ul className="list-disc pl-5 text-xs font-semibold text-rose-600">{tierErrors.slice(0, 3).map((e) => <li key={e}>{e}</li>)}</ul>}
        </Card>

        <Card className="space-y-3">
          <h2 className="text-sm font-extrabold text-peza-brown">Shipping & packing</h2>
          <fieldset><legend className="text-xs font-bold text-gray-600">Incoterms you offer</legend>
            <div className="mt-1 flex flex-wrap gap-1.5">{INCOTERM_KEYS.map((t) => { const on = incoterms.includes(t); return <button type="button" key={t} title={INCOTERMS[t]} onClick={() => setIncoterms((x) => (on ? x.filter((y) => y !== t) : [...x, t]))} className={cx("rounded-lg px-3 py-1.5 text-xs font-bold ring-1", on ? "bg-peza-brown text-white ring-peza-brown" : "bg-white text-peza-brown ring-peza-cream-dark")}>{t}</button>; })}</div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Units per carton"><Input type="number" min={1} value={f.unitsPerCarton} onChange={set("unitsPerCarton")} /></Field>
            <Field label="Unit weight (kg)"><Input inputMode="decimal" value={f.unitWeightKg} onChange={set("unitWeightKg")} /></Field>
            <Field label="Carton weight (kg)"><Input inputMode="decimal" value={f.cartonWeightKg} onChange={set("cartonWeightKg")} /></Field>
            <Field label="Carton length (cm)"><Input inputMode="decimal" value={f.cartonLengthCm} onChange={set("cartonLengthCm")} /></Field>
            <Field label="Carton width (cm)"><Input inputMode="decimal" value={f.cartonWidthCm} onChange={set("cartonWidthCm")} /></Field>
            <Field label="Carton height (cm)"><Input inputMode="decimal" value={f.cartonHeightCm} onChange={set("cartonHeightCm")} /></Field>
            <Field label="Ships from (port)"><Input value={f.originPort} onChange={set("originPort")} placeholder="e.g. Shenzhen" /></Field>
            <Field label="Lead time from (days)"><Input type="number" min={1} max={365} value={f.leadTimeDaysMin} onChange={set("leadTimeDaysMin")} /></Field>
            <Field label="Lead time to (days)"><Input type="number" min={1} max={365} value={f.leadTimeDaysMax} onChange={set("leadTimeDaysMax")} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-peza-brown"><input type="checkbox" checked={f.sampleAvailable} onChange={(e) => setF((x) => ({ ...x, sampleAvailable: e.target.checked }))} className="h-4 w-4 accent-peza-orange" />Samples available</label>
          {f.sampleAvailable && <Field label="Sample price $ (0 = free)" className="max-w-[200px]"><Input inputMode="decimal" required value={f.samplePriceUsd} onChange={set("samplePriceUsd")} /></Field>}
        </Card>

        <div className="sticky bottom-20 z-10 flex flex-wrap gap-2 rounded-2xl bg-white/95 p-3 ring-1 ring-peza-cream-dark backdrop-blur sm:bottom-4">
          <Button type="button" tone="ghost" onClick={() => submit("draft")} loading={save.isPending && save.variables?.status === "draft"}>Save draft</Button>
          <Button type="submit" className="flex-1" loading={save.isPending && save.variables?.status === "active"} disabled={!incoterms.length}>Publish</Button>
          {initial && <Button type="button" tone="ghost" className="!text-rose-600" onClick={() => archive.mutate({ id: initial.id, status: "archived" })} loading={archive.isPending}>Remove</Button>}
        </div>
      </form>
    </Page>
  );
}
