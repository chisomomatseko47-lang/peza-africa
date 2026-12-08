import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { Calculator, Info } from "lucide-react";
import { landedCost, formatNgwee, formatUsd, decimal, LANDED_COST_DEFAULTS, DUTY_BANDS, type LandedCostInput } from "../../../shared/trade";
import { Page, Title, Card, Field, Input } from "./ui";
import { cx } from "./format";

/** A starting point only. People are told to type today's rate; their last rate is remembered on this device. */
const FALLBACK_FX = "27.00";
const FX_KEY = "peza.trade.fx";
const readFx = () => { try { return localStorage.getItem(FX_KEY) || FALLBACK_FX; } catch { return FALLBACK_FX; } };

export default function LandedCost() {
  const [params] = useSearchParams();
  const [form, setForm] = useState({
    quantity: params.get("qty") ?? "1000",
    goodsUsd: params.get("goods") ?? "",
    freightUsd: params.get("freight") ?? "",
    insuranceUsd: params.get("insurance") ?? "",
    fxRate: readFx(),
    clearingZmw: "",
    localDeliveryZmw: "",
    ...Object.fromEntries(Object.entries(LANDED_COST_DEFAULTS).map(([k, v]) => [k, String(v)])),
  } as Record<string, string>);
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (!/^\d+(\.\d{1,4})?$/.test(form.fxRate)) return;
    try { localStorage.setItem(FX_KEY, form.fxRate); } catch { /* private mode: nothing to remember */ }
  }, [form.fxRate]);

  const input: LandedCostInput = {
    quantity: Math.floor(Number(form.quantity)), goodsUsd: form.goodsUsd, freightUsd: form.freightUsd, insuranceUsd: form.insuranceUsd, fxRate: form.fxRate,
    clearingZmw: form.clearingZmw, localDeliveryZmw: form.localDeliveryZmw,
    insuranceRatePct: Number(form.insuranceRatePct), dutyRatePct: Number(form.dutyRatePct), exciseRatePct: Number(form.exciseRatePct), vatRatePct: Number(form.vatRatePct),
  };
  const r = landedCost(input); // pure integer maths, cheap enough to run on every keystroke
  const started = form.goodsUsd.trim() !== "";

  return (
    <Page className="max-w-4xl">
      <Title sub="Work out what your import really costs in Kwacha once it's cleared at the border and delivered.">Landed cost calculator</Title>
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card className="space-y-4">
          <h2 className="text-sm font-extrabold text-peza-brown">1. Supplier price (USD)</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantity (units)"><Input type="number" inputMode="numeric" min={1} value={form.quantity} onChange={set("quantity")} /></Field>
            <Field label="Goods value $" hint="All units, from the quote"><Input inputMode="decimal" value={form.goodsUsd} onChange={set("goodsUsd")} placeholder="e.g. 6150" /></Field>
            <Field label="Freight $" hint="To the Zambian border"><Input inputMode="decimal" value={form.freightUsd} onChange={set("freightUsd")} placeholder="0" /></Field>
            <Field label="Insurance $" hint={`Blank = ${form.insuranceRatePct || 0}% of goods + freight`}><Input inputMode="decimal" value={form.insuranceUsd} onChange={set("insuranceUsd")} placeholder="estimate" /></Field>
          </div>
          <h2 className="pt-1 text-sm font-extrabold text-peza-brown">2. Exchange rate and taxes</h2>
          <Field label="Kwacha per US dollar" hint="Type today's rate from your bank or the Bank of Zambia. This device remembers it.">
            <Input inputMode="decimal" value={form.fxRate} onChange={set("fxRate")} />
          </Field>
          <Field label="Customs duty %" hint="Set by the product's HS code. Check it in the tariff before you buy.">
            <div className="flex flex-wrap gap-1.5">
              {DUTY_BANDS.map((b) => <button key={b} type="button" onClick={() => setForm((f) => ({ ...f, dutyRatePct: String(b) }))} className={cx("rounded-lg px-3 py-2 text-xs font-bold ring-1", Number(form.dutyRatePct) === b ? "bg-peza-brown text-white ring-peza-brown" : "bg-white text-peza-brown ring-peza-cream-dark")}>{b}%</button>)}
              <Input inputMode="decimal" value={form.dutyRatePct} onChange={set("dutyRatePct")} className="!w-20 !py-2" aria-label="Custom duty rate" />
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Excise %" hint="Only some goods, e.g. drinks"><Input inputMode="decimal" value={form.exciseRatePct} onChange={set("exciseRatePct")} /></Field>
            <Field label="Import VAT %" hint="16% standard rate"><Input inputMode="decimal" value={form.vatRatePct} onChange={set("vatRatePct")} /></Field>
          </div>
          <h2 className="pt-1 text-sm font-extrabold text-peza-brown">3. Local costs (Kwacha)</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Clearing & agent K" hint="Agent, border, ZRA fees"><Input inputMode="decimal" value={form.clearingZmw} onChange={set("clearingZmw")} placeholder="0" /></Field>
            <Field label="Delivery to shop K"><Input inputMode="decimal" value={form.localDeliveryZmw} onChange={set("localDeliveryZmw")} placeholder="0" /></Field>
          </div>
        </Card>

        <div className="space-y-4 lg:sticky lg:top-32 lg:self-start">
          <div className="relative rounded-2xl bg-peza-brown p-5 text-white">
            <Calculator className="absolute right-5 top-5 h-8 w-8 text-peza-gold/70" aria-hidden />
            <p className="text-xs uppercase tracking-widest text-white/60">Landed cost per unit</p>
            <p className="mt-1 text-4xl font-extrabold text-peza-gold">{r.ok ? formatNgwee(r.perUnitNgwee) : "—"}</p>
            <p className="mt-1 text-sm text-white/70">{r.ok ? <>Total {formatNgwee(r.totalNgwee)} for {input.quantity.toLocaleString()} units · taxes {formatNgwee(r.taxesNgwee)}</> : "Fill in the goods value to see your cost."}</p>
          </div>
          {started && !r.ok && <Card><ul className="list-disc space-y-1 pl-5 text-sm font-semibold text-rose-600">{r.errors.map((e) => <li key={e}>{e}</li>)}</ul></Card>}
          {r.ok && (
            <Card className="!p-0 overflow-hidden">
              <div className="flex items-center justify-between border-b border-peza-cream-dark/60 bg-peza-cream/50 px-4 py-2.5 text-sm"><span className="font-bold text-peza-brown">CIF value</span><span className="font-extrabold text-peza-brown">{formatUsd(decimal(r.cifUsdCents))}</span></div>
              <table className="w-full text-sm"><tbody>
                {r.lines.map((l) => (
                  <tr key={l.key} className="border-b border-peza-cream-dark/40 last:border-0">
                    <td className="px-4 py-2.5"><span className="font-semibold text-gray-700">{l.label}</span>{l.note && <span className="block text-[11px] text-gray-400">{l.note}</span>}</td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums text-peza-brown">{formatNgwee(l.ngwee)}</td>
                  </tr>
                ))}
                <tr className="bg-orange-50"><td className="px-4 py-3 font-extrabold text-peza-brown">Total landed cost</td><td className="px-4 py-3 text-right text-base font-extrabold tabular-nums text-peza-orange">{formatNgwee(r.totalNgwee)}</td></tr>
              </tbody></table>
            </Card>
          )}
          <p className="flex gap-2 rounded-xl bg-white p-3 text-[11px] leading-relaxed text-gray-500 ring-1 ring-peza-cream-dark/70"><Info className="h-4 w-4 shrink-0 text-peza-orange" />A planning estimate, not a customs assessment. CIF = goods + freight + insurance. Duty is charged on the CIF value in Kwacha, excise on value + duty, and import VAT on value + duty + excise. ZRA's assessment in ASYCUDA World on your CE1 entry decides what you actually pay.</p>
        </div>
      </div>
    </Page>
  );
}
