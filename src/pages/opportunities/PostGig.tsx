import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Hammer, Building2, Eye, Users } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { Page, Spinner, EmptyState, cx, VerificationBadge } from "@/components/opportunities/ui";
import { ListingForm, blankListing, toInput, errorText, type ListingDraft } from "@/components/opportunities/ListingForm";

const TONE: Record<string, string> = { draft: "bg-stone-100 text-stone-700", pending_review: "bg-amber-50 text-amber-800", published: "bg-emerald-50 text-emerald-800", rejected: "bg-rose-50 text-rose-800", removed: "bg-rose-50 text-rose-800" };
const LABEL: Record<string, string> = { pending_review: "Waiting for review", published: "Live" };

/** Individuals post small paid tasks (gigs). Every gig is reviewed by a person before it goes live. */
export default function PostGig() {
  const { isAuthenticated, isLoading } = useAuth({ redirectOnUnauthenticated: true, redirectPath: "/login?redirect=/opportunities/post-gig" });
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<ListingDraft>(blankListing("gigs"));
  const [flags, setFlags] = useState<{ code: string; message: string }[] | undefined>();
  const { data: posts } = trpc.opps.myPosts.useQuery(undefined, { enabled: isAuthenticated });
  const save = trpc.opps.postGig.useMutation({
    onSuccess: (r) => {
      setFlags(r.flags);
      void utils.opps.myPosts.invalidate();
      if (r.status === "draft") toast.success("Draft saved");
      else { toast.success("Sent to PEZA for review. We'll notify you when it's live."); setDraft(blankListing("gigs")); setFlags(undefined); }
    },
  });
  if (isLoading || !isAuthenticated) return <Page><Spinner /></Page>;
  return (
    <Page>
      <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-peza-orange">Post a gig</p>
      <h1 className="text-[26px] font-extrabold tracking-tight text-peza-brown">Need a hand with something?</h1>
      <p className="mt-1 max-w-2xl text-sm text-stone-600">Post a short, paid task: moving help, a plumber, a tutor, event staff. A PEZA team member reviews every gig before people see it. Never ask workers to pay you anything.</p>
      <Link to="/opportunities/employers" className="mt-3 flex items-center gap-2 rounded-2xl bg-white p-3 text-[13px] text-peza-brown ring-1 ring-peza-cream-dark/80"><Building2 className="h-5 w-5 shrink-0" aria-hidden /> Hiring for a business, NGO or school? Use the employer portal instead.</Link>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_340px]">
        <ListingForm value={draft} onChange={setDraft} departments={["gigs"]} flags={flags} busy={save.isPending} error={errorText(save.error)} submitLabel="Send for review"
          onSubmit={() => save.mutate({ listing: toInput(draft), submit: true })}
          onDraft={() => save.mutate({ listing: toInput(draft), submit: false })} />
        <aside className="lg:sticky lg:top-32 lg:self-start">
          <h2 className="text-lg font-extrabold text-peza-brown">Your gigs</h2>
          {!posts ? <Spinner /> : !posts.length ? <div className="mt-2"><EmptyState icon={Hammer} title="Nothing posted yet" text="Gigs you post appear here with their review status." /></div> : (
            <ul className="mt-2 space-y-2">{posts.map((p) => (
              <li key={p.id} className="rounded-2xl bg-white p-3.5 ring-1 ring-peza-cream-dark/80">
                <Link to={`/opportunities/o/${p.slug}`} className="font-bold text-peza-brown hover:underline">{p.title}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px]"><span className={cx("rounded-full px-2 py-0.5 font-bold", TONE[p.status] ?? "bg-stone-100 text-stone-600")}>{LABEL[p.status] ?? p.status.replace("_", " ")}</span><VerificationBadge v={p.verification} /><span className="flex items-center gap-1 text-stone-500"><Eye className="h-3.5 w-3.5" aria-hidden />{p.views}</span><span className="flex items-center gap-1 text-stone-500"><Users className="h-3.5 w-3.5" aria-hidden />{p.applications}</span></div>
                {p.reviewNote && <p className="mt-1 text-[12px] text-stone-600">PEZA: {p.reviewNote}</p>}
              </li>))}</ul>
          )}
        </aside>
      </div>
    </Page>
  );
}
