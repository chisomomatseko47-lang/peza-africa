import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure } from "../trpc.js";
import { rows, one } from "../lib/sql.js";
import { limit } from "../lib/rateLimit.js";
import { CARD_COLS, FROM, LIVE, search, searchInput, saveListing, listingInput, ownedListing, notify, logReview, type OppCard } from "../lib/opportunities.js";
import { scoreMatch } from "../../shared/matching.js";
import { cvDataSchema, CV_TEMPLATE_KEYS } from "../../shared/cv.js";
import {
  DEPARTMENT_KEYS, EDUCATION_KEYS, EXPERIENCE_KEYS, PROVINCE_KEYS, EMPLOYMENT_TYPE_KEYS, REPORT_REASON_KEYS, SELF_STATUSES, APPLICATION_STATUSES,
} from "../../shared/opportunities.js";

type Seeker = { headline: string | null; province: string | null; town: string | null; educationLevel: string | null; experienceLevel: string | null; skills: string[]; languages: string[]; interests: string[]; visibleToEmployers: boolean; aiAssistConsent: boolean };
const SEEKER_COLS = sql`headline, province, town, education_level as "educationLevel", experience_level as "experienceLevel", skills, languages, interests, visible_to_employers as "visibleToEmployers", ai_assist_consent as "aiAssistConsent"`;

async function recommendFor(db: Parameters<typeof rows>[0], userId: string, n: number) {
  const me = await one<Seeker>(db, sql`select ${SEEKER_COLS} from seeker_profiles where user_id = ${userId}`);
  if (!me) return null;
  const pool = await rows<OppCard & { description: string; requirements: string[] }>(db, sql`select ${CARD_COLS}, o.description, o.requirements ${FROM} where ${LIVE}
    and (${me.province ?? null}::text is null or o.province = ${me.province ?? null} or o.nationwide or o.work_mode = 'remote')
    order by o.published_at desc limit 200`);
  return pool
    .map((o) => ({ o, m: scoreMatch(o, me) }))
    .filter((x) => x.m.score >= 30)
    .sort((a, b) => b.m.score - a.m.score)
    .slice(0, n)
    .map(({ o, m }) => { const { description: _d, requirements: _r, ...card } = o; return { ...card, reasons: m.reasons.slice(0, 2), gaps: m.gaps.slice(0, 2) }; });
}

