import { useState } from "react";
import { toast } from "sonner";
import { Check, X, EyeOff, Star, ExternalLink, MessageCircle, RotateCcw } from "lucide-react";
import { trpc } from "@/providers/trpc";
import StoryBody from "@/components/stories/StoryBody";
import { STORY_CATEGORIES, type StoryCategory } from "../../../shared/stories";
import { Badge, Button, Confirm, PageHeader, Panel, Table, Tabs, Toolbar } from "./ui";
import { ago, waLink } from "./format";

type Status = "pending" | "published" | "rejected" | "archived" | "all";
type Decision = "publish" | "reject" | "unpublish" | "feature" | "unfeature";

export default function Stories() {
  const [status, setStatus] = useState<Status>("pending");
  const [open, setOpen] = useState<string | null>(null);
  const [decision, setDecision] = useState<{ id: number; d: Decision } | null>(null);
  const utils = trpc.useUtils();
  const { data: badges } = trpc.admin.badges.useQuery();
  const { data, isLoading } = trpc.stories.adminList.useQuery({ status });
  const { data: detail } = trpc.stories.bySlug.useQuery({ slug: open ?? "" }, { enabled: !!open });
  const review = trpc.stories.review.useMutation({
    onSuccess: (_r, v) => { toast.success({ publish: "Story published", reject: "Sent back to the writer", unpublish: "Story taken down", feature: "Story featured", unfeature: "No longer featured" }[v.decision]); setDecision(null); utils.stories.invalidate(); utils.admin.badges.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const run = (id: number, d: Decision) => (d === "feature" || d === "unfeature" ? review.mutate({ id, decision: d }) : setDecision({ id, d }));
  const actions = (s: { id: number; status: string; featured: boolean }, size: "sm" | "md" = "sm") => <>
    {s.status === "pending" && <><Button size={size} tone="success" icon={Check} onClick={() => run(s.id, "publish")}>Publish</Button><Button size={size} icon={X} onClick={() => run(s.id, "reject")}>Ask for changes</Button></>}
    {s.status === "published" && <><Button size={size} tone="ghost" icon={Star} onClick={() => run(s.id, s.featured ? "unfeature" : "feature")}>{s.featured ? "Unfeature" : "Feature"}</Button><Button size={size} icon={EyeOff} onClick={() => run(s.id, "unpublish")}>Take down</Button></>}
    {(s.status === "archived" || s.status === "rejected") && <Button size={size} icon={RotateCcw} onClick={() => run(s.id, "publish")}>Publish</Button>}
  </>;
  const current = data?.find((s) => s.slug === open);
  const D = decision && {
    publish: { title: "Publish this story?", text: "It goes live on PEZA Stories and the writer is notified.", label: "Publish", tone: "success" as const, note: undefined },
    reject: { title: "Ask the writer for changes?", text: "The story stays hidden. Tell the writer what to fix; they'll see your note and can resubmit.", label: "Send back", tone: "danger" as const, note: "required" as const },
    unpublish: { title: "Take this story down?", text: "It's removed from PEZA Stories straight away. The writer is notified.", label: "Take down", tone: "danger" as const, note: "optional" as const },
    feature: null, unfeature: null,
  }[decision.d];

  return (
    <div>
      <PageHeader title="Stories" subtitle="Articles by sellers wait here for your review. Your own stories publish straight away." actions={<a href="/stories" target="_blank" rel="noreferrer"><Button icon={ExternalLink}>Open PEZA Stories</Button></a>} />
      <Toolbar>
        <Tabs value={status} onChange={setStatus} options={[{ value: "pending", label: "Waiting for review", count: badges?.stories }, { value: "published", label: "Live" }, { value: "rejected", label: "Changes requested" }, { value: "archived", label: "Taken down" }, { value: "all", label: "All" }]} />
      </Toolbar>
      <Table loading={isLoading} empty={!data?.length} head={["Story", "Writer", "Topic", "Reads", "Status", ""]}>
        {data?.map((s) => (
          <tr key={s.id} onClick={() => setOpen(s.slug)} className="cursor-pointer hover:bg-stone-50/80">
            <td className="px-4 py-3"><div className="flex items-center gap-3">{s.coverImage ? <img src={s.coverImage} alt="" className="h-11 w-16 rounded-md object-cover" /> : <div className="h-11 w-16 rounded-md bg-stone-100" />}<div className="min-w-0 max-w-[320px]"><p className="truncate font-medium text-stone-900">{s.title}</p><p className="text-xs text-stone-500">{s.status === "pending" ? `submitted ${ago(s.submittedAt)}` : `published ${ago(s.publishedAt)}`}</p></div></div></td>
            <td className="px-4 py-3"><p className="text-stone-700">{s.author}</p><p className="text-xs text-stone-500">{s.byStaff ? "PEZA staff" : "Seller"}</p></td>
            <td className="px-4 py-3 text-stone-600">{STORY_CATEGORIES[s.category as StoryCategory]?.label}</td>
            <td className="px-4 py-3 tabular-nums text-stone-600">{s.views} · ♥ {s.likes}</td>
            <td className="px-4 py-3"><div className="flex flex-wrap gap-1"><Badge status={s.status === "published" ? "live" : s.status === "archived" ? "hidden" : s.status} label={{ pending: "Waiting", published: "Live", rejected: "Changes requested", archived: "Taken down" }[s.status]} />{s.featured && <Badge status="admin" label="Featured" />}</div></td>
            <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}><div className="flex justify-end gap-1.5">{actions(s)}</div></td>
          </tr>
        ))}
      </Table>

      <Panel open={!!open} onClose={() => setOpen(null)} title={current?.title ?? "Story"} subtitle={current && <span>by {current.author} · {STORY_CATEGORIES[current.category as StoryCategory]?.label}</span>}
        footer={current && <>{current.authorPhone && <a href={waLink(current.authorPhone)!} target="_blank" rel="noreferrer"><Button icon={MessageCircle}>WhatsApp writer</Button></a>}{actions(current, "md")}</>}>
        {!detail ? <p className="text-sm text-stone-400">Loading…</p> : (
          <div>
            {current?.reviewNote && <div className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Last note to writer: {current.reviewNote}</div>}
            {detail.story.coverImage && <img src={detail.story.coverImage} alt="" className="mb-4 aspect-[16/9] w-full rounded-xl object-cover" />}
            {detail.story.excerpt && <p className="mb-4 text-stone-500">{detail.story.excerpt}</p>}
            <StoryBody body={detail.story.body} />
            {detail.products.length > 0 && (
              <div className="mt-6 border-t border-stone-100 pt-4">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-stone-400">Linked products</p>
                <ul className="space-y-2">{detail.products.map((p) => <li key={p.id} className="flex items-center gap-2 text-sm text-stone-700"><img src={p.image} alt="" className="h-8 w-8 rounded object-cover" />{p.name}</li>)}</ul>
              </div>
            )}
          </div>
        )}
      </Panel>

      {decision && D && <Confirm open onClose={() => setDecision(null)} title={D.title} text={D.text} confirmLabel={D.label} tone={D.tone} note={D.note} loading={review.isPending} onConfirm={(note) => review.mutate({ id: decision.id, decision: decision.d, note: note || undefined })} />}
    </div>
  );
}
