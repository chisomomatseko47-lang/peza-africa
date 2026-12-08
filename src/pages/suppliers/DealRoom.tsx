import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { ArrowLeft, Send, Mic, Square, Image as ImageIcon, Video, Languages, MessageCircle, Briefcase, Loader2, Package } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { DEAL_LANGUAGES, DEAL_LANGUAGE_KEYS, ORDER_STATUS_LABEL, formatUsd, decimal, quoteTotals, type DealLanguage, type TradeOrderStatus } from "../../../shared/trade";
import { Page, Title, Loading, ErrorState, Empty, TierBadge } from "./ui";
import { when, shrinkImage, readAsDataUrl, cx } from "./format";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_VOICE_SECONDS = 120;
const LANG_KEY = "peza.trade.lang";

export default function Deals() {
  const q = trpc.trade.threads.useQuery(undefined, { refetchInterval: 20_000 });
  return (
    <Page className="max-w-3xl">
      <Title sub="Chat with suppliers, send voice notes and inspection photos, and receive quotes.">Deal room</Title>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState message="Couldn't load your conversations." onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <Empty icon={MessageCircle} title="No conversations yet" text="Message a supplier from a product page, or post a request for quote. Quotes arrive here as cards." />
      ) : (
        <ul className="divide-y divide-peza-cream-dark/60 overflow-hidden rounded-2xl bg-white ring-1 ring-peza-cream-dark/80">
          {(q.data as { id: number; subject: string; counterpart: string; counterpartTier: string | null; side: string; lastMessageAt: Date; lastMessagePreview: string; unread: boolean; tradeOrderId: number | null }[]).map((t) => (
            <li key={t.id}>
              <Link to={`/suppliers/deals/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-peza-cream/40">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-peza-orange text-sm font-extrabold text-white">{t.counterpart.slice(0, 1).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><p className={cx("truncate text-sm text-peza-brown", t.unread ? "font-extrabold" : "font-semibold")}>{t.counterpart}</p>{t.side === "supplier" && <span className="rounded bg-peza-cream px-1.5 text-[10px] font-bold text-peza-brown">Buyer</span>}{t.tradeOrderId && <Briefcase className="h-3.5 w-3.5 text-sky-600" aria-label="Has an order" />}</div>
                  <p className="truncate text-xs text-gray-500">{t.subject}</p>
                  <p className={cx("truncate text-xs", t.unread ? "font-semibold text-peza-brown" : "text-gray-400")}>{t.lastMessagePreview || "No messages yet"}</p>
                </div>
                <div className="flex flex-col items-end gap-1"><span className="text-[10px] text-gray-400">{when(t.lastMessageAt)}</span>{t.unread && <span className="h-2.5 w-2.5 rounded-full bg-peza-orange" aria-label="Unread" />}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

type Msg = { id: number; senderSide: string; kind: string; body: string; mediaUrl: string | null; mediaMime: string | null; mediaSeconds: number | null; language: string | null; translations: Record<string, string>; createdAt: Date; mine: boolean;
  quote: { id: number; rfqId: number; unitPriceUsd: string; quantity: number; incoterm: string; freightUsd: string; insuranceUsd: string; leadTimeDays: number; validUntil: string; depositPercent: number; notes: string; status: string } | null };

export function DealRoom() {
  const { id } = useParams();
  const threadId = Number(id);
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const q = trpc.trade.thread.useQuery({ id: threadId, limit: 40 }, { refetchInterval: () => (document.visibilityState === "visible" ? 8_000 : false) });
  const [older, setOlder] = useState<Msg[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderExhausted, setOlderExhausted] = useState(false);
  const [text, setText] = useState("");
  const [lang, setLang] = useState<DealLanguage>(() => {
    try { const s = localStorage.getItem(LANG_KEY); if (s && (DEAL_LANGUAGE_KEYS as readonly string[]).includes(s)) return s as DealLanguage; } catch { /* storage blocked */ }
    const pref = user?.preferredLanguage;
    return pref && (DEAL_LANGUAGE_KEYS as readonly string[]).includes(pref) ? (pref as DealLanguage) : "en";
  });
  const [shown, setShown] = useState<Record<number, string>>({});
  const bottom = useRef<HTMLDivElement>(null);

  const send = trpc.trade.send.useMutation({ onSuccess: () => { setText(""); utils.trade.thread.invalidate({ id: threadId }); utils.trade.threads.invalidate(); }, onError: (e) => toast.error(e.message) });
  const translate = trpc.trade.translate.useMutation({ onError: (e) => toast.error(e.message) });

  const messages = [...older, ...((q.data?.messages ?? []) as Msg[])];
  const newestId = messages.at(-1)?.id ?? null;
  // Scroll down only when a newer message arrives, not when older ones load above.
  useEffect(() => { if (newestId !== null) bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [newestId]);
  useEffect(() => { try { localStorage.setItem(LANG_KEY, lang); } catch { /* storage blocked */ } }, [lang]);

  if (q.isLoading) return <Page className="max-w-3xl"><Loading /></Page>;
  if (q.error) return <Page className="max-w-3xl"><ErrorState message={q.error.message} /></Page>;
  const t = q.data!.thread as { side: "buyer" | "supplier"; subject: string; supplierName: string; supplierSlug: string; supplierTier: string; buyerName: string; productId: number | null; rfqId: number | null; tradeOrderId: number | null; orderNumber: string | null; orderStatus: string | null };
  const counterpart = t.side === "buyer" ? t.supplierName : t.buyerName;

  const loadOlder = async () => {
    const first = messages[0];
    if (!first) return;
    setLoadingOlder(true);
    try {
      const page = await utils.trade.thread.fetch({ id: threadId, before: new Date(first.createdAt), limit: 40 });
      setOlder((o) => [...(page.messages as Msg[]), ...o]);
      setOlderExhausted(!page.hasMore);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't load earlier messages"); }
    finally { setLoadingOlder(false); }
  };

  const doTranslate = async (m: Msg) => {
    if (shown[m.id]) { setShown(({ [m.id]: _drop, ...rest }) => rest); return; }
    const cached = m.translations?.[lang];
    if (cached) { setShown((s) => ({ ...s, [m.id]: cached })); return; }
    const r = await translate.mutateAsync({ messageId: m.id, to: lang }).catch(() => null);
    if (r) setShown((s) => ({ ...s, [m.id]: r.text }));
  };

  const sendMedia = async (kind: "image" | "video" | "voice", file: Blob, seconds?: number) => {
    try {
      const dataUrl = kind === "image" && file instanceof File ? await shrinkImage(file) : await readAsDataUrl(file);
      if (dataUrl.length * 0.75 > MAX_BYTES) { toast.error("That file is over 3 MB. Send a shorter clip or smaller photo."); return; }
      send.mutate({ threadId, kind, mediaDataUrl: dataUrl, mediaSeconds: seconds, body: kind === "voice" ? "" : text.trim(), language: lang });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't read that file"); }
  };

  return (
    <div className="mx-auto flex h-[calc(100dvh-140px)] max-w-3xl flex-col px-0 sm:px-4">
      <header className="flex items-center gap-3 bg-peza-brown px-3 py-2.5 text-white sm:rounded-t-2xl">
        <Link to="/suppliers/deals" aria-label="Back to conversations" className="rounded-full p-1 hover:bg-white/10"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{t.side === "buyer" ? <Link to={`/suppliers/s/${t.supplierSlug}`} className="hover:underline">{counterpart}</Link> : counterpart}</p>
          <p className="truncate text-[11px] text-white/70">{t.subject}</p>
        </div>
        <label className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px]" title="Translate messages into">
          <Languages className="h-3.5 w-3.5" />
          <select value={lang} onChange={(e) => { setLang(e.target.value as DealLanguage); setShown({}); }} className="bg-transparent font-semibold outline-none" aria-label="Translate into">
            {DEAL_LANGUAGE_KEYS.map((l) => <option key={l} value={l} className="text-peza-brown">{DEAL_LANGUAGES[l]}</option>)}
          </select>
        </label>
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b border-peza-cream-dark/60 bg-white px-3 py-2 text-xs">
        {t.side === "buyer" && <TierBadge tier={t.supplierTier} />}
        {t.productId && <Link to={`/suppliers/p/${t.productId}`} className="inline-flex items-center gap-1 font-semibold text-peza-brown underline"><Package className="h-3.5 w-3.5" />Product</Link>}
        {t.rfqId && <Link to={`/suppliers/rfq/${t.rfqId}`} className="font-semibold text-peza-brown underline">Request & quotes</Link>}
        {t.tradeOrderId && <Link to={`/suppliers/orders/${t.tradeOrderId}`} className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 font-bold text-sky-800"><Briefcase className="h-3.5 w-3.5" />{t.orderNumber} · {ORDER_STATUS_LABEL[t.orderStatus as TradeOrderStatus]}</Link>}
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto bg-peza-cream/50 px-3 py-4" aria-live="polite">
        {(older.length ? !olderExhausted : q.data!.hasMore) ? <div className="text-center"><button onClick={loadOlder} disabled={loadingOlder} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-peza-brown ring-1 ring-peza-cream-dark">{loadingOlder ? "Loading…" : "Load earlier messages"}</button></div> : null}
        {!messages.length && <p className="py-10 text-center text-sm text-gray-500">Say hello to {counterpart}. Ask about prices, samples, packaging or delivery.</p>}
        {messages.map((m) => m.kind === "system" ? (
          <p key={m.id} className="mx-auto max-w-[90%] rounded-xl bg-white/80 px-3 py-2 text-center text-[12px] font-semibold text-peza-brown ring-1 ring-peza-cream-dark/60">{m.body}<span className="block text-[10px] font-normal text-gray-400">{when(m.createdAt)}</span></p>
        ) : (
          <div key={m.id} className={cx("flex", m.mine ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[82%] rounded-2xl px-3 py-2 text-sm shadow-sm", m.mine ? "rounded-br-md bg-peza-orange text-white" : "rounded-bl-md bg-white text-peza-brown ring-1 ring-peza-cream-dark/70", m.kind === "quote" && "!bg-white !text-peza-brown ring-2 !ring-peza-orange")}>
              {m.kind === "quote" && m.quote && <QuoteCard q={m.quote} side={t.side} today={q.data!.today} />}
              {m.kind === "image" && (m.mediaUrl ? <a href={m.mediaUrl} target="_blank" rel="noreferrer"><img src={m.mediaUrl} alt="Photo" loading="lazy" className="max-h-72 rounded-xl" /></a> : <p className="italic opacity-70">Photo unavailable</p>)}
              {m.kind === "video" && (m.mediaUrl ? <video src={m.mediaUrl} controls preload="metadata" className="max-h-72 rounded-xl" /> : <p className="italic opacity-70">Video unavailable</p>)}
              {m.kind === "voice" && (m.mediaUrl ? <div className="flex items-center gap-2"><Mic className="h-4 w-4 shrink-0" /><audio src={m.mediaUrl} controls preload="none" className="h-9 max-w-[220px]" />{m.mediaSeconds && <span className="text-[11px] opacity-80">{m.mediaSeconds}s</span>}</div> : <p className="italic opacity-70">Voice note unavailable</p>)}
              {m.body && m.kind !== "quote" && <p className={cx("whitespace-pre-wrap break-words", m.kind !== "text" && "mt-1.5")}>{m.body}</p>}
              {shown[m.id] && <p className={cx("mt-1.5 border-t pt-1.5 text-[13px] italic", m.mine ? "border-white/30" : "border-peza-cream-dark")}>{shown[m.id]}</p>}
              <div className={cx("mt-1 flex items-center justify-end gap-2 text-[10px]", m.mine && m.kind !== "quote" ? "text-white/70" : "text-gray-400")}>
                {m.body && m.kind !== "quote" && (q.data!.translationEnabled || m.translations?.[lang]) && m.language !== lang && (
                  <button onClick={() => doTranslate(m)} className="inline-flex items-center gap-0.5 font-semibold underline" disabled={translate.isPending && translate.variables?.messageId === m.id}>
                    {translate.isPending && translate.variables?.messageId === m.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Languages className="h-3 w-3" />}{shown[m.id] ? "Original" : "Translate"}
                  </button>
                )}
                <span>{when(m.createdAt)}</span>
              </div>
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <Composer text={text} setText={setText} sending={send.isPending} onSend={() => text.trim() && send.mutate({ threadId, kind: "text", body: text.trim(), language: lang })} onMedia={sendMedia} />
    </div>
  );
}

function QuoteCard({ q, side, today }: { q: NonNullable<Msg["quote"]>; side: "buyer" | "supplier"; today: string }) {
  const totals = quoteTotals(q);
  const expired = q.validUntil < today;
  return (
    <div className="min-w-[230px]">
      <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-peza-orange"><Briefcase className="h-3.5 w-3.5" />Binding quote</p>
      <p className="mt-1 text-xl font-extrabold">{formatUsd(decimal(totals.totalCents))} <span className="text-xs font-semibold text-gray-500">{q.incoterm}</span></p>
      <p className="text-xs text-gray-600">{formatUsd(q.unitPriceUsd)} × {q.quantity.toLocaleString()} · freight {formatUsd(q.freightUsd)} · insurance {formatUsd(q.insuranceUsd)}</p>
      <p className="text-xs text-gray-600">{q.leadTimeDays} days lead time · {q.depositPercent}% deposit · valid to {q.validUntil}</p>
      {q.notes && <p className="mt-1 text-xs italic text-gray-600">{q.notes}</p>}
      <div className="mt-2 flex items-center gap-2">
        <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-bold capitalize", q.status === "accepted" ? "bg-emerald-50 text-emerald-800" : q.status === "submitted" && !expired ? "bg-orange-50 text-peza-orange" : "bg-stone-100 text-stone-600")}>{q.status === "submitted" && expired ? "expired" : q.status === "submitted" ? "open" : q.status}</span>
        {side === "buyer" && q.status === "submitted" && !expired && <Link to={`/suppliers/rfq/${q.rfqId}`} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">Compare & accept</Link>}
      </div>
    </div>
  );
}

function Composer({ text, setText, sending, onSend, onMedia }: { text: string; setText: (s: string) => void; sending: boolean; onSend: () => void; onMedia: (kind: "image" | "video" | "voice", file: Blob, seconds?: number) => void }) {
  const photo = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLInputElement>(null);
  const rec = useRef<{ r: MediaRecorder; chunks: Blob[]; started: number; timer: number } | null>(null);
  const [recording, setRecording] = useState(0);

  const startVoice = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast.error("Voice notes aren't supported in this browser"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => MediaRecorder.isTypeSupported(m));
      const r = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const cur = rec.current; rec.current = null; setRecording(0);
        if (!cur) return;
        window.clearInterval(cur.timer);
        const seconds = Math.max(1, Math.round((Date.now() - cur.started) / 1000));
        const type = (r.mimeType || "audio/webm").split(";")[0];
        onMedia("voice", new Blob(chunks, { type }), seconds);
      };
      const started = Date.now();
      const timer = window.setInterval(() => {
        const s = Math.round((Date.now() - started) / 1000);
        setRecording(Math.max(1, s));
        if (s >= MAX_VOICE_SECONDS) r.stop();
      }, 500);
      rec.current = { r, chunks, started, timer };
      r.start();
      setRecording(1);
    } catch { toast.error("Allow microphone access to record a voice note"); }
  };

  return (
    <div className="flex items-end gap-1.5 border-t border-peza-cream-dark/60 bg-white px-2 py-2 sm:rounded-b-2xl">
      <input ref={photo} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onMedia("image", f); }} />
      <input ref={video} type="file" accept="video/mp4,video/webm" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { if (f.size > MAX_BYTES) toast.error("Videos must be under 3 MB. Record a shorter clip."); else onMedia("video", f); } }} />
      {recording ? (
        <div className="flex flex-1 items-center gap-3 rounded-2xl bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />Recording… {recording}s / {MAX_VOICE_SECONDS}s</div>
      ) : (
        <>
          <button onClick={() => photo.current?.click()} disabled={sending} aria-label="Send a photo" className="rounded-full p-2.5 text-peza-brown hover:bg-peza-cream"><ImageIcon className="h-5 w-5" /></button>
          <button onClick={() => video.current?.click()} disabled={sending} aria-label="Send a video" className="rounded-full p-2.5 text-peza-brown hover:bg-peza-cream"><Video className="h-5 w-5" /></button>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={4000} placeholder="Type a message" aria-label="Message"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSend(); } }}
            className="max-h-32 min-h-[42px] flex-1 resize-none rounded-2xl border border-peza-cream-dark px-3.5 py-2.5 text-sm focus:border-peza-orange focus:outline-none" />
        </>
      )}
      {text.trim() && !recording ? (
        <button onClick={onSend} disabled={sending} aria-label="Send" className="grid h-11 w-11 place-items-center rounded-full bg-peza-orange text-white disabled:opacity-50">{sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}</button>
      ) : (
        <button onClick={() => (recording ? rec.current?.r.stop() : startVoice())} disabled={sending} aria-label={recording ? "Stop and send voice note" : "Record a voice note"} className={cx("grid h-11 w-11 place-items-center rounded-full text-white disabled:opacity-50", recording ? "bg-rose-600" : "bg-peza-brown")}>
          {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
        </button>
      )}
    </div>
  );
}
