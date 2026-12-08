import { z } from "zod";
import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure } from "../trpc.js";
import { rows, one, likeEscape } from "../lib/sql.js";
import { limit } from "../lib/rateLimit.js";
import { uploadPrivateDoc } from "../lib/storage.js";
import { CARD_COLS, FROM, saveListing, listingInput, ownedEmployer, ownedListing, notify, logReview, type OppCard } from "../lib/opportunities.js";
import { EMPLOYER_KIND_KEYS, PROVINCE_KEYS, EDUCATION_KEYS, EMPLOYER_SET_STATUSES, APPLICATION_STATUSES } from "../../shared/opportunities.js";
import { slugify } from "../../shared/stories.js";

const employerInput = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(2, "Enter the organisation's name").max(140),
  kind: z.enum(EMPLOYER_KIND_KEYS),
  sector: z.string().trim().max(80).optional(),
  description: z.string().trim().max(2000).optional(),
  website: z.string().trim().max(300).url("Enter a full link starting with https://").optional().or(z.literal("").transform(() => undefined)),
  email: z.string().trim().max(160).email().optional().or(z.literal("").transform(() => undefined)),
  phone: z.string().trim().max(30).optional(),
  province: z.enum(PROVINCE_KEYS).optional(),
  town: z.string().trim().max(80).optional(),
});

