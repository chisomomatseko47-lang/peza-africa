import { useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { format } from "date-fns";
import { ArrowLeft, Heart, Eye, Share2, ShoppingCart, BadgeCheck, Clock, PenLine, Loader2, AlertTriangle } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { useCart } from "@/App";
import { formatK } from "@/lib/money";
import StoryBody from "@/components/stories/StoryBody";
import StoryCard from "@/components/stories/StoryCard";
import { STORY_CATEGORIES, readingMinutes, type StoryCategory } from "../../../shared/stories";

export default function StoryArticle() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.stories.bySlug.useQuery({ slug });
  const view = trpc.stories.view.useMutation();
  const like = trpc.stories.like.useMutation({ onSuccess: () => utils.stories.bySlug.invalidate({ slug }), onError: (e) => toast.error(e.message) });
  const counted = useRef<number | null>(null);
  const story = data?.story;

  // One view per story per browser session.
  useEffect(() => {
    if (!story || story.isPreview || counted.current === story.id) return;
    counted.current = story.id;
    const key = `peza_story_view_${story.id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    view.mutate({ id: story.id });
  }, [story, view]);

  useEffect(() => { if (story) document.title = `${story.title} | PEZA Stories`; }, [story]);

  if (isLoading) return <div className="grid place-items-center py-32"><Loader2 className="h-6 w-6 animate-spin text-peza-orange" /></div>;
  if (!data || !story) return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <span className="text-4xl">📰</span>
      <h1 className="mt-3 text-xl font-extrabold text-peza-brown">Story not found</h1>
      <p className="mt-1 text-sm text-slate-500">It may have been taken down or the link is wrong.</p>
      <button onClick={() => navigate("/stories")} className="mt-5 rounded-xl bg-peza-orange px-5 py-2.5 text-sm font-bold text-white">Browse stories</button>
    </div>
  );

  const url = `${window.location.origin}/stories/${story.slug}`;
  const cat = STORY_CATEGORIES[story.category as StoryCategory];
  const share = () => window.open(`https://wa.me/?text=${encodeURIComponent(`${story.title}\n\n${url}`)}`, "_blank");
  const copy = async () => { try { if (navigator.share) await navigator.share({ title: story.title, url }); else { await navigator.clipboard.writeText(url); toast.success("Link copied"); } } catch { /* cancelled */ } };
  const toggleLike = () => { if (!isAuthenticated) { navigate(`/login?redirect=${encodeURIComponent(`/stories/${story.slug}`)}`); return; } like.mutate({ id: story.id }); };

  return (
    <article className="pb-16">
      {story.isPreview && (
        <div className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2.5 text-center text-sm font-medium text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {story.status === "pending" ? "Preview: this story is waiting for PEZA to review it." : story.status === "rejected" ? `Not published: ${story.reviewNote ?? "changes requested"}` : story.status === "archived" ? "This story has been taken down." : "Draft preview: only you can see this."}
          {story.isMine && story.status !== "archived" && <button onClick={() => navigate(`/stories/write/${story.id}`)} className="ml-2 font-bold underline">Edit</button>}
        </div>
      )}

      <div className="mx-auto max-w-3xl px-4">
        <button onClick={() => navigate("/stories")} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-peza-brown"><ArrowLeft className="h-4 w-4" /> All stories</button>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-peza-orange">{cat?.emoji} {cat?.label}</p>
        <h1 className="mt-2 text-[30px] font-extrabold leading-[1.15] tracking-tight text-peza-brown sm:text-[42px]">{story.title}</h1>
        {story.excerpt && <p className="mt-3 text-lg leading-relaxed text-slate-500">{story.excerpt}</p>}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-peza-cream-dark py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-peza-orange to-red-500 text-base font-bold text-white">{story.author[0]?.toUpperCase()}</span>
            <div>
              <p className="flex items-center gap-1 text-sm font-bold text-slate-800">{story.author}{story.byStaff && <BadgeCheck className="h-4 w-4 text-peza-orange" />}</p>
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                {story.byStaff ? "PEZA team" : [story.authorType, story.authorCity].filter(Boolean).join(" · ") || "PEZA seller"}
                <span className="text-slate-300">·</span><Clock className="h-3 w-3" /> {readingMinutes(story.body)} min read
                {story.publishedAt && <><span className="text-slate-300">·</span>{format(new Date(story.publishedAt), "d MMM yyyy")}</>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {story.isMine && !story.isPreview && <button onClick={() => navigate(`/stories/write/${story.id}`)} className="inline-flex items-center gap-1.5 rounded-full border border-peza-cream-dark px-3 py-2 text-xs font-semibold text-peza-brown hover:bg-peza-cream"><PenLine className="h-3.5 w-3.5" /> Edit</button>}
            <button onClick={share} className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:brightness-95">Share on WhatsApp</button>
            <button onClick={copy} aria-label="Share" className="grid h-9 w-9 place-items-center rounded-full border border-peza-cream-dark text-slate-600 hover:bg-peza-cream"><Share2 className="h-4 w-4" /></button>
          </div>
        </div>
      </div>

      {story.coverImage && <div className="mx-auto mt-8 max-w-5xl px-0 sm:px-4"><img src={story.coverImage} alt="" className="aspect-[16/9] w-full object-cover sm:rounded-3xl" /></div>}

      <div className="mx-auto mt-8 max-w-3xl px-4">
        <StoryBody body={story.body} />

        {data.products.length > 0 && (
          <section className="mt-12 rounded-3xl bg-gradient-to-br from-peza-cream to-white p-5 ring-1 ring-peza-cream-dark sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-peza-brown"><ShoppingCart className="h-5 w-5 text-peza-orange" /> Shop this story</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {data.products.map((p) => (
                <div key={p.id} className="flex gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70">
                  <img onClick={() => navigate(`/product/${p.id}`)} src={p.image} alt={p.name} loading="lazy" className="h-20 w-20 shrink-0 cursor-pointer rounded-xl object-cover" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <button onClick={() => navigate(`/product/${p.id}`)} className="line-clamp-2 text-left text-sm font-bold leading-snug text-slate-800 hover:text-peza-orange">{p.name}</button>
                    <p className="text-[11px] text-slate-500">{p.vendor}</p>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                      <span className="text-sm font-extrabold text-peza-brown">{formatK(p.price)}{p.comparePrice && Number(p.comparePrice) > Number(p.price) && <span className="ml-1.5 text-[11px] font-medium text-slate-400 line-through">{formatK(p.comparePrice)}</span>}</span>
                      <button disabled={p.stock <= 0} onClick={() => { addItem(p); toast.success("Added to cart"); }} className="rounded-lg bg-peza-orange px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-40">{p.stock > 0 ? "Add to cart" : "Sold out"}</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {!story.isPreview && (
          <div className="mt-10 flex flex-col items-center gap-3 rounded-3xl bg-white p-6 text-center ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-700">Found this useful?</p>
            <div className="flex items-center gap-2">
              <button onClick={toggleLike} disabled={like.isPending} className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition ${data.likedByMe ? "bg-rose-50 text-rose-600 ring-1 ring-rose-200" : "bg-slate-100 text-slate-700 hover:bg-rose-50 hover:text-rose-600"}`}>
                <Heart className={`h-4 w-4 ${data.likedByMe ? "fill-current" : ""}`} /> {story.likes}
              </button>
              <button onClick={share} className="rounded-full bg-[#25D366] px-5 py-2.5 text-sm font-bold text-white">Share on WhatsApp</button>
            </div>
            <p className="flex items-center gap-1 text-xs text-slate-400"><Eye className="h-3.5 w-3.5" /> {story.views.toLocaleString()} reads</p>
          </div>
        )}
      </div>

      {data.more.length > 0 && (
        <section className="mx-auto mt-14 max-w-6xl px-4">
          <h2 className="mb-4 text-xl font-extrabold text-peza-brown">More stories</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{data.more.map((s) => <StoryCard key={s.id} story={s} />)}</div>
        </section>
      )}
    </article>
  );
}
