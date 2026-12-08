import { useState } from "react";
import { useNavigate } from "react-router";
import { PenLine, Newspaper, Loader2 } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import StoryCard from "@/components/stories/StoryCard";
import { STORY_CATEGORIES, STORY_CATEGORY_KEYS, type StoryCategory } from "../../../shared/stories";

const PAGE = 12;

export default function StoriesFeed() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [category, setCategory] = useState<StoryCategory | undefined>();
  const [limit, setLimit] = useState(PAGE);
  const { data, isLoading, isFetching } = trpc.stories.list.useQuery({ category, limit, offset: 0 });
  const { data: access } = trpc.stories.access.useQuery(undefined, { enabled: isAuthenticated });
  const stories = data?.stories ?? [];
  const [hero, ...rest] = stories;

  return (
    <div className="mx-auto max-w-6xl px-3 pb-12 sm:px-4">
      <header className="flex flex-col gap-4 pb-5 pt-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-peza-orange"><Newspaper className="h-4 w-4" /> PEZA Stories</p>
          <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-tight text-peza-brown sm:text-4xl">Zambian business, told by the people building it</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-500">Tips, guides and real stories from PEZA sellers and our team, on products, farming, money and running a business in Zambia.</p>
        </div>
        {access?.allowed && (
          <div className="flex shrink-0 gap-2">
            <button onClick={() => navigate("/stories/mine")} className="rounded-xl border border-peza-cream-dark bg-white px-4 py-2.5 text-sm font-semibold text-peza-brown hover:bg-peza-cream">My stories</button>
            <button onClick={() => navigate("/stories/write")} className="inline-flex items-center gap-2 rounded-xl bg-peza-orange px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-peza-orange/90"><PenLine className="h-4 w-4" /> Write a story</button>
          </div>
        )}
      </header>

      <nav className="no-scrollbar -mx-3 mb-5 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        {[undefined, ...STORY_CATEGORY_KEYS].map((c) => (
          <button key={c ?? "all"} onClick={() => { setCategory(c); setLimit(PAGE); }} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${category === c ? "bg-peza-brown text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-peza-brown/30"}`}>
            {c ? `${STORY_CATEGORIES[c].emoji} ${STORY_CATEGORIES[c].label}` : "All stories"}
          </button>
        ))}
      </nav>

      {isLoading ? (
        <div className="grid place-items-center py-24"><Loader2 className="h-6 w-6 animate-spin text-peza-orange" /></div>
      ) : stories.length === 0 ? (
        <div className="rounded-3xl bg-white px-6 py-16 text-center ring-1 ring-slate-200">
          <span className="text-4xl">📰</span>
          <h2 className="mt-3 text-lg font-extrabold text-peza-brown">{category ? "No stories in this topic yet" : "The first stories are on their way"}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">PEZA sellers and staff share business tips, buying guides and their own journeys here.</p>
          {access?.allowed && <button onClick={() => navigate("/stories/write")} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-peza-orange px-5 py-2.5 text-sm font-bold text-white"><PenLine className="h-4 w-4" /> Write the first one</button>}
        </div>
      ) : (
        <>
          {hero && <StoryCard story={hero} variant="hero" />}
          {rest.length > 0 && <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{rest.map((s) => <StoryCard key={s.id} story={s} />)}</div>}
          {(data?.total ?? 0) > stories.length && (
            <div className="mt-8 text-center">
              <button onClick={() => setLimit((l) => l + PAGE)} disabled={isFetching} className="inline-flex items-center gap-2 rounded-xl border border-peza-cream-dark bg-white px-6 py-2.5 text-sm font-semibold text-peza-brown hover:bg-peza-cream disabled:opacity-60">
                {isFetching && <Loader2 className="h-4 w-4 animate-spin" />} Load more stories
              </button>
            </div>
          )}
        </>
      )}

      {isAuthenticated && access && !access.allowed && (
        <div className="mt-10 flex flex-col items-start gap-3 rounded-3xl bg-gradient-to-br from-peza-brown to-peza-brown-light p-6 text-white sm:flex-row sm:items-center sm:justify-between">
          <div><h3 className="text-lg font-extrabold">Have a story to tell?</h3><p className="text-sm text-white/75">{access.reason}</p></div>
          <button onClick={() => navigate("/vendor")} className="shrink-0 rounded-xl bg-peza-gold px-5 py-2.5 text-sm font-bold text-peza-brown">Sell on PEZA</button>
        </div>
      )}
    </div>
  );
}