export const employerRouter = router({
  /** Paid employer packages, as configured by admins. Empty = "contact PEZA". */
  plans: publicProcedure.query(({ ctx }) => rows<{ code: string; name: string; description: string | null; priceNgwee: number | null; billingPeriod: string | null; features: string[] }>(ctx.db, sql`
    select code, name, description, price_ngwee as "priceNgwee", billing_period as "billingPeriod", features from employer_plans where active order by sort_order, id`)),

  mine: protectedProcedure.query(async ({ ctx }) => {
    const list = await rows<{ id: number; slug: string; name: string; kind: string; sector: string | null; description: string | null; website: string | null; email: string | null; phone: string | null;
      province: string | null; town: string | null; status: string; statusNote: string | null; verifiedAt: Date | null; live: number; pendingApps: number; lastVerification: string | null }>(ctx.db, sql`
      select e.id, e.slug, e.name, e.kind, e.sector, e.description, e.website, e.email, e.phone, e.province, e.town, e.verification_status as "status", e.status_note as "statusNote", e.verified_at as "verifiedAt",
        (select count(*)::int from opportunities o where o.employer_id = e.id and o.status = 'published') as live,
        (select count(*)::int from opportunity_applications a join opportunities o on o.id = a.opportunity_id where o.employer_id = e.id and a.status = 'submitted') as "pendingApps",
        (select v.status from employer_verifications v where v.employer_id = e.id order by v.created_at desc limit 1) as "lastVerification"
      from employers e where e.owner_id = ${ctx.user.id} order by e.created_at`);
    return list;
  }),

  save: protectedProcedure.input(employerInput).mutation(async ({ ctx, input }) => {
    if (input.id) {
      const e = await ownedEmployer(ctx.db, input.id, ctx.user.id);
      // Renaming a verified employer needs a fresh check: the badge was given to the old name.
      const renamed = e.name.trim().toLowerCase() !== input.name.trim().toLowerCase();
      const status = renamed && e.status === "verified" ? "pending" : e.status;
      await ctx.db.execute(sql`update employers set name = ${input.name}, kind = ${input.kind}, sector = ${input.sector ?? null}, description = ${input.description ?? null}, website = ${input.website ?? null},
        email = ${input.email ?? null}, phone = ${input.phone ?? null}, province = ${input.province ?? null}, town = ${input.town ?? null}, verification_status = ${status},
        status_note = case when ${status} <> ${e.status} then 'Name changed: PEZA will check the new name' else status_note end, updated_at = now() where id = ${input.id}`);
      if (status !== e.status) await ctx.db.execute(sql`update opportunities set verification = 'unverified' where employer_id = ${input.id} and verification = 'employer_verified'`);
      return { id: input.id, status };
    }
    const count = await one<{ n: number }>(ctx.db, sql`select count(*)::int as n from employers where owner_id = ${ctx.user.id}`);
    if ((count?.n ?? 0) >= 5) throw new TRPCError({ code: "BAD_REQUEST", message: "You can manage up to 5 employer accounts. Contact PEZA for more." });
    const slug = `${slugify(input.name)}-${randomBytes(2).toString("hex")}`;
    const r = await one<{ id: number }>(ctx.db, sql`insert into employers (owner_id, slug, name, kind, sector, description, website, email, phone, province, town)
      values (${ctx.user.id}, ${slug}, ${input.name}, ${input.kind}, ${input.sector ?? null}, ${input.description ?? null}, ${input.website ?? null}, ${input.email ?? null}, ${input.phone ?? null}, ${input.province ?? null}, ${input.town ?? null}) returning id`);
    return { id: r!.id, status: "unverified" };
  }),

  /** Send proof of identity. A person at PEZA checks it; there is no way to pay for the badge. */
  submitVerification: protectedProcedure.input(z.object({
    employerId: z.number().int(),
    registrationNumber: z.string().trim().max(60).optional(),
    tpin: z.string().trim().max(20).optional(),
    contactName: z.string().trim().min(2).max(120),
    contactRole: z.string().trim().min(2).max(120),
    contactPhone: z.string().trim().min(9).max(30),
    contactEmail: z.string().trim().email().max(160).optional().or(z.literal("").transform(() => undefined)),
    authorityStatement: z.string().trim().min(20, "Explain your role and why you may post for this organisation").max(1500),
    documents: z.array(z.string().max(7_500_000)).max(3).default([]),
  })).mutation(async ({ ctx, input }) => {
    await limit(ctx.db, `verify:${ctx.user.id}`, 5, 24 * 60 * 60_000);
    const e = await ownedEmployer(ctx.db, input.employerId, ctx.user.id);
    if (e.status === "verified") throw new TRPCError({ code: "CONFLICT", message: "This employer is already verified" });
    if (e.kind !== "individual" && !input.registrationNumber && input.documents.length === 0)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Add a registration number (e.g. PACRA) or upload a document" });
    const paths: string[] = [];
    for (const d of input.documents) paths.push(await uploadPrivateDoc(`employer-${e.id}`, d));
    await ctx.db.transaction(async (tx) => {
      await tx.execute(sql`insert into employer_verifications (employer_id, submitted_by, registration_number, tpin, contact_name, contact_role, contact_phone, contact_email, authority_statement, evidence_urls)
        values (${e.id}, ${ctx.user.id}, ${input.registrationNumber ?? null}, ${input.tpin ?? null}, ${input.contactName}, ${input.contactRole}, ${input.contactPhone}, ${input.contactEmail ?? null}, ${input.authorityStatement}, ${JSON.stringify(paths)}::jsonb)`);
      await tx.execute(sql`update employers set verification_status = 'pending', status_note = null, updated_at = now() where id = ${e.id}`);
    });
    return { ok: true };
  }),

  listings: protectedProcedure.input(z.object({ employerId: z.number().int() })).query(async ({ ctx, input }) => {
    await ownedEmployer(ctx.db, input.employerId, ctx.user.id, ctx.user.role === "admin");
    return rows<OppCard & { status: string; views: number; reviewNote: string | null; riskFlags: { code: string; message: string }[]; applications: number; newApplications: number; updatedAt: Date }>(ctx.db, sql`
      select ${CARD_COLS}, o.status, o.views, o.review_note as "reviewNote", o.risk_flags as "riskFlags", o.updated_at as "updatedAt",
        (select count(*)::int from opportunity_applications a where a.opportunity_id = o.id and a.channel = 'peza' and a.status <> 'withdrawn') as applications,
        (select count(*)::int from opportunity_applications a where a.opportunity_id = o.id and a.status = 'submitted') as "newApplications"
      ${FROM} where o.employer_id = ${input.employerId} and o.status <> 'removed' order by o.updated_at desc`);
  }),

  listing: protectedProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    await ownedListing(ctx.db, input.id, ctx.user.id, ctx.user.role === "admin");
    return one<Record<string, unknown>>(ctx.db, sql`select id, slug, department, title, category, summary, description, requirements, qualifications, education_level as "educationLevel", experience_level as "experienceLevel",
      no_experience_ok as "noExperienceOk", employment_type as "employmentType", work_mode as "workMode", province, town, nationwide, international, salary_min as "salaryMin", salary_max as "salaryMax",
      salary_period as "salaryPeriod", compensation, funding_type as "fundingType", cost_type as "costType", cost_note as "costNote", how_to_apply as "howToApply", apply_url as "applyUrl", apply_email as "applyEmail",
      apply_phone as "applyPhone", apply_on_peza as "applyOnPeza", deadline::text as deadline, source_url as "sourceUrl", source_name as "sourceName", status, employer_id as "employerId", review_note as "reviewNote", risk_flags as "riskFlags"
      from opportunities where id = ${input.id}`);
  }),

  saveListing: protectedProcedure.input(z.object({ id: z.number().int().optional(), employerId: z.number().int(), listing: listingInput, submit: z.boolean().default(true) })).mutation(async ({ ctx, input }) => {
    await limit(ctx.db, `post:${ctx.user.id}`, 30, 24 * 60 * 60_000, "You've posted a lot today. Try again tomorrow.");
    const e = await ownedEmployer(ctx.db, input.employerId, ctx.user.id);
    if (input.id) {
      const o = await ownedListing(ctx.db, input.id, ctx.user.id);
      if (o.employerId !== e.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Listing belongs to a different employer" });
    }
    return ctx.db.transaction((tx) => saveListing(tx, input.listing, {
      userId: ctx.user.id, employer: { id: e.id, name: e.name, kind: e.kind, verified: e.status === "verified" }, organisationName: e.name, employerKind: e.kind, sourceType: "employer",
    }, { id: input.id, submit: input.submit }));
  }),

  /** Pause, resume, close or renew. Resuming a listing that was never approved sends it to review. */
  setListingStatus: protectedProcedure.input(z.object({ id: z.number().int(), action: z.enum(["pause", "resume", "close", "renew", "delete_draft"]), deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })).mutation(async ({ ctx, input }) => {
    const o = await ownedListing(ctx.db, input.id, ctx.user.id);
    if (o.employerStatus === "suspended") throw new TRPCError({ code: "FORBIDDEN", message: "This employer account is suspended" });
    const was = await one<{ publishedAt: Date | null; verified: boolean }>(ctx.db, sql`select o.published_at as "publishedAt", coalesce(e.verification_status = 'verified', false) as verified ${FROM} where o.id = ${input.id}`);
    const today = new Date().toISOString().slice(0, 10);
    let next: string;
    switch (input.action) {
      case "pause": if (o.status !== "published") throw new TRPCError({ code: "BAD_REQUEST", message: "Only live listings can be paused" }); next = "paused"; break;
      case "resume": if (o.status !== "paused") throw new TRPCError({ code: "BAD_REQUEST", message: "Only paused listings can be resumed" }); next = was?.publishedAt ? "published" : "pending_review"; break;
      case "close": if (!["published", "paused", "pending_review"].includes(o.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "This listing isn't open" }); next = "closed"; break;
      case "renew":
        if (!["closed", "expired", "published", "paused"].includes(o.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "Only closed or expired listings can be renewed" });
        if (!input.deadline || input.deadline < today) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a new closing date in the future" });
        // A renewal from a verified employer goes straight back up; otherwise a person looks again.
        next = was?.verified ? "published" : "pending_review"; break;
      case "delete_draft":
        if (o.status !== "draft") throw new TRPCError({ code: "BAD_REQUEST", message: "Only drafts can be deleted. Close the listing instead." });
        await ctx.db.execute(sql`delete from opportunities where id = ${input.id}`);
        return { status: "deleted" };
    }
    await ctx.db.execute(sql`update opportunities set status = ${next}, updated_at = now(),
      deadline = case when ${input.action} = 'renew' then ${input.deadline ?? null}::date else deadline end,
      expires_at = case when ${input.action} = 'renew' then (${input.deadline ?? null}::date + interval '1 day') else expires_at end,
      published_at = case when ${next} = 'published' and ${input.action} = 'renew' then now() else published_at end where id = ${input.id}`);
    await logReview(ctx.db, input.id, ctx.user.id, input.action, null, { status: next });
    return { status: next };
  }),

  // ── Applicants ────────────────────────────────────────────────────────────
  applicants: protectedProcedure.input(z.object({ opportunityId: z.number().int() })).query(async ({ ctx, input }) => {
    await ownedListing(ctx.db, input.opportunityId, ctx.user.id, ctx.user.role === "admin");
    // Only people who applied THROUGH PEZA, and only what they chose to send (their CV snapshot + letter).
    return rows<{ id: number; status: string; statusSource: string; employerNote: string | null; interviewAt: Date | null; submittedAt: Date | null; coverLetter: string | null; cv: unknown; name: string | null }>(ctx.db, sql`
      select a.id, a.status, a.status_source as "statusSource", a.employer_note as "employerNote", a.interview_at as "interviewAt", a.submitted_at as "submittedAt", a.cover_letter as "coverLetter", a.cv_snapshot as cv,
        coalesce(a.cv_snapshot->'personal'->>'fullName', p.name) as name
      from opportunity_applications a join profiles p on p.id = a.user_id
      where a.opportunity_id = ${input.opportunityId} and a.channel = 'peza' and a.status not in ('draft','ready','withdrawn') order by a.submitted_at desc`);
  }),

  updateApplicant: protectedProcedure.input(z.object({ applicationId: z.number().int(), status: z.enum(EMPLOYER_SET_STATUSES), note: z.string().trim().max(1000).optional(), interviewAt: z.string().datetime({ offset: true }).optional() })).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const a = await one<{ id: number; userId: string; opportunityId: number; status: string; channel: string; title: string; org: string }>(tx, sql`
        select a.id, a.user_id as "userId", a.opportunity_id as "opportunityId", a.status, a.channel, o.title, o.organisation_name as org
        from opportunity_applications a join opportunities o on o.id = a.opportunity_id where a.id = ${input.applicationId} for update of a`);
      if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Application not found" });
      await ownedListing(tx, a.opportunityId, ctx.user.id);
      if (a.channel !== "peza") throw new TRPCError({ code: "BAD_REQUEST", message: "This application wasn't sent through PEZA" });
      if (a.status === "withdrawn") throw new TRPCError({ code: "CONFLICT", message: "The applicant withdrew this application" });
      if (input.status === "interview" && !input.interviewAt) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick an interview date and time" });
      await tx.execute(sql`update opportunity_applications set status = ${input.status}, status_source = 'employer', employer_note = ${input.note ?? null},
        interview_at = ${input.interviewAt ?? null}::timestamptz, updated_at = now() where id = ${a.id}`);
      await tx.execute(sql`insert into application_events (application_id, status, source, note, actor_id) values (${a.id}, ${input.status}, 'employer', ${input.note ?? null}, ${ctx.user.id})`);
      const label = APPLICATION_STATUSES[input.status].label;
      const when = input.interviewAt ? ` on ${new Date(input.interviewAt).toLocaleString("en-GB", { timeZone: "Africa/Lusaka", dateStyle: "medium", timeStyle: "short" })}` : "";
      await notify(tx, a.userId, `${a.org}: ${label}`, `Your application for "${a.title}" is now: ${label}${when}.${input.note ? ` Message: ${input.note}` : ""}`);
      return { ok: true };
    });
  }),

  analytics: protectedProcedure.input(z.object({ employerId: z.number().int() })).query(async ({ ctx, input }) => {
    await ownedEmployer(ctx.db, input.employerId, ctx.user.id, ctx.user.role === "admin");
    const [totals] = await rows<{ live: number; views: number; applications: number; interviews: number; offers: number; expiringSoon: number }>(ctx.db, sql`
      select count(*) filter (where o.status = 'published')::int as live, coalesce(sum(o.views), 0)::int as views,
        (select count(*)::int from opportunity_applications a join opportunities x on x.id = a.opportunity_id where x.employer_id = ${input.employerId} and a.channel = 'peza' and a.status not in ('draft','ready')) as applications,
        (select count(*)::int from opportunity_applications a join opportunities x on x.id = a.opportunity_id where x.employer_id = ${input.employerId} and a.status = 'interview' and a.status_source = 'employer') as interviews,
        (select count(*)::int from opportunity_applications a join opportunities x on x.id = a.opportunity_id where x.employer_id = ${input.employerId} and a.status = 'offered' and a.status_source = 'employer') as offers,
        count(*) filter (where o.status = 'published' and o.deadline between current_date and current_date + 7)::int as "expiringSoon"
      from opportunities o where o.employer_id = ${input.employerId}`);
    return totals;
  }),

  // ── Finding candidates (consent only) ─────────────────────────────────────
  /** Verified employers can search people who OPTED IN to be found. No phone numbers or emails are shown. */
  candidates: protectedProcedure.input(z.object({ employerId: z.number().int(), q: z.string().trim().max(80).optional(), province: z.enum(PROVINCE_KEYS).optional(), education: z.enum(EDUCATION_KEYS).optional() })).query(async ({ ctx, input }) => {
    const e = await ownedEmployer(ctx.db, input.employerId, ctx.user.id);
    if (e.status !== "verified") throw new TRPCError({ code: "FORBIDDEN", message: "Candidate search is for verified employers" });
    await limit(ctx.db, `cand:${ctx.user.id}`, 60, 60 * 60_000);
    const conds = [sql`s.visible_to_employers`];
    if (input.province) conds.push(sql`s.province = ${input.province}`);
    if (input.education) conds.push(sql`s.education_level = ${input.education}`);
    if (input.q) conds.push(sql`(s.headline ilike ${likeEscape(input.q)} or s.skills::text ilike ${likeEscape(input.q)})`);
    return rows<{ userId: string; firstName: string; headline: string | null; province: string | null; town: string | null; educationLevel: string | null; experienceLevel: string | null; skills: string[] }>(ctx.db, sql`
      select s.user_id as "userId", split_part(coalesce(p.name, 'PEZA member'), ' ', 1) as "firstName", s.headline, s.province, s.town, s.education_level as "educationLevel", s.experience_level as "experienceLevel", s.skills
      from seeker_profiles s join profiles p on p.id = s.user_id where ${sql.join(conds, sql` and `)} order by s.updated_at desc limit 50`);
  }),
  invite: protectedProcedure.input(z.object({ employerId: z.number().int(), userId: z.string().uuid(), opportunityId: z.number().int(), message: z.string().trim().min(10).max(600) })).mutation(async ({ ctx, input }) => {
    const e = await ownedEmployer(ctx.db, input.employerId, ctx.user.id);
    if (e.status !== "verified") throw new TRPCError({ code: "FORBIDDEN", message: "Only verified employers can invite candidates" });
    await limit(ctx.db, `invite:${ctx.user.id}`, 30, 24 * 60 * 60_000);
    const ok = await one<{ slug: string; title: string }>(ctx.db, sql`select o.slug, o.title from opportunities o where o.id = ${input.opportunityId} and o.employer_id = ${e.id} and o.status = 'published'`);
    const visible = await one<{ n: number }>(ctx.db, sql`select count(*)::int as n from seeker_profiles where user_id = ${input.userId} and visible_to_employers`);
    if (!ok || !visible?.n) throw new TRPCError({ code: "BAD_REQUEST", message: "That person or listing isn't available" });
    await notify(ctx.db, input.userId, `${e.name} invited you to apply`, `${input.message}\n\nOpportunity: ${ok.title} (/opportunities/o/${ok.slug}). PEZA never asks you to pay to apply.`);
    return { ok: true };
  }),
});
