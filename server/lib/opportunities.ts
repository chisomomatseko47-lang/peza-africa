// Server-side building blocks for PEZA Opportunities: the listing input
// schema, how a listing is created or updated (checks, duplicates, status),
// the public "card" columns, and search filters.

import { z } from "zod";
import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql, type SQL } from "drizzle-orm";
import { rows, one, likeEscape, type Db } from "./sql.js";
import { checkListing, riskScore, dedupeKey, decideInitialStatus, type RiskFlag } from "./opportunityChecks.js";
import {
  DEPARTMENT_KEYS, EDUCATION_KEYS, EXPERIENCE_KEYS, EMPLOYMENT_TYPE_KEYS, WORK_MODE_KEYS, PAY_PERIOD_KEYS, COMPENSATION_KEYS,
  FUNDING_TYPE_KEYS, COST_TYPE_KEYS, PROVINCE_KEYS, LIMITS, isCategoryOf, educationUpTo, type Department, type Education,
} from "../../shared/opportunities.js";
import { slugify } from "../../shared/stories.js";

const optUrl = z.string().trim().max(1000).url("Enter a full link starting with https://").refine((u) => /^https?:\/\//i.test(u), "Links must start with http:// or https://").optional().or(z.literal("").transform(() => undefined));
const optText = (max: number) => z.string().trim().max(max).optional().or(z.literal("").transform(() => undefined));

export const listingInput = z.object({
  department: z.enum(DEPARTMENT_KEYS),
  title: z.string().trim().min(4, "Add a clear title").max(LIMITS.title),
  category: z.string().trim().min(1).max(40),
  summary: optText(LIMITS.summary),
  description: z.string().trim().min(40, "Describe the opportunity in at least a few sentences").max(LIMITS.description),
  requirements: z.array(z.string().trim().min(1).max(LIMITS.requirement)).max(LIMITS.requirements).default([]),
  qualifications: optText(1000),
  educationLevel: z.enum(EDUCATION_KEYS).optional(),
  experienceLevel: z.enum(EXPERIENCE_KEYS).optional(),
  noExperienceOk: z.boolean().default(false),
  employmentType: z.enum(EMPLOYMENT_TYPE_KEYS).optional(),
  workMode: z.enum(WORK_MODE_KEYS).default("onsite"),
  province: z.enum(PROVINCE_KEYS).optional(),
  town: optText(80),
  nationwide: z.boolean().default(false),
  international: z.boolean().default(false),
  salaryMin: z.number().int().min(0).max(100_000_000).optional(),
  salaryMax: z.number().int().min(0).max(100_000_000).optional(),
  salaryPeriod: z.enum(PAY_PERIOD_KEYS).optional(),
  compensation: z.enum(COMPENSATION_KEYS).default("unspecified"),
  fundingType: z.enum(FUNDING_TYPE_KEYS).optional(),
  costType: z.enum(COST_TYPE_KEYS).optional(),
  costNote: optText(500),
  howToApply: z.string().trim().min(10, "Tell people exactly how to apply").max(LIMITS.howToApply),
  applyUrl: optUrl,
  applyEmail: z.string().trim().max(160).email("Enter a valid email").optional().or(z.literal("").transform(() => undefined)),
  applyPhone: optText(30),
  applyOnPeza: z.boolean().default(false),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date").optional().or(z.literal("").transform(() => undefined)),
  sourceUrl: optUrl,
  sourceName: optText(160),
}).superRefine((v, ctx) => {
  if (!isCategoryOf(v.department as Department, v.category)) ctx.addIssue({ code: "custom", path: ["category"], message: "Pick a category" });
  if (v.salaryMin != null && v.salaryMax != null && v.salaryMin > v.salaryMax) ctx.addIssue({ code: "custom", path: ["salaryMax"], message: "Maximum pay must be at least the minimum" });
  if ((v.salaryMin != null || v.salaryMax != null) && !v.salaryPeriod) ctx.addIssue({ code: "custom", path: ["salaryPeriod"], message: "Say if pay is per day, month…" });
  if (v.workMode !== "remote" && !v.nationwide && !v.province) ctx.addIssue({ code: "custom", path: ["province"], message: "Pick a province, or mark it remote / nationwide" });
  if (v.department === "business" && !v.fundingType) ctx.addIssue({ code: "custom", path: ["fundingType"], message: "Say whether this is a grant, loan, tender…" });
  if (v.department === "learning" && !v.costType) ctx.addIssue({ code: "custom", path: ["costType"], message: "Say whether this is free, funded or paid" });
  if (v.department === "learning" && v.costType === "free" && !v.sourceUrl) ctx.addIssue({ code: "custom", path: ["sourceUrl"], message: "Link to the provider's page confirming it is free" });
  if (!v.applyOnPeza && !v.applyUrl && !v.applyEmail && !v.applyPhone) ctx.addIssue({ code: "custom", path: ["applyUrl"], message: "Give at least one way to apply" });
});
export type ListingInput = z.infer<typeof listingInput>;

export type Poster = {
  userId: string | null;           // null = automation/import
  employer: { id: number; name: string; kind: string; verified: boolean } | null;
  organisationName: string;        // used when there's no employer (individual gig, import)
  employerKind: string;
  sourceType: "employer" | "admin" | "partner" | "feed";
  sourceId?: number | null;
  forceReview?: boolean;           // imports & individuals never auto-publish
};

export async function findDuplicate(db: Db, key: string, excludeId?: number): Promise<number | null> {
  const r = await one<{ id: number }>(db, sql`select id from opportunities where dedupe_key = ${key} and status in ('pending_review','published','paused')
    and created_at > now() - interval '120 days' ${excludeId ? sql`and id <> ${excludeId}` : sql``} order by id limit 1`);
  return r?.id ?? null;
}

export async function logReview(db: Db, opportunityId: number, actorId: string | null, action: string, note?: string | null, detail?: Record<string, unknown>) {
  await db.execute(sql`insert into opportunity_reviews (opportunity_id, actor_id, action, note, detail) values (${opportunityId}, ${actorId}, ${action}, ${note ?? null}, ${detail ? JSON.stringify(detail) : null}::jsonb)`);
}

/** Create or update a listing. Runs trust checks + duplicate detection and decides the status. */
export async function saveListing(db: Db, input: ListingInput, poster: Poster, opts: { id?: number; submit: boolean }) {
  const orgName = poster.employer?.name ?? poster.organisationName;
  const flags: RiskFlag[] = checkListing({ ...input, organisationName: orgName, employerKind: poster.employerKind, summary: input.summary ?? null });
  const key = dedupeKey({ organisationName: orgName, title: input.title, town: input.town, province: input.province, workMode: input.workMode });
  const dup = await findDuplicate(db, key, opts.id);
  if (dup) flags.push({ code: "possible_duplicate", severity: "medium", message: `Looks like listing #${dup} (same organisation, title and place).` });
  let status = decideInitialStatus({ employerVerified: !!poster.employer?.verified && !poster.forceReview, flags, submit: opts.submit });
  const verification = poster.employer?.verified ? "employer_verified" : "unverified";
  const score = riskScore(flags);
  const expires = input.deadline ? sql`(${input.deadline}::date + interval '1 day')` : sql`(now() + interval '60 days')`;

  const cols = sql`department = ${input.department}, title = ${input.title}, category = ${input.category}, summary = ${input.summary ?? null}, description = ${input.description},
    requirements = ${JSON.stringify(input.requirements)}::jsonb, qualifications = ${input.qualifications ?? null}, education_level = ${input.educationLevel ?? null},
    experience_level = ${input.noExperienceOk ? "none" : input.experienceLevel ?? null}, no_experience_ok = ${input.noExperienceOk}, employment_type = ${input.employmentType ?? null},
    work_mode = ${input.workMode}, province = ${input.workMode === "remote" || input.nationwide ? input.province ?? null : input.province ?? null}, town = ${input.town ?? null},
    nationwide = ${input.nationwide}, international = ${input.international}, salary_min = ${input.salaryMin ?? null}, salary_max = ${input.salaryMax ?? null},
    salary_period = ${input.salaryPeriod ?? null}, compensation = ${input.compensation}, funding_type = ${input.department === "business" ? input.fundingType ?? null : null},
    cost_type = ${input.department === "learning" ? input.costType ?? null : null}, cost_note = ${input.costNote ?? null}, how_to_apply = ${input.howToApply},
    apply_url = ${input.applyUrl ?? null}, apply_email = ${input.applyEmail ?? null}, apply_phone = ${input.applyPhone ?? null}, apply_on_peza = ${input.applyOnPeza},
    deadline = ${input.deadline ?? null}::date, source_url = ${input.sourceUrl ?? null}, source_name = ${input.sourceName ?? orgName},
    risk_score = ${score}, risk_flags = ${JSON.stringify(flags)}::jsonb, dedupe_key = ${key}, duplicate_of = ${dup}, expires_at = ${expires}, link_status = ${input.applyUrl ? "unchecked" : null}, updated_at = now()`;

  if (opts.id) {
    const cur = await one<{ status: string }>(db, sql`select status from opportunities where id = ${opts.id} for update`);
    if (!cur) throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
    if (["removed"].includes(cur.status)) throw new TRPCError({ code: "FORBIDDEN", message: "This listing was removed by PEZA and can't be edited" });
    // Not submitting = keep a draft a draft; a live listing edited stays live only if it would auto-publish.
    if (!opts.submit) status = cur.status === "draft" ? "draft" : (status === "published" ? "published" : "pending_review");
    if (["closed", "expired", "paused"].includes(cur.status) && status === "published") status = cur.status as typeof status;
    await db.execute(sql`update opportunities set ${cols}, organisation_name = ${orgName}, status = ${status}, verification = ${verification},
      published_at = case when ${status} = 'published' then coalesce(published_at, now()) else published_at end where id = ${opts.id}`);
    await logReview(db, opts.id, poster.userId, "edited", null, { status, risk: score, flags: flags.map((f) => f.code) });
    return { id: opts.id, status, flags };
  }

  const slug = `${slugify(input.title)}-${randomBytes(3).toString("hex")}`;
  const created = await one<{ id: number }>(db, sql`insert into opportunities (slug, department, title, category, organisation_name, description, how_to_apply, employer_id, posted_by, source_type, source_id, status, verification, published_at)
    values (${slug}, ${input.department}, ${input.title}, ${input.category}, ${orgName}, ${input.description}, ${input.howToApply}, ${poster.employer?.id ?? null}, ${poster.userId},
      ${poster.sourceType}, ${poster.sourceId ?? null}, ${status}, ${verification}, ${status === "published" ? sql`now()` : null}) returning id`);
  await db.execute(sql`update opportunities set ${cols} where id = ${created!.id}`);
  await logReview(db, created!.id, poster.userId, status === "published" ? "auto_published" : status === "draft" ? "created_draft" : "submitted", null, { risk: score, flags: flags.map((f) => f.code) });
  return { id: created!.id, slug, status, flags };
}

// ── Reading ─────────────────────────────────────────────────────────────────

export const CARD_COLS = sql`o.id, o.slug, o.department, o.title, o.category, o.organisation_name as "organisationName", o.summary, o.province, o.town, o.work_mode as "workMode",
  o.nationwide, o.international, o.employment_type as "employmentType", o.education_level as "educationLevel", o.experience_level as "experienceLevel", o.no_experience_ok as "noExperienceOk",
  o.salary_min as "salaryMin", o.salary_max as "salaryMax", o.salary_period as "salaryPeriod", o.salary_currency as "salaryCurrency", o.compensation, o.funding_type as "fundingType",
  o.cost_type as "costType", o.deadline::text as "deadline", o.verification, o.promoted and coalesce(o.promoted_until > now(), true) as "promoted", o.published_at as "publishedAt",
  e.slug as "employerSlug", e.logo_url as "employerLogo", o.apply_on_peza as "applyOnPeza"`;
export type OppCard = {
  id: number; slug: string; department: string; title: string; category: string; organisationName: string; summary: string | null; province: string | null; town: string | null;
  workMode: string; nationwide: boolean; international: boolean; employmentType: string | null; educationLevel: string | null; experienceLevel: string | null; noExperienceOk: boolean;
  salaryMin: number | null; salaryMax: number | null; salaryPeriod: string | null; salaryCurrency: string; compensation: string; fundingType: string | null; costType: string | null;
  deadline: string | null; verification: string; promoted: boolean; publishedAt: Date | null; employerSlug: string | null; employerLogo: string | null; applyOnPeza: boolean;
};
/** Live = published, not past its deadline, employer not suspended. */
export const LIVE = sql`(o.status = 'published' and (o.deadline is null or o.deadline >= (now() at time zone 'Africa/Lusaka')::date) and (e.id is null or e.verification_status <> 'suspended'))`;
export const FROM = sql`from opportunities o left join employers e on e.id = o.employer_id`;

export const searchInput = z.object({
  department: z.enum(DEPARTMENT_KEYS).optional(),
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(40).optional(),
  province: z.enum(PROVINCE_KEYS).optional(),
  town: z.string().trim().max(80).optional(),
  education: z.enum(EDUCATION_KEYS).optional(),
  experience: z.enum(EXPERIENCE_KEYS).optional(),
  employmentType: z.enum(EMPLOYMENT_TYPE_KEYS).optional(),
  workMode: z.enum(WORK_MODE_KEYS).optional(),
  salaryMin: z.number().int().min(0).optional(),
  noExperience: z.boolean().optional(),
  verifiedOnly: z.boolean().optional(),
  compensation: z.enum(COMPENSATION_KEYS).optional(),
  fundingType: z.enum(FUNDING_TYPE_KEYS).optional(),
  costType: z.enum(COST_TYPE_KEYS).optional(),
  sort: z.enum(["relevant", "newest", "closing"]).default("relevant"),
  limit: z.number().int().min(1).max(50).default(20),
  offset: z.number().int().min(0).max(5000).default(0),
});
export type SearchInput = z.infer<typeof searchInput>;

/** Build WHERE conditions for a search. Education filter = "I have X": keeps listings asking for X or less, or not saying. */
export function searchWhere(f: Partial<SearchInput>): SQL {
  const c: SQL[] = [LIVE];
  if (f.department) c.push(sql`o.department = ${f.department}`);
  if (f.category) c.push(sql`o.category = ${f.category}`);
  if (f.province) c.push(f.workMode === "remote" ? sql`true` : sql`(o.province = ${f.province} or o.nationwide or o.work_mode = 'remote')`);
  if (f.town) c.push(sql`(o.town ilike ${f.town} or o.nationwide or o.work_mode = 'remote')`);
  if (f.education) c.push(sql`(o.education_level is null or o.education_level in ${sql`(${sql.join(educationUpTo(f.education as Education).map((e) => sql`${e}`), sql`, `)})`})`);
  if (f.experience) c.push(f.experience === "none" ? sql`(o.no_experience_ok or o.experience_level in ('none') or o.experience_level is null)` : sql`(o.experience_level is null or o.experience_level = ${f.experience} or o.no_experience_ok)`);
  if (f.noExperience) c.push(sql`(o.no_experience_ok or o.experience_level = 'none')`);
  if (f.employmentType) c.push(sql`o.employment_type = ${f.employmentType}`);
  if (f.workMode) c.push(sql`o.work_mode = ${f.workMode}`);
  if (f.salaryMin) c.push(sql`coalesce(o.salary_max, o.salary_min) >= ${f.salaryMin}`);
  if (f.verifiedOnly) c.push(sql`o.verification in ('employer_verified','source_checked')`);
  if (f.compensation) c.push(sql`o.compensation = ${f.compensation}`);
  if (f.fundingType) c.push(sql`o.funding_type = ${f.fundingType}`);
  if (f.costType) c.push(sql`o.cost_type = ${f.costType}`);
  if (f.q) c.push(sql`(o.search @@ websearch_to_tsquery('simple', ${f.q}) or o.title ilike ${likeEscape(f.q)} or o.organisation_name ilike ${likeEscape(f.q)})`);
  return sql.join(c, sql` and `);
}

export function searchOrder(f: Partial<SearchInput>): SQL {
  // Paid promotion never outranks relevance to the person's own filters, and
  // never touches verification. It only breaks ties on the "relevant" sort.
  if (f.sort === "newest") return sql`o.published_at desc nulls last, o.id desc`;
  if (f.sort === "closing") return sql`o.deadline asc nulls last, o.published_at desc`;
  if (f.q) return sql`ts_rank(o.search, websearch_to_tsquery('simple', ${f.q})) desc, o.published_at desc`;
  return sql`(o.verification <> 'unverified') desc, o.published_at desc, o.id desc`;
}

export async function search(db: Db, f: SearchInput) {
  const items = await rows<OppCard & { total: number }>(db, sql`select ${CARD_COLS}, count(*) over()::int as "total" ${FROM} where ${searchWhere(f)} order by ${searchOrder(f)} limit ${f.limit} offset ${f.offset}`);
  return { items: items.map(({ total: _t, ...rest }) => rest as OppCard), total: items[0]?.total ?? 0 };
}

export async function ownedEmployer(db: Db, employerId: number, userId: string, isAdmin = false) {
  const e = await one<{ id: number; ownerId: string; name: string; kind: string; status: string }>(db, sql`select id, owner_id as "ownerId", name, kind, verification_status as "status" from employers where id = ${employerId}`);
  if (!e) throw new TRPCError({ code: "NOT_FOUND", message: "Employer not found" });
  if (e.ownerId !== userId && !isAdmin) throw new TRPCError({ code: "FORBIDDEN", message: "This isn't your employer account" });
  if (e.status === "suspended" && !isAdmin) throw new TRPCError({ code: "FORBIDDEN", message: "This employer account is suspended. Contact PEZA." });
  return e;
}

/** A listing the user may manage: posted by them, or belonging to an employer they own. */
export async function ownedListing(db: Db, id: number, userId: string, isAdmin = false) {
  const o = await one<{ id: number; status: string; postedBy: string | null; employerId: number | null; ownerId: string | null; employerStatus: string | null; title: string }>(db, sql`
    select o.id, o.status, o.posted_by as "postedBy", o.employer_id as "employerId", e.owner_id as "ownerId", e.verification_status as "employerStatus", o.title
    from opportunities o left join employers e on e.id = o.employer_id where o.id = ${id}`);
  if (!o) throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found" });
  const mine = o.postedBy === userId || o.ownerId === userId;
  if (!mine && !isAdmin) throw new TRPCError({ code: "FORBIDDEN", message: "You can only manage your own listings" });
  return o;
}

export async function notify(db: Db, userId: string, title: string, message: string, type = "opportunity") {
  await db.execute(sql`insert into notifications (user_id, type, title, message) values (${userId}, ${type}, ${title}, ${message})`);
}
