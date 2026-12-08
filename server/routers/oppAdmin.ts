import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { router, protectedProcedure } from "../trpc.js";
import { rows, one, likeEscape } from "../lib/sql.js";
import { privateDocUrl } from "../lib/storage.js";
import { listingInput, saveListing, logReview, notify } from "../lib/opportunities.js";
import { runMaintenance, expireListings, checkLinks, sendAlerts, closingSoonReminders } from "../lib/opportunityAutomation.js";
import { OPP_STATUSES, DEPARTMENT_KEYS, EMPLOYER_STATUSES } from "../../shared/opportunities.js";
import { schema } from "../../db/index.js";

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Admin account required" });
  return next();
});
const audit = (db: { insert: typeof import("../../db/index.js").db.insert }, actorId: string, action: string, targetType: string, targetId: string, detail: Record<string, unknown> = {}) =>
  db.insert(schema.adminAuditLog).values({ actorId, action, targetType, targetId, detail });

export const oppAdminRouter = router({
  /** Numbers for the Opportunities dashboard. Outcomes count ONLY employer-reported statuses. */
  overview: adminProcedure.query(async ({ ctx }) => {
    const [k] = await rows<Record<string, number>>(ctx.db, sql`select
      (select count(*)::int from profiles) as "users",
      (select count(*)::int from seeker_profiles) as "seekers",
      (select count(distinct user_id)::int from opportunity_applications) as "applicants",
      (select count(*)::int from employers where verification_status <> 'suspended') as "employers",
      (select count(*)::int from employers where verification_status = 'verified') as "verifiedEmployers",
      (select count(*)::int from employers where verification_status = 'pending') as "pendingEmployers",
      (select count(*)::int from opportunities where status = 'published') as "live",
      (select count(*)::int from opportunities where status = 'pending_review') as "pending",
      (select count(*)::int from opportunities where status = 'expired') as "expired",
      (select count(*)::int from opportunity_reports where status in ('open','investigating')) as "openReports",
      (select count(*)::int from opportunity_applications where status not in ('draft','ready')) as "applications",
      (select count(*)::int from opportunity_applications where channel = 'peza' and status not in ('draft','ready','withdrawn')) as "pezaApplications",
      (select count(*)::int from opportunity_applications where status = 'interview' and status_source = 'employer') as "interviewsReported",
      (select count(*)::int from opportunity_applications where status = 'offered' and status_source = 'employer') as "offersReported",
      (select count(*)::int from opportunities where status = 'published' and link_status = 'broken') as "brokenLinks",
      (select count(*)::int from opportunities where status = 'published' and deadline between current_date and current_date + 7) as "expiringSoon",
      (select count(*)::int from automation_runs where status = 'failed' and started_at > now() - interval '7 days') as "automationFailures",
      (select count(*)::int from saved_opportunities s join opportunities o on o.id = s.opportunity_id where o.department = 'learning') as "learningSaves"`);
    const [byDept, byProvince, byCategory, byEducation, notices, repeatOffenders] = await Promise.all([
      rows<{ department: string; n: number }>(ctx.db, sql`select department, count(*)::int as n from opportunities where status = 'published' group by department`),
      rows<{ province: string; live: number; seekers: number }>(ctx.db, sql`
        select p.province, coalesce(l.n, 0)::int as live, coalesce(s.n, 0)::int as seekers from (select unnest(${sql.raw(`array['Lusaka','Copperbelt','Central','Southern','Eastern','Northern','Muchinga','Luapula','North-Western','Western']`)}) as province) p
        left join (select province, count(*) as n from opportunities where status = 'published' group by province) l on l.province = p.province
        left join (select province, count(*) as n from seeker_profiles group by province) s on s.province = p.province order by live asc`),
      rows<{ department: string; category: string; live: number; views: number }>(ctx.db, sql`select department, category, count(*) filter (where status = 'published')::int as live, coalesce(sum(views), 0)::int as views from opportunities group by department, category order by views desc limit 25`),
      rows<{ level: string; n: number }>(ctx.db, sql`select coalesce(education_level, 'not stated') as level, count(*)::int as n from opportunities where status = 'published' group by 1 order by n desc`),
      rows<{ channel: string; n: number }>(ctx.db, sql`select channel, count(*)::int as n from opportunity_notices where created_at > now() - interval '30 days' group by channel`),
      rows<{ id: number; name: string; reports: number; status: string }>(ctx.db, sql`select e.id, e.name, count(r.id)::int as reports, e.verification_status as status from opportunity_reports r join opportunities o on o.id = r.opportunity_id join employers e on e.id = o.employer_id
        where r.created_at > now() - interval '90 days' group by e.id having count(r.id) >= 2 order by reports desc limit 10`),
    ]);
    return { k, byDept, byProvince, byCategory, byEducation, notices, repeatOffenders };
  }),

  badges: adminProcedure.query(async ({ ctx }) => (await one<{ listings: number; employers: number; reports: number }>(ctx.db, sql`select
    (select count(*)::int from opportunities where status = 'pending_review') as listings,
    (select count(*)::int from employers where verification_status = 'pending') as employers,
    (select count(*)::int from opportunity_reports where status in ('open','investigating')) as reports`))!),

  // ── Listing moderation ────────────────────────────────────────────────────
  listings: adminProcedure.input(z.object({ status: z.enum([...OPP_STATUSES, "all", "flagged", "broken"]).default("pending_review"), department: z.enum(DEPARTMENT_KEYS).optional(), q: z.string().trim().max(100).optional(), limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).default(0) })).query(async ({ ctx, input }) => {
    const c = [sql`true`];
    if (input.status === "flagged") c.push(sql`o.risk_score > 0 and o.status in ('pending_review','published')`);
    else if (input.status === "broken") c.push(sql`o.link_status = 'broken' and o.status = 'published'`);
    else if (input.status !== "all") c.push(sql`o.status = ${input.status}`);
    if (input.department) c.push(sql`o.department = ${input.department}`);
    if (input.q) c.push(sql`(o.title ilike ${likeEscape(input.q)} or o.organisation_name ilike ${likeEscape(input.q)})`);
    const list = await rows<{ id: number; slug: string; title: string; department: string; category: string; organisationName: string; status: string; verification: string; riskScore: number; riskFlags: { code: string; severity: string; message: string }[];
      sourceType: string; employerStatus: string | null; linkStatus: string | null; deadline: string | null; createdAt: Date; reports: number; duplicateOf: number | null; total: number }>(ctx.db, sql`
      select o.id, o.slug, o.title, o.department, o.category, o.organisation_name as "organisationName", o.status, o.verification, o.risk_score as "riskScore", o.risk_flags as "riskFlags",
        o.source_type as "sourceType", e.verification_status as "employerStatus", o.link_status as "linkStatus", o.deadline::text as deadline, o.created_at as "createdAt", o.duplicate_of as "duplicateOf",
        (select count(*)::int from opportunity_reports r where r.opportunity_id = o.id and r.status in ('open','investigating')) as reports, count(*) over()::int as total
      from opportunities o left join employers e on e.id = o.employer_id where ${sql.join(c, sql` and `)}
      order by o.risk_score desc, o.created_at asc limit ${input.limit} offset ${input.offset}`);
    return { items: list, total: list[0]?.total ?? 0 };
  }),

  listing: adminProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    const o = await one<Record<string, unknown> & { employerId: number | null; dedupeKey: string | null }>(ctx.db, sql`select o.*, o.deadline::text as deadline, o.employer_id as "employerId", o.dedupe_key as "dedupeKey",
      e.name as "employerName", e.verification_status as "employerStatus", p.name as "posterName", p.email as "posterEmail", p.phone as "posterPhone"
      from opportunities o left join employers e on e.id = o.employer_id left join profiles p on p.id = o.posted_by where o.id = ${input.id}`);
    if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
    const { search: _s, ...listing } = o as Record<string, unknown>;
    const [history, reports, similar] = await Promise.all([
      rows<{ action: string; note: string | null; detail: unknown; createdAt: Date; actor: string | null }>(ctx.db, sql`select r.action, r.note, r.detail, r.created_at as "createdAt", coalesce(p.name, case when r.actor_id is null then 'Automation' end) as actor
        from opportunity_reviews r left join profiles p on p.id = r.actor_id where r.opportunity_id = ${input.id} order by r.created_at desc limit 100`),
      rows<{ id: number; reason: string; details: string | null; status: string; createdAt: Date }>(ctx.db, sql`select id, reason, details, status, created_at as "createdAt" from opportunity_reports where opportunity_id = ${input.id} order by created_at desc`),
      o.dedupeKey ? rows<{ id: number; slug: string; title: string; status: string; organisationName: string }>(ctx.db, sql`select id, slug, title, status, organisation_name as "organisationName" from opportunities where dedupe_key = ${o.dedupeKey} and id <> ${input.id} order by id desc limit 5`) : [],
    ]);
    return { listing, history, reports, similar };
  }),

  /**
   * A person's decision. Approving publishes. "source_checked" records that the
   * admin confirmed the listing at its original source, and says what they checked.
   */
  review: adminProcedure.input(z.object({ id: z.number().int(), decision: z.enum(["approve", "reject", "remove", "pause"]), sourceChecked: z.boolean().default(false), note: z.string().trim().max(1000).optional() })).mutation(async ({ ctx, input }) => {
    if ((input.decision === "reject" || input.decision === "remove") && (!input.note || input.note.length < 3)) throw new TRPCError({ code: "BAD_REQUEST", message: "Give a reason: the poster will see it" });
    if (input.sourceChecked && (!input.note || input.note.length < 10)) throw new TRPCError({ code: "BAD_REQUEST", message: "Say how you checked the source (e.g. 'Matches vacancy on employer's website, 3 Dec')" });
    return ctx.db.transaction(async (tx) => {
      const o = await one<{ status: string; title: string; postedBy: string | null; ownerId: string | null; employerVerified: boolean; deadline: string | null }>(tx, sql`
        select o.status, o.title, o.posted_by as "postedBy", e.owner_id as "ownerId", coalesce(e.verification_status = 'verified', false) as "employerVerified", o.deadline::text as deadline
        from opportunities o left join employers e on e.id = o.employer_id where o.id = ${input.id} for update of o`);
      if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
      if (input.decision === "approve" && o.deadline && o.deadline < new Date().toISOString().slice(0, 10)) throw new TRPCError({ code: "BAD_REQUEST", message: "The deadline has passed. Ask the poster to renew it with a new date." });
      const status = { approve: "published", reject: "rejected", remove: "removed", pause: "paused" }[input.decision];
      const verification = o.employerVerified ? "employer_verified" : input.sourceChecked ? "source_checked" : "unverified";
      await tx.execute(sql`update opportunities set status = ${status}, review_note = ${input.note ?? null}, reviewed_by = ${ctx.user.id}, reviewed_at = now(), updated_at = now(),
        verification = case when ${input.decision} = 'approve' then ${verification} else verification end,
        last_checked_at = case when ${input.sourceChecked} then now() else last_checked_at end,
        published_at = case when ${status} = 'published' then coalesce(published_at, now()) else published_at end where id = ${input.id}`);
      await logReview(tx, input.id, ctx.user.id, input.decision, input.note, { sourceChecked: input.sourceChecked });
      await audit(tx, ctx.user.id, `opportunity.${input.decision}`, "opportunity", String(input.id), { title: o.title });
      const who = o.ownerId ?? o.postedBy;
      if (who && who !== ctx.user.id) {
        const msg = { approve: `"${o.title}" is now live on PEZA.`, reject: `"${o.title}" wasn't approved. Reason: ${input.note}`, remove: `"${o.title}" was removed. Reason: ${input.note}`, pause: `"${o.title}" was paused by PEZA.${input.note ? ` Note: ${input.note}` : ""}` }[input.decision];
        await notify(tx, who, "Listing update", msg);
      }
      return { status };
    });
  }),

  /** Fix wrong details. Keeps the listing's status; the change is logged. */
  edit: adminProcedure.input(z.object({ id: z.number().int(), listing: listingInput })).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const o = await one<{ status: string; employerId: number | null; org: string; kind: string | null; verified: boolean; eName: string | null }>(tx, sql`select o.status, o.employer_id as "employerId", o.organisation_name as org, e.kind,
        coalesce(e.verification_status = 'verified', false) as verified, e.name as "eName" from opportunities o left join employers e on e.id = o.employer_id where o.id = ${input.id}`);
      if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
      const r = await saveListing(tx, input.listing, { userId: ctx.user.id, employer: o.employerId ? { id: o.employerId, name: o.eName!, kind: o.kind ?? "company", verified: o.verified } : null, organisationName: o.org, employerKind: o.kind ?? "company", sourceType: "admin" }, { id: input.id, submit: false });
      await tx.execute(sql`update opportunities set status = ${o.status} where id = ${input.id}`); // an admin edit never changes the status by itself
      await logReview(tx, input.id, ctx.user.id, "admin_edit");
      return { ...r, status: o.status };
    });
  }),

  /** Admin adds a listing they collected from a permitted source. Goes to the queue like everything else. */
  create: adminProcedure.input(z.object({ listing: listingInput, organisationName: z.string().trim().min(2).max(140), sourceId: z.number().int().optional() })).mutation(async ({ ctx, input }) => {
    if (!input.listing.sourceUrl) throw new TRPCError({ code: "BAD_REQUEST", message: "Add the source link so others can check it" });
    return ctx.db.transaction((tx) => saveListing(tx, input.listing, { userId: ctx.user.id, employer: null, organisationName: input.organisationName, employerKind: "company", sourceType: "admin", sourceId: input.sourceId ?? null, forceReview: true }, { submit: true }));
  }),

  /** Bulk import from an APPROVED source (partner feed, licensed API export). Everything lands in the review queue. */
  import: adminProcedure.input(z.object({ sourceId: z.number().int(), items: z.array(z.object({ organisationName: z.string().trim().min(2).max(140), listing: z.unknown() })).min(1).max(200) })).mutation(async ({ ctx, input }) => {
    const src = await one<{ id: number; name: string; approved: boolean; active: boolean; kind: string }>(ctx.db, sql`select id, name, approved, active, kind from opportunity_sources where id = ${input.sourceId}`);
    if (!src?.approved || !src.active) throw new TRPCError({ code: "BAD_REQUEST", message: "Approve this source (and record its terms of use) before importing from it" });
    const results: { index: number; ok: boolean; id?: number; error?: string; flags?: number }[] = [];
    for (const [i, item] of input.items.entries()) {
      const parsed = listingInput.safeParse(item.listing);
      if (!parsed.success) { results.push({ index: i, ok: false, error: parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).slice(0, 3).join("; ") }); continue; }
      const r = await ctx.db.transaction((tx) => saveListing(tx, { ...parsed.data, sourceName: parsed.data.sourceName ?? src.name }, { userId: ctx.user.id, employer: null, organisationName: item.organisationName, employerKind: "company", sourceType: src.kind === "partner" ? "partner" : "feed", sourceId: src.id, forceReview: true }, { submit: true }));
      results.push({ index: i, ok: true, id: r.id, flags: r.flags.length });
    }
    await ctx.db.execute(sql`update opportunity_sources set last_run_at = now() where id = ${src.id}`);
    await ctx.db.execute(sql`insert into automation_runs (job, status, stats, finished_at) values ('import', 'ok', ${JSON.stringify({ source: src.name, received: input.items.length, queued: results.filter((r) => r.ok).length, invalid: results.filter((r) => !r.ok).length })}::jsonb, now())`);
    return { results };
  }),

  // ── Employers ─────────────────────────────────────────────────────────────
  employers: adminProcedure.input(z.object({ status: z.enum([...EMPLOYER_STATUSES, "all"]).default("pending"), q: z.string().trim().max(100).optional() })).query(({ ctx, input }) => rows<{
    id: number; slug: string; name: string; kind: string; status: string; town: string | null; province: string | null; website: string | null; email: string | null; phone: string | null; createdAt: Date; ownerName: string | null; ownerEmail: string | null; live: number; reports: number }>(ctx.db, sql`
    select e.id, e.slug, e.name, e.kind, e.verification_status as status, e.town, e.province, e.website, e.email, e.phone, e.created_at as "createdAt", p.name as "ownerName", p.email as "ownerEmail",
      (select count(*)::int from opportunities o where o.employer_id = e.id and o.status = 'published') as live,
      (select count(*)::int from opportunity_reports r join opportunities o on o.id = r.opportunity_id where o.employer_id = e.id) as reports
    from employers e join profiles p on p.id = e.owner_id
    where (${input.status} = 'all' or e.verification_status = ${input.status}) ${input.q ? sql`and (e.name ilike ${likeEscape(input.q)} or p.email ilike ${likeEscape(input.q)})` : sql``}
    order by e.updated_at desc limit 200`)),

  employerDetail: adminProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    const e = await one<Record<string, unknown>>(ctx.db, sql`select e.*, p.name as "ownerName", p.email as "ownerEmail", p.phone as "ownerPhone" from employers e join profiles p on p.id = e.owner_id where e.id = ${input.id}`);
    if (!e) throw new TRPCError({ code: "NOT_FOUND", message: "Employer not found" });
    const submissions = await rows<{ id: number; registrationNumber: string | null; tpin: string | null; contactName: string; contactRole: string; contactPhone: string; contactEmail: string | null; authorityStatement: string; documents: number; status: string; reviewNote: string | null; createdAt: Date }>(ctx.db, sql`
      select id, registration_number as "registrationNumber", tpin, contact_name as "contactName", contact_role as "contactRole", contact_phone as "contactPhone", contact_email as "contactEmail",
        authority_statement as "authorityStatement", jsonb_array_length(evidence_urls)::int as documents, status, review_note as "reviewNote", created_at as "createdAt"
      from employer_verifications where employer_id = ${input.id} order by created_at desc`);
    return { employer: e, submissions };
  }),

  /** A 10-minute link to one uploaded document. Every view is audited. */
  documentUrl: adminProcedure.input(z.object({ verificationId: z.number().int(), index: z.number().int().min(0).max(2) })).mutation(async ({ ctx, input }) => {
    const v = await one<{ paths: string[] }>(ctx.db, sql`select evidence_urls as paths from employer_verifications where id = ${input.verificationId}`);
    const path = v?.paths?.[input.index];
    if (!path) throw new TRPCError({ code: "NOT_FOUND", message: "Document not found" });
    await audit(ctx.db, ctx.user.id, "employer.document_viewed", "employer_verification", String(input.verificationId), { index: input.index });
    return { url: await privateDocUrl(path) };
  }),

  reviewEmployer: adminProcedure.input(z.object({ id: z.number().int(), decision: z.enum(["verify", "reject", "suspend", "reinstate"]), note: z.string().trim().max(1000).optional() })).mutation(async ({ ctx, input }) => {
    if (input.decision !== "verify" && (!input.note || input.note.length < 3)) throw new TRPCError({ code: "BAD_REQUEST", message: "Give a reason: the employer will see it" });
    return ctx.db.transaction(async (tx) => {
      const e = await one<{ name: string; ownerId: string; status: string }>(tx, sql`select name, owner_id as "ownerId", verification_status as status from employers where id = ${input.id} for update`);
      if (!e) throw new TRPCError({ code: "NOT_FOUND", message: "Employer not found" });
      const to = { verify: "verified", reject: "rejected", suspend: "suspended", reinstate: "unverified" }[input.decision];
      if (input.decision === "reinstate" && e.status !== "suspended") throw new TRPCError({ code: "BAD_REQUEST", message: "Only suspended employers can be reinstated" });
      await tx.execute(sql`update employers set verification_status = ${to}, status_note = ${input.note ?? null}, verified_at = case when ${to} = 'verified' then now() else null end,
        verified_by = case when ${to} = 'verified' then ${ctx.user.id}::uuid else null end, updated_at = now() where id = ${input.id}`);
      await tx.execute(sql`update employer_verifications set status = ${input.decision === "verify" ? "approved" : "rejected"}, review_note = ${input.note ?? null}, reviewed_by = ${ctx.user.id}, reviewed_at = now()
        where employer_id = ${input.id} and status = 'pending'`);
      if (to === "verified") await tx.execute(sql`update opportunities set verification = 'employer_verified' where employer_id = ${input.id} and status in ('published','pending_review','paused')`);
      else await tx.execute(sql`update opportunities set verification = case when verification = 'employer_verified' then 'unverified' else verification end where employer_id = ${input.id}`);
      if (to === "suspended") {
        const paused = await rows<{ id: number }>(tx, sql`update opportunities set status = 'paused', review_note = 'Employer suspended by PEZA', updated_at = now() where employer_id = ${input.id} and status in ('published','pending_review') returning id`);
        for (const p of paused) await logReview(tx, p.id, ctx.user.id, "paused_employer_suspended", input.note);
      }
      await audit(tx, ctx.user.id, `employer.${input.decision}`, "employer", String(input.id), { name: e.name, note: input.note });
      const msg = { verify: `${e.name} is now a verified employer on PEZA.`, reject: `We couldn't verify ${e.name}. Reason: ${input.note}`, suspend: `${e.name} has been suspended. Reason: ${input.note}`, reinstate: `${e.name} has been reinstated. You can submit verification again.` }[input.decision];
      await notify(tx, e.ownerId, "Employer account update", msg);
      return { status: to };
    });
  }),

  // ── Reports ───────────────────────────────────────────────────────────────
  reports: adminProcedure.input(z.object({ status: z.enum(["open", "investigating", "resolved", "dismissed", "active", "all"]).default("active") })).query(({ ctx, input }) => rows<{
    id: number; reason: string; details: string | null; status: string; resolution: string | null; createdAt: Date; opportunityId: number; slug: string; title: string; organisationName: string; oppStatus: string; reporter: string | null; sameListing: number }>(ctx.db, sql`
    select r.id, r.reason, r.details, r.status, r.resolution, r.created_at as "createdAt", o.id as "opportunityId", o.slug, o.title, o.organisation_name as "organisationName", o.status as "oppStatus",
      coalesce(p.name, case when r.reporter_id is null then 'Anonymous' end) as reporter, (select count(*)::int from opportunity_reports x where x.opportunity_id = o.id) as "sameListing"
    from opportunity_reports r join opportunities o on o.id = r.opportunity_id left join profiles p on p.id = r.reporter_id
    where ${input.status === "active" ? sql`r.status in ('open','investigating')` : input.status === "all" ? sql`true` : sql`r.status = ${input.status}`}
    order by r.created_at desc limit 200`)),

  handleReport: adminProcedure.input(z.object({ id: z.number().int(), action: z.enum(["investigate", "resolve", "dismiss"]), resolution: z.string().trim().max(1000).optional(), removeListing: z.boolean().default(false) })).mutation(async ({ ctx, input }) => {
    if (input.action !== "investigate" && (!input.resolution || input.resolution.length < 3)) throw new TRPCError({ code: "BAD_REQUEST", message: "Write what you found" });
    return ctx.db.transaction(async (tx) => {
      const r = await one<{ opportunityId: number }>(tx, sql`select opportunity_id as "opportunityId" from opportunity_reports where id = ${input.id} for update`);
      if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Report not found" });
      const status = { investigate: "investigating", resolve: "resolved", dismiss: "dismissed" }[input.action];
      await tx.execute(sql`update opportunity_reports set status = ${status}, resolution = ${input.resolution ?? null}, handled_by = ${ctx.user.id}, handled_at = now() where id = ${input.id}`);
      if (input.removeListing && input.action === "resolve") {
        await tx.execute(sql`update opportunities set status = 'removed', review_note = ${input.resolution ?? null}, reviewed_by = ${ctx.user.id}, reviewed_at = now(), updated_at = now() where id = ${r.opportunityId}`);
        await tx.execute(sql`update opportunity_reports set status = 'resolved', resolution = coalesce(resolution, ${input.resolution ?? null}), handled_by = ${ctx.user.id}, handled_at = now() where opportunity_id = ${r.opportunityId} and status in ('open','investigating')`);
        await logReview(tx, r.opportunityId, ctx.user.id, "removed_after_report", input.resolution);
      } else await logReview(tx, r.opportunityId, ctx.user.id, `report_${input.action}`, input.resolution);
      await audit(tx, ctx.user.id, `report.${input.action}`, "opportunity_report", String(input.id), { removeListing: input.removeListing });
      return { status };
    });
  }),

  // ── Sources & automation ──────────────────────────────────────────────────
  sources: adminProcedure.query(({ ctx }) => rows<{ id: number; name: string; kind: string; url: string | null; termsNote: string | null; approved: boolean; active: boolean; lastRunAt: Date | null; listings: number }>(ctx.db, sql`
    select s.id, s.name, s.kind, s.url, s.terms_note as "termsNote", s.approved, s.active, s.last_run_at as "lastRunAt", (select count(*)::int from opportunities o where o.source_id = s.id) as listings
    from opportunity_sources s order by s.created_at desc`)),
  saveSource: adminProcedure.input(z.object({ id: z.number().int().optional(), name: z.string().trim().min(2).max(140), kind: z.enum(["manual", "partner", "feed", "api"]), url: z.string().trim().url().max(500).optional().or(z.literal("").transform(() => undefined)),
    termsNote: z.string().trim().max(1000).optional(), approved: z.boolean(), active: z.boolean() })).mutation(async ({ ctx, input }) => {
    if (input.approved && (!input.termsNote || input.termsNote.length < 10)) throw new TRPCError({ code: "BAD_REQUEST", message: "Record how PEZA is allowed to use this source (licence, partnership, public terms) before approving it" });
    if (input.id) await ctx.db.execute(sql`update opportunity_sources set name = ${input.name}, kind = ${input.kind}, url = ${input.url ?? null}, terms_note = ${input.termsNote ?? null}, approved = ${input.approved},
      approved_by = case when ${input.approved} then ${ctx.user.id}::uuid else null end, active = ${input.active} where id = ${input.id}`);
    else await ctx.db.execute(sql`insert into opportunity_sources (name, kind, url, terms_note, approved, approved_by, active) values (${input.name}, ${input.kind}, ${input.url ?? null}, ${input.termsNote ?? null}, ${input.approved}, ${input.approved ? ctx.user.id : null}, ${input.active})`);
    await audit(ctx.db, ctx.user.id, "opportunity_source.saved", "opportunity_source", String(input.id ?? "new"), { name: input.name, approved: input.approved });
    return { ok: true };
  }),
  runs: adminProcedure.query(({ ctx }) => rows<{ id: number; job: string; status: string; stats: Record<string, unknown>; error: string | null; startedAt: Date; finishedAt: Date | null }>(ctx.db, sql`
    select id, job, status, stats, error, started_at as "startedAt", finished_at as "finishedAt" from automation_runs order by started_at desc limit 100`)),
  runJob: adminProcedure.input(z.object({ job: z.enum(["all", "expire", "links", "alerts", "closing_soon"]) })).mutation(async ({ ctx, input }) => {
    await audit(ctx.db, ctx.user.id, "automation.run", "automation", input.job);
    switch (input.job) {
      case "expire": return expireListings(ctx.db);
      case "links": return checkLinks(ctx.db, { batch: 15 });
      case "alerts": return sendAlerts(ctx.db);
      case "closing_soon": return closingSoonReminders(ctx.db);
      default: return runMaintenance(ctx.db);
    }
  }),

  plans: adminProcedure.query(({ ctx }) => rows<{ id: number; code: string; name: string; description: string | null; priceNgwee: number | null; billingPeriod: string | null; features: string[]; active: boolean; sortOrder: number }>(ctx.db, sql`
    select id, code, name, description, price_ngwee as "priceNgwee", billing_period as "billingPeriod", features, active, sort_order as "sortOrder" from employer_plans order by sort_order, id`)),
  savePlan: adminProcedure.input(z.object({ id: z.number().int().optional(), code: z.string().trim().regex(/^[a-z0-9_]{2,40}$/), name: z.string().trim().min(2).max(80), description: z.string().trim().max(500).optional(),
    priceNgwee: z.number().int().min(0).optional(), billingPeriod: z.enum(["once", "month", "year"]).optional(), features: z.array(z.string().trim().min(1).max(120)).max(12).default([]), active: z.boolean(), sortOrder: z.number().int().default(0) })).mutation(async ({ ctx, input }) => {
    await ctx.db.execute(sql`insert into employer_plans (code, name, description, price_ngwee, billing_period, features, active, sort_order) values (${input.code}, ${input.name}, ${input.description ?? null}, ${input.priceNgwee ?? null}, ${input.billingPeriod ?? null}, ${JSON.stringify(input.features)}::jsonb, ${input.active}, ${input.sortOrder})
      on conflict (code) do update set name = excluded.name, description = excluded.description, price_ngwee = excluded.price_ngwee, billing_period = excluded.billing_period, features = excluded.features, active = excluded.active, sort_order = excluded.sort_order`);
    await audit(ctx.db, ctx.user.id, "employer_plan.saved", "employer_plan", input.code, { priceNgwee: input.priceNgwee ?? null });
    return { ok: true };
  }),
});