export const opportunitiesRouter = router({
  // ── Discovery (no sign-in needed) ─────────────────────────────────────────
  home: publicProcedure.query(async ({ ctx }) => {
    const [counts, latest, closing, internships, learning, employers] = await Promise.all([
      rows<{ department: string; n: number }>(ctx.db, sql`select o.department, count(*)::int as n ${FROM} where ${LIVE} group by o.department`),
      rows<OppCard>(ctx.db, sql`select ${CARD_COLS} ${FROM} where ${LIVE} and o.department in ('jobs','gigs') order by o.published_at desc limit 8`),
      rows<OppCard>(ctx.db, sql`select ${CARD_COLS} ${FROM} where ${LIVE} and o.deadline is not null order by o.deadline asc limit 6`),
      rows<OppCard>(ctx.db, sql`select ${CARD_COLS} ${FROM} where ${LIVE} and o.department = 'internships' order by o.published_at desc limit 4`),
      rows<OppCard>(ctx.db, sql`select ${CARD_COLS} ${FROM} where ${LIVE} and o.department = 'learning' order by o.deadline asc nulls last, o.published_at desc limit 4`),
      rows<{ slug: string; name: string; logoUrl: string | null; kind: string; town: string | null; live: number }>(ctx.db, sql`
        select e.slug, e.name, e.logo_url as "logoUrl", e.kind, e.town, count(o.id)::int as live from employers e
        left join opportunities o on o.employer_id = e.id and ${LIVE}
        where e.verification_status = 'verified' group by e.id order by count(o.id) desc, e.verified_at desc limit 8`),
    ]);
    const recommended = ctx.user ? await recommendFor(ctx.db, ctx.user.id, 6) : null;
    return { counts: Object.fromEntries(counts.map((c) => [c.department, c.n])) as Record<string, number>, latest, closing, internships, learning, employers, recommended };
  }),

  search: publicProcedure.input(searchInput).query(({ ctx, input }) => search(ctx.db, input)),

  bySlug: publicProcedure.input(z.object({ slug: z.string().max(120) })).query(async ({ ctx, input }) => {
    const o = await one<OppCard & { description: string; requirements: string[]; qualifications: string | null; howToApply: string; applyUrl: string | null; applyEmail: string | null; applyPhone: string | null;
      costNote: string | null; sourceType: string; sourceName: string | null; sourceUrl: string | null; collectedAt: Date; lastCheckedAt: Date | null; linkStatus: string | null; status: string; views: number;
      employerId: number | null; employerName: string | null; employerKind: string | null; employerStatus: string | null; employerTown: string | null; employerWebsite: string | null; employerDescription: string | null; employerVerifiedAt: Date | null;
      postedBy: string | null; ownerId: string | null; updatedAt: Date; reviewedAt: Date | null; reportsOpen: number }>(ctx.db, sql`
      select ${CARD_COLS}, o.description, o.requirements, o.qualifications, o.how_to_apply as "howToApply", o.apply_url as "applyUrl", o.apply_email as "applyEmail", o.apply_phone as "applyPhone",
        o.cost_note as "costNote", o.source_type as "sourceType", o.source_name as "sourceName", o.source_url as "sourceUrl", o.collected_at as "collectedAt", o.last_checked_at as "lastCheckedAt",
        o.link_status as "linkStatus", o.status, o.views, o.employer_id as "employerId", e.name as "employerName", e.kind as "employerKind", e.verification_status as "employerStatus", e.town as "employerTown",
        e.website as "employerWebsite", e.description as "employerDescription", e.verified_at as "employerVerifiedAt", o.posted_by as "postedBy", e.owner_id as "ownerId", o.updated_at as "updatedAt", o.reviewed_at as "reviewedAt",
        (select count(*)::int from opportunity_reports r where r.opportunity_id = o.id and r.status in ('open','investigating')) as "reportsOpen"
      ${FROM} where o.slug = ${input.slug}`);
    if (!o) return null;
    const viewer = ctx.user;
    const isOwner = !!viewer && (o.postedBy === viewer.id || o.ownerId === viewer.id);
    const isAdmin = viewer?.role === "admin";
    const live = await one<{ live: boolean }>(ctx.db, sql`select ${LIVE} as live ${FROM} where o.id = ${o.id}`);
    // Closed/expired listings stay readable (people follow old links) but are marked; drafts and rejected ones are private.
    if (!["published", "closed", "expired"].includes(o.status) && !isOwner && !isAdmin) return null;
    const [saved, application, similar] = await Promise.all([
      viewer ? one<{ n: number }>(ctx.db, sql`select count(*)::int as n from saved_opportunities where user_id = ${viewer.id} and opportunity_id = ${o.id}`) : null,
      viewer ? one<{ id: number; status: string; statusSource: string; channel: string }>(ctx.db, sql`select id, status, status_source as "statusSource", channel from opportunity_applications where user_id = ${viewer.id} and opportunity_id = ${o.id}`) : null,
      rows<OppCard>(ctx.db, sql`select ${CARD_COLS} ${FROM} where ${LIVE} and o.id <> ${o.id} and o.department = ${o.department} order by (o.category = ${o.category}) desc, (o.province = ${o.province}) desc, o.published_at desc limit 3`),
    ]);
    const { postedBy: _p, ownerId: _o, ...pub } = o;
    return { ...pub, isLive: !!live?.live, isOwner, saved: (saved?.n ?? 0) > 0, application: application ?? null, similar };
  }),

  view: publicProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
    if (limitOk(`view:${ctx.ip}:${input.id}`)) await ctx.db.execute(sql`update opportunities set views = views + 1 where id = ${input.id} and status = 'published'`);
    return { ok: true };
  }),

  employer: publicProcedure.input(z.object({ slug: z.string().max(120) })).query(async ({ ctx, input }) => {
    const e = await one<{ id: number; slug: string; name: string; kind: string; sector: string | null; description: string | null; website: string | null; province: string | null; town: string | null; logoUrl: string | null; status: string; verifiedAt: Date | null }>(ctx.db, sql`
      select id, slug, name, kind, sector, description, website, province, town, logo_url as "logoUrl", verification_status as "status", verified_at as "verifiedAt" from employers where slug = ${input.slug}`);
    if (!e || e.status === "suspended") return null;
    const listings = await rows<OppCard>(ctx.db, sql`select ${CARD_COLS} ${FROM} where ${LIVE} and o.employer_id = ${e.id} order by o.published_at desc limit 50`);
    return { ...e, listings };
  }),

  report: publicProcedure.input(z.object({ id: z.number().int(), reason: z.enum(REPORT_REASON_KEYS), details: z.string().trim().max(1000).optional() })).mutation(async ({ ctx, input }) => {
    await limit(ctx.db, `report:${ctx.user?.id ?? ctx.ip}`, 5, 60 * 60_000, "You've sent several reports. Thank you: our team will look at them.");
    const o = await one<{ id: number }>(ctx.db, sql`select id from opportunities where id = ${input.id}`);
    if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
    if (ctx.user) {
      const dupe = await one<{ id: number }>(ctx.db, sql`select id from opportunity_reports where opportunity_id = ${input.id} and reporter_id = ${ctx.user.id} and status in ('open','investigating')`);
      if (dupe) return { ok: true, already: true };
    }
    await ctx.db.execute(sql`insert into opportunity_reports (opportunity_id, reporter_id, reason, details) values (${input.id}, ${ctx.user?.id ?? null}, ${input.reason}, ${input.details ?? null})`);
    // Three open reports, or any fee/scam report on an unverified listing, sends it back to review at once.
    await ctx.db.execute(sql`update opportunities o set status = 'pending_review', review_note = 'Paused automatically after reports from users', updated_at = now()
      where o.id = ${input.id} and o.status = 'published' and (
        (select count(*) from opportunity_reports r where r.opportunity_id = o.id and r.status in ('open','investigating')) >= 3
        or (${input.reason} in ('scam','fee_requested') and o.verification = 'unverified'))`);
    await logReview(ctx.db, input.id, null, "reported", input.reason);
    return { ok: true, already: false };
  }),

  // ── Saved ──────────────────────────────────────────────────────────────────
  toggleSave: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
    const removed = await rows(ctx.db, sql`delete from saved_opportunities where user_id = ${ctx.user.id} and opportunity_id = ${input.id} returning opportunity_id`);
    if (removed.length) return { saved: false };
    await ctx.db.execute(sql`insert into saved_opportunities (user_id, opportunity_id) select ${ctx.user.id}, id from opportunities where id = ${input.id} on conflict do nothing`);
    return { saved: true };
  }),
  saved: protectedProcedure.query(({ ctx }) => rows<OppCard & { status: string; savedAt: Date }>(ctx.db, sql`
    select ${CARD_COLS}, o.status, s.created_at as "savedAt" from saved_opportunities s join opportunities o on o.id = s.opportunity_id left join employers e on e.id = o.employer_id
    where s.user_id = ${ctx.user.id} order by s.created_at desc limit 200`)),

  // ── Applications ──────────────────────────────────────────────────────────
  /** Apply through PEZA (only for listings that accept it). The employer gets a frozen copy of the chosen CV. */
  submitApplication: protectedProcedure.input(z.object({ id: z.number().int(), cvId: z.number().int(), coverLetter: z.string().trim().max(5000).optional() })).mutation(async ({ ctx, input }) => {
    await limit(ctx.db, `apply:${ctx.user.id}`, 20, 60 * 60_000);
    return ctx.db.transaction(async (tx) => {
      const o = await one<{ id: number; title: string; applyOnPeza: boolean; live: boolean; postedBy: string | null; ownerId: string | null }>(tx, sql`
        select o.id, o.title, o.apply_on_peza as "applyOnPeza", ${LIVE} as live, o.posted_by as "postedBy", e.owner_id as "ownerId" ${FROM} where o.id = ${input.id}`);
      if (!o || !o.live) throw new TRPCError({ code: "BAD_REQUEST", message: "This opportunity is no longer open" });
      if (!o.applyOnPeza) throw new TRPCError({ code: "BAD_REQUEST", message: "Apply using the employer's instructions for this one" });
      const cv = await one<{ data: unknown }>(tx, sql`select data from cvs where id = ${input.cvId} and user_id = ${ctx.user.id}`);
      if (!cv) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose one of your CVs" });
      const existing = await one<{ id: number; status: string }>(tx, sql`select id, status from opportunity_applications where user_id = ${ctx.user.id} and opportunity_id = ${input.id} for update`);
      if (existing && !["draft", "ready", "withdrawn"].includes(existing.status)) throw new TRPCError({ code: "CONFLICT", message: "You've already applied for this" });
      const app = await one<{ id: number }>(tx, sql`insert into opportunity_applications (opportunity_id, user_id, cv_id, cv_snapshot, cover_letter, channel, status, status_source, submitted_at)
        values (${input.id}, ${ctx.user.id}, ${input.cvId}, ${JSON.stringify(cv.data)}::jsonb, ${input.coverLetter ?? null}, 'peza', 'submitted', 'self', now())
        on conflict (user_id, opportunity_id) do update set cv_id = excluded.cv_id, cv_snapshot = excluded.cv_snapshot, cover_letter = excluded.cover_letter, channel = 'peza', status = 'submitted', status_source = 'self', submitted_at = now(), updated_at = now()
        returning id`);
      await tx.execute(sql`insert into application_events (application_id, status, source, actor_id) values (${app!.id}, 'submitted', 'self', ${ctx.user.id})`);
      const employerUser = o.ownerId ?? o.postedBy;
      if (employerUser) await notify(tx, employerUser, "New application", `Someone applied for "${o.title}". Open your PEZA employer portal to review it.`);
      return { applicationId: app!.id };
    });
  }),

  /** Track an application made outside PEZA (employer's site, email, in person). */
  track: protectedProcedure.input(z.object({ id: z.number().int(), status: z.enum(SELF_STATUSES).default("ready"), note: z.string().trim().max(500).optional() })).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const o = await one<{ id: number }>(tx, sql`select id from opportunities where id = ${input.id} and status in ('published','closed','expired')`);
      if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
      const cur = await one<{ id: number; channel: string; statusSource: string }>(tx, sql`select id, channel, status_source as "statusSource" from opportunity_applications where user_id = ${ctx.user.id} and opportunity_id = ${input.id} for update`);
      if (cur?.channel === "peza" && input.status !== "withdrawn") throw new TRPCError({ code: "BAD_REQUEST", message: "You applied through PEZA: the employer updates this status. You can only withdraw." });
      const app = await one<{ id: number }>(tx, sql`insert into opportunity_applications (opportunity_id, user_id, channel, status, status_source, submitted_at)
        values (${input.id}, ${ctx.user.id}, 'external', ${input.status}, 'self', ${input.status === "submitted" ? sql`now()` : null})
        on conflict (user_id, opportunity_id) do update set status = excluded.status, status_source = 'self', updated_at = now(),
          submitted_at = coalesce(opportunity_applications.submitted_at, excluded.submitted_at)
        returning id`);
      await tx.execute(sql`insert into application_events (application_id, status, source, note, actor_id) values (${app!.id}, ${input.status}, 'self', ${input.note ?? null}, ${ctx.user.id})`);
      return { applicationId: app!.id, status: input.status };
    });
  }),

  myApplications: protectedProcedure.query(async ({ ctx }) => {
    const apps = await rows<{ id: number; status: string; statusSource: string; channel: string; employerNote: string | null; interviewAt: Date | null; submittedAt: Date | null; updatedAt: Date;
      oppId: number; slug: string; title: string; organisationName: string; department: string; deadline: string | null; oppStatus: string; town: string | null; province: string | null }>(ctx.db, sql`
      select a.id, a.status, a.status_source as "statusSource", a.channel, a.employer_note as "employerNote", a.interview_at as "interviewAt", a.submitted_at as "submittedAt", a.updated_at as "updatedAt",
        o.id as "oppId", o.slug, o.title, o.organisation_name as "organisationName", o.department, o.deadline::text as deadline, o.status as "oppStatus", o.town, o.province
      from opportunity_applications a join opportunities o on o.id = a.opportunity_id where a.user_id = ${ctx.user.id} order by a.updated_at desc`);
    const events = apps.length ? await rows<{ applicationId: number; status: string; source: string; note: string | null; createdAt: Date }>(ctx.db, sql`
      select application_id as "applicationId", status, source, note, created_at as "createdAt" from application_events
      where application_id in (select id from opportunity_applications where user_id = ${ctx.user.id}) order by created_at`) : [];
    return apps.map((a) => ({ ...a, events: events.filter((e) => e.applicationId === a.id) }));
  }),

  removeTracking: protectedProcedure.input(z.object({ applicationId: z.number().int() })).mutation(async ({ ctx, input }) => {
    const r = await rows(ctx.db, sql`delete from opportunity_applications where id = ${input.applicationId} and user_id = ${ctx.user.id} and channel = 'external' returning id`);
    if (!r.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Applications sent through PEZA can be withdrawn but not deleted" });
    return { ok: true };
  }),

  // ── Job seeker profile & alerts ───────────────────────────────────────────
  myProfile: protectedProcedure.query(async ({ ctx }) => {
    const p = await one<Seeker>(ctx.db, sql`select ${SEEKER_COLS} from seeker_profiles where user_id = ${ctx.user.id}`);
    const a = await one<Record<string, unknown>>(ctx.db, sql`select departments, categories, provinces, education_level as "educationLevel", employment_types as "employmentTypes", min_salary as "minSalary",
      verified_only as "verifiedOnly", frequency, in_app as "inApp", email, whatsapp, last_sent_at as "lastSentAt" from opportunity_alerts where user_id = ${ctx.user.id}`);
    return { profile: p ?? null, alerts: a ?? null, contact: { phone: ctx.user.phone, email: ctx.user.email, name: ctx.user.name } };
  }),
  saveProfile: protectedProcedure.input(z.object({
    headline: z.string().trim().max(140).optional(), province: z.enum(PROVINCE_KEYS).optional(), town: z.string().trim().max(80).optional(),
    educationLevel: z.enum(EDUCATION_KEYS).optional(), experienceLevel: z.enum(EXPERIENCE_KEYS).optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(30).default([]), languages: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    interests: z.array(z.string().trim().max(40)).max(20).default([]), visibleToEmployers: z.boolean().default(false), aiAssistConsent: z.boolean().default(false),
  })).mutation(async ({ ctx, input }) => {
    await ctx.db.execute(sql`insert into seeker_profiles (user_id, headline, province, town, education_level, experience_level, skills, languages, interests, visible_to_employers, ai_assist_consent, updated_at)
      values (${ctx.user.id}, ${input.headline ?? null}, ${input.province ?? null}, ${input.town ?? null}, ${input.educationLevel ?? null}, ${input.experienceLevel ?? null},
        ${JSON.stringify(input.skills)}::jsonb, ${JSON.stringify(input.languages)}::jsonb, ${JSON.stringify(input.interests)}::jsonb, ${input.visibleToEmployers}, ${input.aiAssistConsent}, now())
      on conflict (user_id) do update set headline = excluded.headline, province = excluded.province, town = excluded.town, education_level = excluded.education_level,
        experience_level = excluded.experience_level, skills = excluded.skills, languages = excluded.languages, interests = excluded.interests,
        visible_to_employers = excluded.visible_to_employers, ai_assist_consent = excluded.ai_assist_consent, updated_at = now()`);
    return { ok: true };
  }),
  saveAlerts: protectedProcedure.input(z.object({
    departments: z.array(z.enum(DEPARTMENT_KEYS)).max(5).default([]), categories: z.array(z.string().max(40)).max(20).default([]), provinces: z.array(z.enum(PROVINCE_KEYS)).max(10).default([]),
    educationLevel: z.enum(EDUCATION_KEYS).optional(), employmentTypes: z.array(z.enum(EMPLOYMENT_TYPE_KEYS)).max(10).default([]), minSalary: z.number().int().min(0).optional(),
    verifiedOnly: z.boolean().default(false), frequency: z.enum(["instant", "daily", "weekly", "off"]), inApp: z.boolean().default(true), email: z.boolean().default(false), whatsapp: z.boolean().default(false),
  })).mutation(async ({ ctx, input }) => {
    if (input.whatsapp && !ctx.user.phone) throw new TRPCError({ code: "BAD_REQUEST", message: "Add your phone number in Settings before turning on WhatsApp alerts" });
    if (input.email && !ctx.user.email) throw new TRPCError({ code: "BAD_REQUEST", message: "Add your email address before turning on email alerts" });
    // Consent is recorded the moment a channel is switched on, and cleared when switched off.
    await ctx.db.execute(sql`insert into opportunity_alerts (user_id, departments, categories, provinces, education_level, employment_types, min_salary, verified_only, frequency, in_app, email, whatsapp, email_consent_at, whatsapp_consent_at, updated_at)
      values (${ctx.user.id}, ${JSON.stringify(input.departments)}::jsonb, ${JSON.stringify(input.categories)}::jsonb, ${JSON.stringify(input.provinces)}::jsonb, ${input.educationLevel ?? null},
        ${JSON.stringify(input.employmentTypes)}::jsonb, ${input.minSalary ?? null}, ${input.verifiedOnly}, ${input.frequency}, ${input.inApp}, ${input.email}, ${input.whatsapp},
        ${input.email ? sql`now()` : null}, ${input.whatsapp ? sql`now()` : null}, now())
      on conflict (user_id) do update set departments = excluded.departments, categories = excluded.categories, provinces = excluded.provinces, education_level = excluded.education_level,
        employment_types = excluded.employment_types, min_salary = excluded.min_salary, verified_only = excluded.verified_only, frequency = excluded.frequency, in_app = excluded.in_app,
        email = excluded.email, whatsapp = excluded.whatsapp,
        email_consent_at = case when excluded.email then coalesce(opportunity_alerts.email_consent_at, now()) else null end,
        whatsapp_consent_at = case when excluded.whatsapp then coalesce(opportunity_alerts.whatsapp_consent_at, now()) else null end, updated_at = now()`);
    return { ok: true };
  }),

  // ── CVs ───────────────────────────────────────────────────────────────────
  cvs: protectedProcedure.query(({ ctx }) => rows<{ id: number; title: string; template: string; updatedAt: Date; fullName: string | null }>(ctx.db, sql`
    select id, title, template, updated_at as "updatedAt", data->'personal'->>'fullName' as "fullName" from cvs where user_id = ${ctx.user.id} order by updated_at desc`)),
  cv: protectedProcedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
    const cv = await one<{ id: number; title: string; template: string; data: unknown; updatedAt: Date }>(ctx.db, sql`select id, title, template, data, updated_at as "updatedAt" from cvs where id = ${input.id} and user_id = ${ctx.user.id}`);
    if (!cv) throw new TRPCError({ code: "NOT_FOUND", message: "CV not found" });
    return { ...cv, data: cvDataSchema.parse(cv.data ?? {}) };
  }),
  saveCv: protectedProcedure.input(z.object({ id: z.number().int().optional(), title: z.string().trim().min(1).max(80), template: z.enum(CV_TEMPLATE_KEYS), data: cvDataSchema })).mutation(async ({ ctx, input }) => {
    if (input.id) {
      const r = await one<{ id: number }>(ctx.db, sql`update cvs set title = ${input.title}, template = ${input.template}, data = ${JSON.stringify(input.data)}::jsonb, updated_at = now() where id = ${input.id} and user_id = ${ctx.user.id} returning id`);
      if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "CV not found" });
      return { id: r.id };
    }
    const n = await one<{ n: number }>(ctx.db, sql`select count(*)::int as n from cvs where user_id = ${ctx.user.id}`);
    if ((n?.n ?? 0) >= 10) throw new TRPCError({ code: "BAD_REQUEST", message: "You can keep up to 10 CVs. Delete one first." });
    const r = await one<{ id: number }>(ctx.db, sql`insert into cvs (user_id, title, template, data) values (${ctx.user.id}, ${input.title}, ${input.template}, ${JSON.stringify(input.data)}::jsonb) returning id`);
    return { id: r!.id };
  }),
  deleteCv: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
    await ctx.db.execute(sql`delete from cvs where id = ${input.id} and user_id = ${ctx.user.id}`);
    return { ok: true };
  }),

  // ── Posting a gig as an individual ────────────────────────────────────────
  /** Individuals can post gigs only. Every individual post is reviewed by a person before it goes live. */
  postGig: protectedProcedure.input(z.object({ id: z.number().int().optional(), listing: listingInput, submit: z.boolean().default(true) })).mutation(async ({ ctx, input }) => {
    await limit(ctx.db, `post:${ctx.user.id}`, 10, 24 * 60 * 60_000, "You've posted a lot today. Try again tomorrow.");
    if (input.listing.department !== "gigs") throw new TRPCError({ code: "BAD_REQUEST", message: "To post jobs, internships or other opportunities, register as an employer" });
    if (input.id) await ownedListing(ctx.db, input.id, ctx.user.id);
    return ctx.db.transaction((tx) => saveListing(tx, input.listing, { userId: ctx.user.id, employer: null, organisationName: ctx.user.businessName || ctx.user.name || "Private individual", employerKind: "individual", sourceType: "employer", forceReview: true }, { id: input.id, submit: input.submit }));
  }),
  myPosts: protectedProcedure.query(({ ctx }) => rows<OppCard & { status: string; views: number; applications: number; reviewNote: string | null }>(ctx.db, sql`
    select ${CARD_COLS}, o.status, o.views, o.review_note as "reviewNote", (select count(*)::int from opportunity_applications a where a.opportunity_id = o.id and a.channel = 'peza') as applications
    ${FROM} where o.posted_by = ${ctx.user.id} and o.employer_id is null order by o.updated_at desc`)),

  /** Statuses the app may show, with whether they come from the employer. */
  statuses: publicProcedure.query(() => APPLICATION_STATUSES),
});

// Count a view at most once per address per listing per instance lifetime window.
const seen = new Map<string, number>();
function limitOk(key: string) {
  const now = Date.now();
  if ((seen.get(key) ?? 0) > now - 30 * 60_000) return false;
  seen.set(key, now);
  if (seen.size > 20000) seen.clear();
  return true;
}
