import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { ArrowLeft, ImagePlus, Bold, Italic, Heading2, List, ListOrdered, Quote, Link2, Eye, PenLine, Search, X, Send, Save, Loader2, Info } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { formatK } from "@/lib/money";
import StoryBody from "@/components/stories/StoryBody";
import { STORY_CATEGORIES, STORY_CATEGORY_KEYS, STORY_LIMITS, plainText, readingMinutes, type StoryCategory } from "../../../shared/stories";

type Product = { id: number; name: string; image: string; price: string };

/** Shrink a photo on the phone before upload: 1600px wide JPEG, usually 200–500 KB. */
function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / img.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("That file isn't a photo we can read"));
    img.src = URL.createObjectURL(file);
  });
}

export default function StoryEditor() {
  const { id: idParam } = useParams();
  const editId = idParam ? Number(idParam) : undefined;
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [cover, setCover] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<StoryCategory>("business-tips");
  const [products, setProducts] = useState<Product[]>([]);
  const [productQuery, setProductQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(!editId);

  const { data: access, isLoading: accessLoading } = trpc.stories.access.useQuery();
  const { data: existing } = trpc.stories.forEdit.useQuery({ id: editId ?? 0 }, { enabled: !!editId && !!access?.allowed });
  const { data: found } = trpc.stories.searchProducts.useQuery({ q: productQuery }, { enabled: !!access?.allowed });
  const upload = trpc.stories.uploadImage.useMutation();
  const save = trpc.stories.save.useMutation();
  const submit = trpc.stories.submit.useMutation();

  useEffect(() => {
    if (!existing || loaded) return;
    // Fill the form once from the saved story.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTitle(existing.title); setExcerpt(existing.excerpt ?? ""); setCover(existing.coverImage ?? ""); setBody(existing.body);
    setCategory(existing.category as StoryCategory); setProducts(existing.products); setLoaded(true);
  }, [existing, loaded]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const touch = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setDirty(true); };

  if (accessLoading || (editId && !loaded && access?.allowed)) return <div className="grid place-items-center py-32"><Loader2 className="h-6 w-6 animate-spin text-peza-orange" /></div>;
  if (!access?.allowed) return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <span className="text-4xl">✍️</span>
      <h1 className="mt-3 text-xl font-extrabold text-peza-brown">Writing is for PEZA sellers and staff</h1>
      <p className="mt-1 text-sm text-slate-500">{access?.reason}</p>
      <button onClick={() => navigate("/vendor")} className="mt-5 rounded-xl bg-peza-orange px-5 py-2.5 text-sm font-bold text-white">Sell on PEZA</button>
    </div>
  );

  const status = existing?.status;
  const textLength = plainText(body).length;

  // Wrap the selection (or insert) using the simple story marks.
  const mark = (before: string, after = "", line = false) => {
    const el = bodyRef.current; if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const selected = body.slice(s, e) || (line ? "" : "text");
    const prefix = line && s > 0 && body[s - 1] !== "\n" ? "\n" : "";
    const next = body.slice(0, s) + prefix + before + selected + after + body.slice(e);
    setBody(next); setDirty(true);
    requestAnimationFrame(() => { el.focus(); const pos = s + prefix.length + before.length; el.setSelectionRange(pos, pos + selected.length); });
  };
  const addLink = () => { const url = window.prompt("Paste the link (starting with https://)"); if (url && /^https?:\/\//.test(url)) mark("[", `](${url})`); else if (url) toast.error("Links must start with https://"); };

  const onPhoto = async (file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await shrinkImage(file);
      const { url } = await upload.mutateAsync({ dataUrl });
      setCover(url); setDirty(true); toast.success("Cover photo added");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); }
  };

  const persist = async () => {
    const r = await save.mutateAsync({ id: editId, title, excerpt: excerpt || undefined, coverImage: cover || undefined, body, category, productIds: products.map((p) => p.id) });
    setDirty(false);
    utils.stories.mine.invalidate();
    if (!editId) navigate(`/stories/write/${r.id}`, { replace: true });
    return r;
  };
  const onSave = async () => {
    try { const r = await persist(); toast.success(r.status === "pending" ? "Saved and sent back to PEZA for review" : r.status === "published" ? "Changes are live" : "Draft saved"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); }
  };
  const onSubmit = async () => {
    try {
      const r = await persist();
      if (r.status === "pending" || r.status === "published") { toast.success(r.status === "published" ? "Changes are live" : "Sent to PEZA for review"); navigate("/stories/mine"); return; }
      const s = await submit.mutateAsync({ id: r.id });
      utils.stories.invalidate();
      toast.success(s.status === "published" ? "Published! Share it on WhatsApp." : "Sent to PEZA for review. We'll notify you when it's live.");
      navigate(s.status === "published" ? `/stories/${r.slug}` : "/stories/mine");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't submit"); }
  };
  const busy = save.isPending || submit.isPending;
  const submitLabel = status === "published" ? "Save changes" : status === "pending" ? "Update submission" : access.isStaff ? "Publish" : "Submit for review";
  const TOOLS = [
    { key: "h", icon: Heading2, label: "Heading" }, { key: "b", icon: Bold, label: "Bold" }, { key: "i", icon: Italic, label: "Italic" },
    { key: "ul", icon: List, label: "Bullet list" }, { key: "ol", icon: ListOrdered, label: "Numbered list" }, { key: "q", icon: Quote, label: "Quote" }, { key: "a", icon: Link2, label: "Link" },
  ] as const;
  const applyTool = (key: (typeof TOOLS)[number]["key"]) => {
    if (key === "h") mark("## ", "", true); else if (key === "b") mark("**", "**"); else if (key === "i") mark("*", "*");
    else if (key === "ul") mark("- ", "", true); else if (key === "ol") mark("1. ", "", true); else if (key === "q") mark("> ", "", true); else addLink();
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-8">
      <div className="flex items-center justify-between py-4">
        <button onClick={() => navigate("/stories/mine")} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-peza-brown"><ArrowLeft className="h-4 w-4" /> My stories</button>
        <div className="flex rounded-full bg-white p-1 ring-1 ring-slate-200">
          {(["write", "preview"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${tab === t ? "bg-peza-brown text-white" : "text-slate-500"}`}>{t === "write" ? <PenLine className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{t === "write" ? "Write" : "Preview"}</button>)}
        </div>
      </div>

      {existing?.status === "rejected" && existing.reviewNote && <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><b>PEZA asked for changes:</b> {existing.reviewNote}</div>}
      {status === "published" && !access.isStaff && <div className="mb-4 flex gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><Info className="mt-0.5 h-4 w-4 shrink-0" /> This story is live. Saving changes sends it back to PEZA for a quick review, and it's hidden until approved.</div>}

      {tab === "preview" ? (
        <div className="rounded-3xl bg-white p-5 ring-1 ring-slate-200 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-peza-orange">{STORY_CATEGORIES[category].emoji} {STORY_CATEGORIES[category].label}</p>
          <h1 className="mt-2 text-3xl font-extrabold leading-tight text-peza-brown">{title || "Your title"}</h1>
          {excerpt && <p className="mt-2 text-lg text-slate-500">{excerpt}</p>}
          {cover && <img src={cover} alt="" className="mt-6 aspect-[16/9] w-full rounded-2xl object-cover" />}
          <div className="mt-6">{body.trim() ? <StoryBody body={body} /> : <p className="text-slate-400">Start writing to see your story here.</p>}</div>
        </div>
      ) : (
        <div className="space-y-5">
          <div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
            {cover ? (
              <div className="group relative overflow-hidden rounded-3xl">
                <img src={cover} alt="" className="aspect-[16/9] w-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 flex justify-end gap-2 bg-gradient-to-t from-black/60 p-3">
                  <button onClick={() => fileRef.current?.click()} className="rounded-lg bg-white/95 px-3 py-1.5 text-xs font-bold text-peza-brown">Change photo</button>
                  <button onClick={() => { setCover(""); setDirty(true); }} className="rounded-lg bg-white/95 px-3 py-1.5 text-xs font-bold text-rose-600">Remove</button>
                </div>
              </div>
            ) : (
              <button onClick={() => fileRef.current?.click()} disabled={upload.isPending} className="flex aspect-[16/7] w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-peza-cream-dark bg-white text-slate-500 transition hover:border-peza-orange hover:text-peza-orange">
                {upload.isPending ? <Loader2 className="h-7 w-7 animate-spin" /> : <ImagePlus className="h-7 w-7" />}
                <span className="text-sm font-bold">{upload.isPending ? "Uploading…" : "Add a cover photo"}</span>
                <span className="text-xs">A clear, bright photo works best. Landscape, from your phone.</span>
              </button>
            )}
          </div>

          <textarea value={title} onChange={(e) => touch(setTitle)(e.target.value.replace(/\n/g, ""))} maxLength={STORY_LIMITS.title} rows={2} placeholder="Your title, e.g. How I grew my salon in Kitwe from one chair to five"
            className="w-full resize-none bg-transparent text-[28px] font-extrabold leading-tight text-peza-brown placeholder:text-slate-300 outline-none sm:text-4xl" />

          <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
            <select value={category} onChange={(e) => touch(setCategory)(e.target.value as StoryCategory)} className="h-11 rounded-xl border border-peza-cream-dark bg-white px-3 text-sm font-semibold text-peza-brown outline-none focus:border-peza-orange">
              {STORY_CATEGORY_KEYS.map((c) => <option key={c} value={c}>{STORY_CATEGORIES[c].emoji} {STORY_CATEGORIES[c].label}</option>)}
            </select>
            <input value={excerpt} onChange={(e) => touch(setExcerpt)(e.target.value)} maxLength={STORY_LIMITS.excerpt} placeholder="One-line summary (optional, shown on cards and when shared)" className="h-11 rounded-xl border border-peza-cream-dark bg-white px-3.5 text-sm outline-none focus:border-peza-orange" />
          </div>

          <div className="overflow-hidden rounded-2xl border border-peza-cream-dark bg-white focus-within:border-peza-orange focus-within:ring-4 focus-within:ring-peza-orange/10">
            <div className="no-scrollbar flex gap-0.5 overflow-x-auto border-b border-peza-cream-dark bg-peza-cream/40 px-2 py-1.5">
              {TOOLS.map(({ key, icon: Icon, label }) => <button key={key} type="button" title={label} onClick={() => applyTool(key)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-white hover:text-peza-brown"><Icon className="h-4 w-4" /></button>)}
            </div>
            <textarea ref={bodyRef} value={body} onChange={(e) => touch(setBody)(e.target.value)} maxLength={STORY_LIMITS.body} rows={18}
              placeholder={"Tell your story. Leave an empty line between paragraphs.\n\n## Use headings for sections\n- Lists help readers scan\n**Bold** the key points"}
              className="block w-full resize-y px-4 py-3.5 text-[16px] leading-relaxed text-slate-800 placeholder:text-slate-300 outline-none" />
            <div className="flex justify-between border-t border-peza-cream-dark px-4 py-2 text-[11px] text-slate-400">
              <span>{textLength < STORY_LIMITS.minBody ? `${STORY_LIMITS.minBody - textLength} more characters to submit` : `${readingMinutes(body)} min read`}</span>
              <span>{body.length.toLocaleString()} / {STORY_LIMITS.body.toLocaleString()}</span>
            </div>
          </div>

          <section className="rounded-2xl border border-peza-cream-dark bg-white p-4">
            <h2 className="text-sm font-extrabold text-peza-brown">Products in this story</h2>
            <p className="text-xs text-slate-500">Readers can add them to their cart from the story. Up to {STORY_LIMITS.products}.</p>
            {products.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {products.map((p) => <span key={p.id} className="inline-flex items-center gap-2 rounded-full bg-peza-cream py-1 pl-1 pr-2 text-xs font-semibold text-peza-brown"><img src={p.image} alt="" className="h-6 w-6 rounded-full object-cover" />{p.name.slice(0, 32)}<button onClick={() => { setProducts(products.filter((x) => x.id !== p.id)); setDirty(true); }} className="text-slate-400 hover:text-rose-600"><X className="h-3.5 w-3.5" /></button></span>)}
              </div>
            )}
            {products.length < STORY_LIMITS.products && (
              <>
                <div className="relative mt-3"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={productQuery} onChange={(e) => setProductQuery(e.target.value)} placeholder="Search products to add" className="h-10 w-full rounded-xl border border-peza-cream-dark pl-9 pr-3 text-sm outline-none focus:border-peza-orange" /></div>
                <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto">
                  {found?.filter((f) => !products.some((p) => p.id === f.id)).map((f) => (
                    <button key={f.id} onClick={() => { setProducts([...products, f]); setDirty(true); }} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-peza-cream/60">
                      <img src={f.image} alt="" className="h-9 w-9 rounded-lg object-cover" /><span className="min-w-0 flex-1 truncate text-sm text-slate-700">{f.name}</span>
                      {f.mine && <span className="rounded bg-peza-orange/10 px-1.5 py-0.5 text-[10px] font-bold text-peza-orange">Yours</span>}
                      <span className="text-xs font-semibold text-slate-500">{formatK(f.price)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      <div className="sticky bottom-[84px] z-40 mt-6 rounded-2xl border border-peza-cream-dark bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
        <div className="flex items-center justify-between gap-3">
          <span className="hidden text-xs text-slate-500 sm:block">{dirty ? "Unsaved changes" : status ? `Status: ${status}` : "New story"}</span>
          <div className="ml-auto flex gap-2">
            <button onClick={onSave} disabled={busy || title.trim().length < 5} className="inline-flex items-center gap-1.5 rounded-xl border border-peza-cream-dark px-4 py-2.5 text-sm font-semibold text-peza-brown disabled:opacity-50">{save.isPending && !submit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save draft</button>
            <button onClick={onSubmit} disabled={busy || title.trim().length < 5} className="inline-flex items-center gap-1.5 rounded-xl bg-peza-orange px-4 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {submitLabel}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
