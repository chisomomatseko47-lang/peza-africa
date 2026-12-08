import { useNavigate } from "react-router";
import { Eye, Heart, BadgeCheck } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { STORY_CATEGORIES, type StoryCategory } from "../../../shared/stories";

export type StoryCardData = { id: number; slug: string; title: string; excerpt: string | null; coverImage: string | null; category: string; publishedAt: Date | string; views: number; likes: number; featured?: boolean; bodyLength: number; author: string; byStaff: boolean };

const minutes = (len: number) => Math.max(1, Math.round(len / 1100));
const catLabel = (c: string) => STORY_CATEGORIES[c as StoryCategory]?.label ?? "Story";

export default function StoryCard({ story, variant = "card" }: { story: StoryCardData; variant?: "card" | "hero" | "row" }) {
  const navigate = useNavigate();
  const open = () => navigate(`/stories/${story.slug}`);
  const meta = <span className="flex items-center gap-1.5">{story.byStaff && <BadgeCheck className="h-3.5 w-3.5 text-peza-orange" />}<span className="truncate">{story.author}</span><span className="text-slate-300">·</span><span className="shrink-0">{minutes(story.bodyLength)} min read</span></span>;

  if (variant === "hero") return (
    <article onClick={open} className="group relative cursor-pointer overflow-hidden rounded-3xl bg-peza-brown text-white shadow-lg">
      {story.coverImage && <img src={story.coverImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70 transition duration-700 group-hover:scale-105" />}
      <div className="absolute inset-0 bg-gradient-to-t from-peza-brown via-peza-brown/60 to-transparent" />
      <div className="relative flex min-h-[340px] flex-col justify-end p-6 sm:min-h-[420px] sm:p-10">
        <span className="mb-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-peza-gold px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-peza-brown">{story.featured ? "Featured" : "Latest"} · {catLabel(story.category)}</span>
        <h2 className="max-w-3xl text-2xl font-extrabold leading-tight sm:text-4xl">{story.title}</h2>
        {story.excerpt && <p className="mt-3 line-clamp-2 max-w-2xl text-sm text-white/80 sm:text-base">{story.excerpt}</p>}
        <div className="mt-4 text-xs text-white/70">{meta}</div>
      </div>
    </article>
  );

  if (variant === "row") return (
    <article onClick={open} className="group flex cursor-pointer gap-3 rounded-2xl bg-white p-2.5 shadow-sm ring-1 ring-slate-200/70 transition hover:shadow-md">
      <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-peza-cream">{story.coverImage && <img src={story.coverImage} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />}</div>
      <div className="min-w-0 flex-1 py-0.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-peza-orange">{catLabel(story.category)}</p>
        <h3 className="mt-0.5 line-clamp-2 text-sm font-bold leading-snug text-slate-800">{story.title}</h3>
        <p className="mt-1 text-[11px] text-slate-500">{meta}</p>
      </div>
    </article>
  );

  return (
    <article onClick={open} className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative aspect-[16/10] overflow-hidden bg-peza-cream">
        {story.coverImage && <img src={story.coverImage} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />}
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-peza-brown shadow-sm">{STORY_CATEGORIES[story.category as StoryCategory]?.emoji} {catLabel(story.category)}</span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-2 text-[17px] font-extrabold leading-snug text-slate-800 group-hover:text-peza-brown">{story.title}</h3>
        {story.excerpt && <p className="mt-1.5 line-clamp-2 text-sm text-slate-500">{story.excerpt}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-[11px] text-slate-500">
          <div className="min-w-0">{meta}</div>
          <div className="flex shrink-0 items-center gap-2.5"><span className="flex items-center gap-0.5"><Eye className="h-3.5 w-3.5" />{story.views}</span><span className="flex items-center gap-0.5"><Heart className="h-3.5 w-3.5" />{story.likes}</span></div>
        </div>
        <p className="mt-1 text-[10px] text-slate-400">{formatDistanceToNowStrict(new Date(story.publishedAt), { addSuffix: true })}</p>
      </div>
    </article>
  );
}
