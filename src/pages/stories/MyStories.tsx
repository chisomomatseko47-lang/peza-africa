import { useNavigate } from "react-router";
import { toast } from "sonner";
import { formatDistanceToNowStrict } from "date-fns";
import { PenLine, Eye, Heart, Trash2, ArrowLeft, Loader2 } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { STORY_CATEGORIES, type StoryCategory } from "../../../shared/stories";

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-600" },
  pending: { label: "Waiting for review", cls: "bg-amber-100 text-amber-800" },
  published: { label: "Live", cls: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Needs changes", cls: "bg-rose-100 text-rose-700" },
};

export default function MyStories() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const { data: access, isLoading: accessLoading } = trpc.stories.access.useQuery();
  const { data, isLoading } = trpc.stories.mine.useQuery(undefined, { enabled: !!access?.allowed });
  const remove = trpc.stories.remove.useMutation({ onSuccess: () => { toast.success("Story removed"); utils.stories.invalidate(); }, onError: (e) => toast.error(e.message) });

  if (accessLoading) return <div className="grid place-items-center py-32"><Loader2 className="h-6 w-6 animate-spin text-peza-orange" /></div>;
  if (!access?.allowed) return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <span className="text-4xl">✍️</span>
      <h1 className="mt-3 text-xl font-extrabold text-peza-brown">Writing is for PEZA sellers and staff</h1>
      <p className="mt-1 text-sm text-slate-500">{access?.reason}</p>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 pb-12">
      <button onClick={() => navigate("/stories")} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-peza-brown"><ArrowLeft className="h-4 w-4" /> PEZA Stories</button>
      <div className="mt-3 flex items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold text-peza-brown">My stories</h1><p className="text-sm text-slate-500">{access.isStaff ? "As PEZA staff, your stories publish straight away." : "PEZA reviews each story before it goes live, usually within a day."}</p></div>
        <button onClick={() => navigate("/stories/write")} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-peza-orange px-4 py-2.5 text-sm font-bold text-white"><PenLine className="h-4 w-4" /> New story</button>
      </div>

      <div className="mt-6 space-y-3">
        {isLoading ? <div className="grid place-items-center py-16"><Loader2 className="h-5 w-5 animate-spin text-peza-orange" /></div> : !data?.length ? (
          <div className="rounded-3xl bg-white px-6 py-14 text-center ring-1 ring-slate-200">
            <span className="text-4xl">📝</span>
            <h2 className="mt-3 font-extrabold text-peza-brown">You haven't written anything yet</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">Ideas: how you started your business, a buying guide for what you sell, or tips your customers always ask about.</p>
          </div>
        ) : data.map((s) => (
          <div key={s.id} className="flex gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70">
            <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-peza-cream">{s.coverImage && <img src={s.coverImage} alt="" className="h-full w-full object-cover" />}</div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${STATUS[s.status]?.cls}`}>{STATUS[s.status]?.label ?? s.status}</span><span className="text-[11px] text-slate-400">{STORY_CATEGORIES[s.category as StoryCategory]?.label} · edited {formatDistanceToNowStrict(new Date(s.updatedAt), { addSuffix: true })}</span></div>
              <h3 onClick={() => navigate(`/stories/${s.slug}`)} className="mt-1 line-clamp-1 cursor-pointer font-bold text-slate-800 hover:text-peza-orange">{s.title}</h3>
              {s.status === "rejected" && s.reviewNote && <p className="mt-0.5 line-clamp-2 text-xs text-rose-700">{s.reviewNote}</p>}
              <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-500">
                {s.status === "published" && <><span className="flex items-center gap-1"><Eye className="h-3.5 w-3.5" />{s.views}</span><span className="flex items-center gap-1"><Heart className="h-3.5 w-3.5" />{s.likes}</span></>}
                <button onClick={() => navigate(`/stories/write/${s.id}`)} className="font-semibold text-peza-orange">Edit</button>
                <button onClick={() => navigate(`/stories/${s.slug}`)} className="font-semibold text-slate-600">{s.status === "published" ? "View" : "Preview"}</button>
                <button onClick={() => { if (window.confirm(s.status === "published" ? "Take this story down? It won't be public any more." : "Delete this story? This can't be undone.")) remove.mutate({ id: s.id }); }} className="ml-auto text-slate-400 hover:text-rose-600" aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
