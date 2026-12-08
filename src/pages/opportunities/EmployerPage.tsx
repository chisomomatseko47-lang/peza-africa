import { Link, useParams } from "react-router";
import { BadgeCheck, Building2, Globe, MapPin, ChevronLeft } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { EMPLOYER_KINDS } from "../../../shared/opportunities";
import { Page, OppCard, CardGrid, SkeletonCards, EmptyState } from "@/components/opportunities/ui";
import { useSaveToggle } from "./useSave";

/** Public page for an employer: who they are, whether PEZA verified them, and their live listings. */
export default function EmployerPage() {
  const { slug = "" } = useParams();
  const { data, isLoading } = trpc.opps.employer.useQuery({ slug });
  const { savedIds, toggle } = useSaveToggle();
  if (isLoading) return <Page><SkeletonCards n={3} /></Page>;
  if (!data) return <Page><EmptyState icon={Building2} title="Employer not found" text="This employer page doesn't exist or isn't available." action={<Link to="/opportunities" className="font-bold text-peza-orange">Back to Opportunities</Link>} /></Page>;
  const verified = data.status === "verified";
  return (
    <Page>
      <Link to="/opportunities" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-peza-brown/80"><ChevronLeft className="h-4 w-4" aria-hidden /> Opportunities</Link>
      <header className="mt-1 flex items-start gap-4 rounded-3xl bg-white p-5 ring-1 ring-peza-cream-dark/80">
        {data.logoUrl ? <img src={data.logoUrl} alt="" className="h-16 w-16 shrink-0 rounded-2xl object-cover" /> : <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-peza-cream text-2xl font-extrabold text-peza-brown">{data.name.charAt(0)}</span>}
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-[24px] font-extrabold tracking-tight text-peza-brown">{data.name}{verified && <BadgeCheck className="h-6 w-6 text-emerald-600" aria-label="Verified employer" />}</h1>
          <p className="text-[13px] text-stone-500">{EMPLOYER_KINDS[data.kind as keyof typeof EMPLOYER_KINDS] ?? data.kind}{data.sector && ` · ${data.sector}`}</p>
          <div className="mt-1 flex flex-wrap gap-3 text-[13px] text-stone-600">
            {(data.town || data.province) && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden />{[data.town, data.province].filter(Boolean).join(", ")}</span>}
            {data.website && <a href={data.website} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1 underline"><Globe className="h-4 w-4" aria-hidden />Website</a>}
          </div>
          <p className={verified ? "mt-2 text-[12px] font-semibold text-emerald-700" : "mt-2 text-[12px] text-stone-500"}>
            {verified ? `Verified by PEZA${data.verifiedAt ? ` on ${new Date(data.verifiedAt).toLocaleDateString("en-GB")}` : ""}: registration and the poster's authority were checked.` : "Not yet verified by PEZA. Its listings are reviewed for warning signs, but take extra care."}
          </p>
        </div>
      </header>
      {data.description && <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-stone-700">{data.description}</p>}
      <h2 className="mb-3 mt-6 text-lg font-extrabold text-peza-brown">Open opportunities ({data.listings.length})</h2>
      {data.listings.length ? <CardGrid>{data.listings.map((o) => <OppCard key={o.id} o={o} saved={savedIds.has(o.id)} onSave={() => toggle(o.id)} />)}</CardGrid>
        : <EmptyState icon={Building2} title="No open listings right now" text="Check back later, or set up alerts from your profile." />}
    </Page>
  );
}
