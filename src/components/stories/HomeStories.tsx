import { useNavigate } from "react-router";
import { ArrowRight, Newspaper } from "lucide-react";
import { trpc } from "@/providers/trpc";
import StoryCard from "./StoryCard";

/** Latest PEZA Stories on the home page. Hidden until the first story is published. */
export default function HomeStories() {
  const navigate = useNavigate();
  const { data } = trpc.stories.latest.useQuery({ limit: 3 }, { staleTime: 5 * 60_000 });
  if (!data?.length) return null;
  return (
    <section className="mt-6 px-3 sm:px-4">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-lg font-extrabold text-slate-800"><Newspaper className="h-5 w-5 text-peza-orange" /> PEZA Stories</h3>
        <button onClick={() => navigate("/stories")} className="flex items-center gap-1 text-xs font-bold text-peza-orange">See all <ArrowRight className="h-3 w-3" /></button>
      </div>
      <div className="grid gap-3 md:grid-cols-3">{data.map((s) => <StoryCard key={s.id} story={s} />)}</div>
    </section>
  );
}
