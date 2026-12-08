import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Send, Sparkles, Loader2, Info } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Page, OppCard, cx } from "@/components/opportunities/ui";

type Msg = { role: "user" | "assistant"; text: string; cards?: Parameters<typeof OppCard>[0]["o"][]; extra?: { reasons: string[]; gaps: string[] }[]; training?: Parameters<typeof OppCard>[0]["o"][] };
const EXAMPLES = [
  "I completed Grade 12 and I live in Ndola. I have no work experience. Help me find a job.",
  "I am a university graduate looking for an internship in Lusaka.",
  "I am a qualified electrician looking for work on the Copperbelt.",
  "I want to learn a skill that can help me earn money.",
];

export default function Assistant() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const { data: status } = trpc.assistant.status.useQuery();
  const ask = trpc.assistant.ask.useMutation({
    onSuccess: (r) => setMsgs((m) => [...m, { role: "assistant", text: r.reply, cards: r.opportunities, extra: r.opportunities.map((o) => ({ reasons: o.reasons, gaps: o.gaps })), training: r.training }]),
    onError: (e) => setMsgs((m) => [...m, { role: "assistant", text: e.message || "Sorry, something went wrong. Please try again." }]),
  });
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, ask.isPending]);
  const send = (t: string) => { const q = t.trim(); if (!q || ask.isPending) return; setMsgs((m) => [...m, { role: "user", text: q }]); setText(""); ask.mutate({ message: q }); };

  return (
    <Page>
      <header className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-peza-orange to-amber-500 text-white"><Sparkles className="h-6 w-6" aria-hidden /></span>
        <div><h1 className="text-[24px] font-extrabold tracking-tight text-peza-brown">Careers assistant</h1><p className="text-sm text-stone-500">Tell me about yourself in your own words. I search real PEZA listings for you.</p></div>
      </header>

      <div className="mt-4 min-h-[45vh] space-y-4" aria-live="polite">
        {msgs.length === 0 && (
          <div className="rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80">
            <p className="font-bold text-peza-brown">Try asking:</p>
            <div className="mt-3 grid gap-2">{EXAMPLES.map((e) => <button key={e} onClick={() => send(e)} className="min-h-12 rounded-xl bg-peza-cream/70 px-4 py-3 text-left text-[14px] text-peza-brown hover:bg-peza-cream">"{e}"</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[92%] sm:max-w-[80%]", m.role === "user" ? "rounded-3xl rounded-br-md bg-peza-brown px-4 py-3 text-[15px] text-white" : "w-full")}>
              {m.role === "user" ? m.text : (<>
                <div className="whitespace-pre-line rounded-3xl rounded-bl-md bg-white px-4 py-3 text-[15px] leading-relaxed text-stone-800 ring-1 ring-peza-cream-dark/80">{m.text}</div>
                {m.cards && m.cards.length > 0 && <div className="mt-3 grid gap-3 sm:grid-cols-2">{m.cards.map((o, j) => <OppCard key={o.id} o={o} reasons={m.extra?.[j]?.reasons.slice(0, 2)} gaps={m.extra?.[j]?.gaps} />)}</div>}
                {m.training && m.training.length > 0 && <><p className="mt-3 text-[13px] font-bold text-peza-brown">Training that could help</p><div className="mt-2 grid gap-3 sm:grid-cols-2">{m.training.map((o) => <OppCard key={o.id} o={o} />)}</div></>}
              </>)}
            </div>
          </div>
        ))}
        {ask.isPending && <div className="flex items-center gap-2 text-sm text-stone-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Searching PEZA listings…</div>}
        <div ref={end} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="sticky bottom-20 z-20 mt-4 flex gap-2 rounded-2xl bg-white p-2 shadow-peza-lg ring-1 ring-peza-cream-dark">
        <label htmlFor="ask" className="sr-only">Your question</label>
        <input id="ask" value={text} onChange={(e) => setText(e.target.value)} maxLength={600} placeholder="e.g. I'm a nurse in Kasama looking for work" className="h-12 min-w-0 flex-1 rounded-xl px-3 text-[16px] outline-none" />
        <button type="submit" disabled={!text.trim() || ask.isPending} className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-peza-orange text-white disabled:opacity-40" aria-label="Send"><Send className="h-5 w-5" /></button>
      </form>
      <p className="mt-3 flex items-start gap-1.5 text-[12px] text-stone-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>Suggestions only: no one can promise you a job. {status?.aiEnabled ? "Your question may be processed by Google Gemini to word the answer; it only sees the listings PEZA found. Don't type your NRC or passwords." : "Answers come straight from PEZA's listings."} <Link to="/opportunities/safety" className="underline">Stay safe</Link>.</span></p>
    </Page>
  );
}
