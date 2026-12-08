import { describe, it, expect } from "vitest";
import { checkListing, riskScore, decideInitialStatus, dedupeKey, isFetchableUrl, checkLink, monthlyEquivalent } from "./opportunityChecks.js";

const base = { department: "jobs", title: "Cashier", organisationName: "Shoprite", employerKind: "company", description: "Handle the till and serve customers at our Kitwe store. Full training provided for the right person.", howToApply: "Apply online", requirements: [] };
const codes = (o: object) => checkListing({ ...base, ...o }, "2026-12-07").map((f) => f.code);

describe("checkListing", () => {
  it("passes an ordinary listing", () => expect(codes({})).toEqual([]));
  it("catches fees in many phrasings", () => {
    for (const t of ["Pay a registration fee of K200", "processing fee required", "send K150 via Airtel Money to secure your slot", "Medical fees apply before start", "deposit of K500 required"])
      expect(codes({ description: `${base.description} ${t}` })).toContain("fee_requested");
  });
  it("does not treat course fees as job scams", () => expect(codes({ department: "learning", costType: "paid", description: `${base.description} Tuition fees of K2,000 per term.` })).not.toContain("fee_requested"));
  it("flags guaranteed outcomes, pressure and ID requests", () => {
    const c = codes({ description: `${base.description} 100% guaranteed job. Limited slots, act now! Send a copy of your NRC on WhatsApp.` });
    expect(c).toEqual(expect.arrayContaining(["guaranteed_outcome", "pressure_tactics", "id_upfront"]));
  });
  it("flags personal email for organisations but not for individuals", () => {
    expect(codes({ applyEmail: "shoprite.jobs@gmail.com" })).toContain("personal_email");
    expect(codes({ applyEmail: "me@gmail.com", employerKind: "individual" })).not.toContain("personal_email");
  });
  it("flags contradictory experience and unrealistic no-experience pay", () => {
    expect(codes({ noExperienceOk: true, description: `${base.description} Minimum 5 years of relevant experience.` })).toContain("contradictory_experience");
    expect(codes({ noExperienceOk: true, salaryMax: 2000, salaryPeriod: "day" })).toContain("pay_unusually_high");
    expect(codes({ noExperienceOk: true, salaryMax: 4000, salaryPeriod: "month" })).not.toContain("pay_unusually_high");
  });
  it("flags link shorteners, past deadlines, grants with repayment and unconfirmed free courses", () => {
    expect(codes({ applyUrl: "https://bit.ly/abc" })).toContain("short_link");
    expect(codes({ deadline: "2026-12-01" })).toContain("deadline_passed");
    expect(codes({ department: "business", fundingType: "grant", description: `${base.description} Repayment over 6 months.` })).toContain("grant_mentions_repayment");
    expect(codes({ department: "learning", costType: "free" })).toContain("free_unconfirmed");
  });
  it("scores and never auto-publishes anything flagged or unverified", () => {
    const f = checkListing({ ...base, description: "Pay a registration fee" }, "2026-12-07");
    expect(riskScore(f)).toBeGreaterThanOrEqual(40);
    expect(decideInitialStatus({ employerVerified: true, flags: f, submit: true })).toBe("pending_review");
    expect(decideInitialStatus({ employerVerified: false, flags: [], submit: true })).toBe("pending_review");
    expect(decideInitialStatus({ employerVerified: true, flags: [], submit: true })).toBe("published");
    expect(decideInitialStatus({ employerVerified: true, flags: [], submit: false })).toBe("draft");
  });
});

describe("helpers", () => {
  it("dedupe keys ignore company suffixes and punctuation", () => {
    expect(dedupeKey({ organisationName: "Zambeef Products PLC", title: "Sales Rep!", town: "Lusaka" })).toBe(dedupeKey({ organisationName: "zambeef products", title: "sales rep", town: "lusaka" }));
    expect(dedupeKey({ organisationName: "A", title: "B", workMode: "remote", town: "Ndola" })).toMatch(/\|remote$/);
  });
  it("monthly pay equivalents", () => { expect(monthlyEquivalent(100, "day")).toBe(2200); expect(monthlyEquivalent(1, "bogus")).toBeNull(); });
  it("refuses internal addresses", () => {
    for (const u of ["http://localhost/x", "http://127.0.0.1", "http://10.0.0.5", "http://192.168.1.1", "http://169.254.169.254/latest", "ftp://x.com", "https://user:pw@x.com", "http://[::1]/"]) expect(isFetchableUrl(u)).toBe(false);
    expect(isFetchableUrl("https://jobs.example.com/apply")).toBe(true);
  });
  it("checkLink treats 404 as broken and sign-in walls as ok", async () => {
    const f = (status: number) => (async () => new Response(null, { status })) as unknown as typeof fetch;
    expect(await checkLink("https://x.example/a", f(200))).toBe("ok");
    expect(await checkLink("https://x.example/a", f(404))).toBe("broken");
    expect(await checkLink("https://x.example/a", f(401))).toBe("ok");
    expect(await checkLink("http://localhost/a", f(200))).toBe("skipped");
    expect(await checkLink("https://x.example/a", (async () => { throw new Error("down"); }) as unknown as typeof fetch)).toBe("broken");
  });
});
