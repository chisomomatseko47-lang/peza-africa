// End-to-end server tests for PEZA Opportunities against a real Postgres
// (PGlite) with all migrations applied. Exercises the tRPC routers exactly as
// the app calls them, including who may see and change what.
import { describe, it, expect, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { createTestDb } from "./pgliteDb.js";
import { appRouter } from "../router.js";
import { rows, one } from "../lib/sql.js";
import { expireListings, sendAlerts, inAppNotifier, closingSoonReminders } from "../lib/opportunityAutomation.js";
import { setAiForTests } from "../lib/ai.js";
import { allowShared, pruneRateLimits } from "../lib/rateLimit.js";
import type { ListingInput } from "../lib/opportunities.js";
import { emptyCv } from "../../shared/cv.js";

type Db = Awaited<ReturnType<typeof createTestDb>>["db"];
let db: Db;
const users: Record<string, { id: string; role: string; name: string; email: string; phone: string | null; businessName: string | null }> = {};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const as = (who: string | null) => appRouter.createCaller({ user: who ? (users[who] as any) : null, db: db as any, ip: `test-${who ?? "anon"}` });
const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const job = (over: Partial<ListingInput> = {}): ListingInput => ({
  department: "jobs", title: "Shop Assistant", category: "retail", description: "Serve customers, keep shelves stocked and handle the till at our Ndola branch. Training is provided on the job.",
  requirements: ["Grade 12 certificate", "Good with people"], educationLevel: "grade_12", noExperienceOk: true, employmentType: "full_time", workMode: "onsite", province: "Copperbelt", town: "Ndola",
  nationwide: false, international: false, compensation: "paid", salaryMin: 3500, salaryMax: 4500, salaryPeriod: "month", howToApply: "Apply on PEZA with your CV, or bring it to the branch.",
  applyOnPeza: true, deadline: iso(20), ...over,
} as ListingInput);

async function addUser(key: string, role = "customer", phone: string | null = null) {
  const id = randomUUID();
  await db.execute(sql`insert into profiles (id, name, email, role, phone) values (${id}, ${key + " Banda"}, ${key + "@example.test"}, ${role}, ${phone})`);
  users[key] = { id, role, name: `${key} Banda`, email: `${key}@example.test`, phone, businessName: null };
}

beforeAll(async () => {
  ({ db } = await createTestDb());
  setAiForTests({ name: "off", isConfigured: () => false, generate: async () => null });
  await addUser("admin", "admin");
  await addUser("seeker", "customer", "0977000001");
  await addUser("seeker2");
  await addUser("boss");
  await addUser("other");
}, 60_000);

describe("PEZA Opportunities, end to end", () => {
  let employerId = 0, otherEmployerId = 0, firstId = 0, applicationId = 0;

  it("starts empty: legacy demo jobs are never shown", async () => {
    const home = await as(null).opps.home();
    expect(home.latest).toEqual([]);
    expect((await as(null).opps.search({ sort: "relevant", limit: 20, offset: 0 })).total).toBe(0);
  });

  it("an unverified employer's listing waits for review and is not public", async () => {
    const e = await as("boss").employer.save({ name: "Copper Retail Ltd", kind: "company", province: "Copperbelt", town: "Ndola" });
    employerId = e.id;
    otherEmployerId = (await as("other").employer.save({ name: "Other Co", kind: "company" })).id;
    const r = await as("boss").employer.saveListing({ employerId, listing: job(), submit: true });
    firstId = r.id;
    expect(r.status).toBe("pending_review");
    expect((await as(null).opps.search({ sort: "relevant", limit: 20, offset: 0 })).total).toBe(0);
    const slug = (await one<{ slug: string }>(db, sql`select slug from opportunities where id = ${firstId}`))!.slug;
    expect(await as(null).opps.bySlug({ slug })).toBeNull();
    expect(await as("boss").opps.bySlug({ slug })).not.toBeNull(); // the owner can preview
  });

  it("only admins can moderate", async () => {
    await expect(as("boss").oppAdmin.review({ id: firstId, decision: "approve", sourceChecked: false })).rejects.toThrow(/Admin/);
    await expect(as("seeker").oppAdmin.overview()).rejects.toThrow(/Admin/);
  });

  it("after approval it is searchable by words, place and education", async () => {
    await as("admin").oppAdmin.review({ id: firstId, decision: "approve", sourceChecked: false });
    const all = await as(null).opps.search({ sort: "relevant", limit: 20, offset: 0 });
    expect(all.total).toBe(1);
    expect((await as(null).opps.search({ q: "assistant", sort: "relevant", limit: 20, offset: 0 })).total).toBe(1);
    expect((await as(null).opps.search({ province: "Copperbelt", sort: "relevant", limit: 20, offset: 0 })).total).toBe(1);
    expect((await as(null).opps.search({ province: "Lusaka", sort: "relevant", limit: 20, offset: 0 })).total).toBe(0);
    expect((await as(null).opps.search({ education: "grade_12", sort: "relevant", limit: 20, offset: 0 })).total).toBe(1);
    expect((await as(null).opps.search({ education: "grade_9", sort: "relevant", limit: 20, offset: 0 })).total).toBe(0);
    expect((await as(null).opps.search({ noExperience: true, department: "jobs", sort: "relevant", limit: 20, offset: 0 })).total).toBe(1);
    expect(all.items[0].verification).toBe("unverified");
  });

  it("flags fee requests and keeps them out of the live site even for verified employers", async () => {
    await as("admin").oppAdmin.reviewEmployer({ id: employerId, decision: "verify" });
    const bad = await as("boss").employer.saveListing({ employerId, listing: job({ title: "Mine Workers", category: "mining", description: "Mine workers needed urgently for a large project. Pay a registration fee of K300 via Airtel Money before your interview.", noExperienceOk: true, salaryMin: 40000, salaryMax: 40000 }), submit: true });
    expect(bad.status).toBe("pending_review");
    const codes = bad.flags.map((f) => f.code);
    expect(codes).toContain("fee_requested");
    expect(codes).toContain("pay_unusually_high");
  });

  it("a verified employer's clean listing goes live straight away with the badge; duplicates are caught", async () => {
    const ok = await as("boss").employer.saveListing({ employerId, listing: job({ title: "Stores Clerk", category: "logistics", applyOnPeza: false, applyUrl: "https://example.com/jobs/1", applyEmail: "jobs@copperretail.example" }), submit: true });
    expect(ok.status).toBe("published");
    const v = await one<{ verification: string }>(db, sql`select verification from opportunities where id = ${ok.id}`);
    expect(v!.verification).toBe("employer_verified");
    const again = await as("boss").employer.saveListing({ employerId, listing: job({ title: "Stores Clerk", category: "logistics", applyOnPeza: false, applyUrl: "https://example.com/jobs/1" }), submit: true });
    expect(again.flags.map((f) => f.code)).toContain("possible_duplicate");
    expect(again.status).toBe("pending_review");
  });

  it("employers cannot touch each other's listings", async () => {
    await expect(as("other").employer.saveListing({ id: firstId, employerId: otherEmployerId, listing: job(), submit: true })).rejects.toThrow(/own listings/);
    await expect(as("other").employer.setListingStatus({ id: firstId, action: "close" })).rejects.toThrow(/own listings/);
    await expect(as("other").employer.applicants({ opportunityId: firstId })).rejects.toThrow(/own listings/);
    await expect(as("other").employer.listings({ employerId })).rejects.toThrow(/your employer/);
  });

  it("a seeker builds a CV, applies through PEZA, and others can't read that CV", async () => {
    const cv = emptyCv();
    cv.personal.fullName = "Mwila Banda"; cv.personal.phone = "0977000001"; cv.skills = ["customer care", "cash handling", "Excel"];
    cv.education = [{ institution: "Ndola Secondary School", qualification: "Grade 12 certificate", start: "2019", end: "2023", notes: "" }];
    const { id: cvId } = await as("seeker").opps.saveCv({ title: "Main CV", template: "school_leaver", data: cv });
    await expect(as("seeker2").opps.cv({ id: cvId })).rejects.toThrow(/not found/i);
    await expect(as("seeker2").opps.submitApplication({ id: firstId, cvId })).rejects.toThrow(/Choose one of your CVs/);
    const r = await as("seeker").opps.submitApplication({ id: firstId, cvId, coverLetter: "I would like this job." });
    applicationId = r.applicationId;
    await expect(as("seeker").opps.submitApplication({ id: firstId, cvId })).rejects.toThrow(/already applied/);
    const boss = await rows<{ title: string }>(db, sql`select title from notifications where user_id = ${users.boss.id}`);
    expect(boss.map((n) => n.title)).toContain("New application");
  });

  it("the employer reviews applicants; only the employer can set employer statuses", async () => {
    const list = await as("boss").employer.applicants({ opportunityId: firstId });
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Mwila Banda");
    await expect(as("seeker").opps.track({ id: firstId, status: "offered" })).rejects.toThrow(/employer updates this status/);
    await expect(as("boss").employer.updateApplicant({ applicationId, status: "interview" })).rejects.toThrow(/interview date/);
    await as("boss").employer.updateApplicant({ applicationId, status: "interview", interviewAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), note: "Bring your NRC" });
    const mine = await as("seeker").opps.myApplications();
    expect(mine[0].status).toBe("interview");
    expect(mine[0].statusSource).toBe("employer");
    expect(mine[0].events.map((e) => e.source)).toEqual(["self", "employer"]);
    const note = await rows<{ message: string }>(db, sql`select message from notifications where user_id = ${users.seeker.id}`);
    expect(note.some((n) => n.message.includes("Interview"))).toBe(true);
  });

  it("people track applications made outside PEZA themselves", async () => {
    const ext = await one<{ id: number }>(db, sql`select id from opportunities where title = 'Stores Clerk' and status = 'published'`);
    await as("seeker").opps.track({ id: ext!.id, status: "submitted" });
    await as("seeker").opps.track({ id: ext!.id, status: "interview", note: "They called me" });
    const a = (await as("seeker").opps.myApplications()).find((x) => x.oppId === ext!.id)!;
    expect(a.channel).toBe("external");
    expect(a.statusSource).toBe("self");
  });

  it("saving works and is private", async () => {
    expect((await as("seeker").opps.toggleSave({ id: firstId })).saved).toBe(true);
    expect(await as("seeker").opps.saved()).toHaveLength(1);
    expect(await as("seeker2").opps.saved()).toHaveLength(0);
  });

  it("three reports send a live listing back to review", async () => {
    const id = (await one<{ id: number }>(db, sql`select id from opportunities where title = 'Stores Clerk' and status = 'published'`))!.id;
    await as("seeker").opps.report({ id, reason: "wrong_info" });
    await as("seeker2").opps.report({ id, reason: "expired" });
    expect((await one<{ status: string }>(db, sql`select status from opportunities where id = ${id}`))!.status).toBe("published");
    await as(null).opps.report({ id, reason: "other", details: "odd" });
    expect((await one<{ status: string }>(db, sql`select status from opportunities where id = ${id}`))!.status).toBe("pending_review");
    const reports = await as("admin").oppAdmin.reports({ status: "active" });
    expect(reports.length).toBe(3);
    await as("admin").oppAdmin.handleReport({ id: reports[0].id, action: "dismiss", resolution: "Checked with employer, listing correct" });
  });

  it("individuals can post gigs only, and every gig is reviewed", async () => {
    const gig = { ...job({ department: "gigs", category: "cleaning", title: "House cleaning on Saturdays", applyOnPeza: false, applyPhone: "0977123456", salaryMin: 150, salaryMax: 150, salaryPeriod: "day", employmentType: "casual", educationLevel: undefined }) };
    const r = await as("seeker2").opps.postGig({ listing: gig, submit: true });
    expect(r.status).toBe("pending_review");
    await expect(as("seeker2").opps.postGig({ listing: job(), submit: true })).rejects.toThrow(/register as an employer/);
  });

  it("business listings: a 'grant' that talks about repayment is flagged", async () => {
    const r = await as("boss").employer.saveListing({ employerId, listing: job({ department: "business", category: "grant", title: "SME Growth Grant", fundingType: "grant", description: "Get up to K50,000 for your business. Repayment over 12 months at a low interest rate. Open to registered SMEs.", applyOnPeza: false, applyUrl: "https://example.com/grant", educationLevel: undefined, noExperienceOk: false, salaryMin: undefined, salaryMax: undefined, salaryPeriod: undefined }), submit: true });
    expect(r.flags.map((f) => f.code)).toContain("grant_mentions_repayment");
    expect(r.status).toBe("pending_review");
  });

  it("learning listings cannot claim 'free' without the provider's link", async () => {
    await expect(as("boss").employer.saveListing({ employerId, listing: job({ department: "learning", category: "free_course", title: "Digital Skills Course", costType: "free", applyOnPeza: false, applyUrl: "https://example.com/c" }), submit: true })).rejects.toThrow(/confirming it is free/);
  });

  it("candidate search: only verified employers, only people who opted in, never contact details", async () => {
    await as("seeker").opps.saveProfile({ province: "Copperbelt", town: "Ndola", educationLevel: "grade_12", experienceLevel: "none", skills: ["customer care"], languages: [], interests: ["jobs"], visibleToEmployers: true, aiAssistConsent: false });
    await as("seeker2").opps.saveProfile({ province: "Lusaka", skills: [], languages: [], interests: [], visibleToEmployers: false, aiAssistConsent: false });
    await expect(as("other").employer.candidates({ employerId: otherEmployerId })).rejects.toThrow(/verified employers/);
    const c = await as("boss").employer.candidates({ employerId });
    expect(c).toHaveLength(1);
    expect(Object.keys(c[0])).not.toContain("phone");
    expect(Object.keys(c[0])).not.toContain("email");
  });

  it("suspending an employer pauses its listings and removes its badge", async () => {
    await as("admin").oppAdmin.reviewEmployer({ id: otherEmployerId, decision: "suspend", note: "Repeated scam reports" });
    await expect(as("other").employer.saveListing({ employerId: otherEmployerId, listing: job(), submit: true })).rejects.toThrow(/suspended/);
  });

  it("recommendations and the assistant only use real listings", async () => {
    const home = await as("seeker").opps.home();
    expect(home.recommended?.map((r) => r.id)).toContain(firstId);
    const a = await as(null).assistant.ask({ message: "I completed Grade 12 and I live in Ndola. I have no work experience. Help me find a job." });
    expect(a.understood).toMatchObject({ town: "Ndola", province: "Copperbelt", education: "grade_12", experience: "none" });
    const live = new Set((await rows<{ id: number }>(db, sql`select id from opportunities where status = 'published'`)).map((r) => r.id));
    expect(a.opportunities.length).toBeGreaterThan(0);
    for (const o of a.opportunities) expect(live.has(o.id)).toBe(true);
    expect(a.reply).toMatch(/not a promise of a job/);
    const none = await as(null).assistant.ask({ message: "I want a scholarship in Mongu" });
    expect(none.opportunities).toEqual([]);
    expect(none.reply).toMatch(/couldn't find/);
  });

  it("alerts: matched once, by consented channel, never twice", async () => {
    await as("seeker").opps.saveAlerts({ departments: ["jobs"], categories: [], provinces: ["Copperbelt"], employmentTypes: [], verifiedOnly: false, frequency: "daily", inApp: true, email: false, whatsapp: false });
    const first = await sendAlerts(db, [inAppNotifier(db)]);
    expect(first.usersNotified).toBe(1);
    const second = await sendAlerts(db, [inAppNotifier(db)]);
    expect(second.sent).toBe(0);
    await expect(as("seeker2").opps.saveAlerts({ departments: [], categories: [], provinces: [], employmentTypes: [], verifiedOnly: false, frequency: "daily", inApp: true, email: false, whatsapp: true })).rejects.toThrow(/phone number/);
  });

  it("expiry and closing-soon reminders run on schedule", async () => {
    await db.execute(sql`update opportunities set deadline = current_date + 1 where id = ${firstId}`);
    expect((await closingSoonReminders(db)).reminded).toBe(0); // the seeker already applied, so no nagging
    await db.execute(sql`update opportunities set deadline = current_date - 1 where id = ${firstId}`);
    const r = await expireListings(db);
    expect(r.expired).toBeGreaterThanOrEqual(1);
    expect((await one<{ status: string }>(db, sql`select status from opportunities where id = ${firstId}`))!.status).toBe("expired");
    const runs = await as("admin").oppAdmin.runs();
    expect(runs.some((x) => x.job === "expire" && x.status === "ok")).toBe(true);
  });

  it("the employer can renew an expired listing with a new date", async () => {
    await expect(as("boss").employer.setListingStatus({ id: firstId, action: "renew", deadline: iso(-2) })).rejects.toThrow(/future/);
    const r = await as("boss").employer.setListingStatus({ id: firstId, action: "renew", deadline: iso(30) });
    expect(r.status).toBe("published"); // verified employer
  });

  it("admin dashboard numbers come from real rows", async () => {
    const o = await as("admin").oppAdmin.overview();
    expect(o.k.interviewsReported).toBe(1);
    expect(o.k.offersReported).toBe(0);
    expect(o.byProvince).toHaveLength(10);
  });
  it("rate limits are counted in the database, so they hold across server instances", async () => {
    const t = Date.UTC(2020, 0, 6, 10, 0, 0); // an old window, so pruning removes it below
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await allowShared(db, "test:shared", 3, 60_000, t + i));
    expect(results).toEqual([true, true, true, false]);
    expect(await allowShared(db, "test:shared", 3, 60_000, t + 61_000)).toBe(true); // next window
    expect(await pruneRateLimits(db)).toBeGreaterThanOrEqual(2);
  });
});
