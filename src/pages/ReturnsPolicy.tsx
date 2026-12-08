import { Link, useNavigate } from "react-router";
import { ArrowLeft, MessageCircle, RotateCcw } from "lucide-react";
import { RETURN_POLICY, RETURN_POLICY_SUMMARY, RETURN_POLICY_UPDATED, SUPPORT_WHATSAPP } from "../../shared/returnPolicy";

const updated = new Date(`${RETURN_POLICY_UPDATED}T12:00:00+02:00`).toLocaleDateString("en-ZM", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lusaka" });

export default function ReturnsPolicy() {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-peza-cream pb-24">
      <section className="bg-gradient-to-br from-peza-brown via-[#5d4037] to-peza-orange text-white">
        <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
          <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 text-sm text-white/75 hover:text-white mb-6">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1.5 text-xs font-bold uppercase tracking-wider">
            <RotateCcw className="w-3.5 h-3.5" /> Returns & refunds
          </span>
          <h1 className="mt-4 text-3xl sm:text-4xl font-black leading-tight">Returns and refunds policy</h1>
          <p className="mt-2 text-sm text-white/75">Last updated {updated}</p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 -mt-5">
        <section aria-labelledby="summary" className="rounded-2xl bg-white shadow-sm border border-orange-100 p-5">
          <h2 id="summary" className="text-lg font-extrabold text-peza-brown">The short version</h2>
          <ul className="mt-3 space-y-2 text-sm text-gray-700 list-disc pl-5">
            {RETURN_POLICY_SUMMARY.map((s) => <li key={s}>{s}</li>)}
          </ul>
          <a href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent("Hi Peza, I'd like to return an item. My order number is ")}`} target="_blank" rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-bold text-white">
            <MessageCircle className="w-4 h-4" /> Start a return on WhatsApp
          </a>
        </section>

        <nav aria-label="On this page" className="mt-5 text-sm">
          <ul className="flex flex-wrap gap-2">
            {RETURN_POLICY.filter((s) => /^\d/.test(s.heading)).map((s) => (
              <li key={s.id}><a href={`#${s.id}`} className="inline-block rounded-full bg-white border border-gray-200 px-3 py-1 text-gray-700">{s.heading.replace(/^\d+\.\s*/, "")}</a></li>
            ))}
          </ul>
        </nav>

        <article className="mt-5 rounded-2xl bg-white p-5 sm:p-7 text-[15px] leading-7 text-gray-700">
          {RETURN_POLICY.map((s) => {
            const main = /^\d/.test(s.heading);
            return (
              <section key={s.id} id={s.id} className={main ? "mt-7 first:mt-0 scroll-mt-20" : "mt-4"}>
                {main ? <h2 className="text-xl font-extrabold text-peza-brown">{s.heading}</h2> : <h3 className="font-bold text-peza-brown">{s.heading}</h3>}
                {s.paragraphs?.map((p) => <p key={p} className="mt-2">{p}</p>)}
                {s.bullets && <ul className="mt-2 list-disc pl-5 space-y-1">{s.bullets.map((b) => <li key={b}>{b}</li>)}</ul>}
              </section>
            );
          })}
        </article>

        <p className="mt-5 text-sm text-gray-600">See also <Link to="/shipping" className="text-peza-orange font-bold">delivery costs</Link> and <Link to="/about" className="text-peza-orange font-bold">about Peza</Link>.</p>
      </div>
    </div>
  );
}
