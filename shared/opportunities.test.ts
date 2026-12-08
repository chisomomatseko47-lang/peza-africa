import { describe, it, expect } from "vitest";
import { formatPay, deadlineLabel, daysLeft, educationFits, provinceOf, PROVINCE_KEYS } from "./opportunities.js";
import { parseRequest, scoreMatch } from "./matching.js";
import { draftCoverLetter, emptyCv, cvGaps, cvDataSchema } from "./cv.js";

describe("opportunities vocabulary", () => {
  it("has all ten provinces", () => expect(PROVINCE_KEYS).toHaveLength(10));
  it("finds provinces for towns", () => { expect(provinceOf("ndola")).toBe("Copperbelt"); expect(provinceOf("Mpika")).toBe("Muchinga"); expect(provinceOf("Nairobi")).toBeNull(); });
  it("formats pay honestly", () => {
    expect(formatPay({ salaryMin: 3500, salaryMax: 4500, salaryPeriod: "month" })).toBe("K3,500–K4,500 per month");
    expect(formatPay({ salaryMin: 150, salaryMax: 150, salaryPeriod: "day" })).toBe("K150 per day");
    expect(formatPay({ salaryMin: null, salaryMax: null })).toBeNull();
    expect(formatPay({ salaryMax: 900, salaryPeriod: "week" })).toBe("Up to K900 per week");
  });
  it("counts deadlines in Lusaka days", () => {
    const now = new Date("2026-12-07T10:00:00+02:00");
    expect(daysLeft("2026-12-07", now)).toBe(0);
    expect(daysLeft("2026-12-08", now)).toBe(1);
    expect(daysLeft("2026-12-06", now)).toBe(-1);
    expect(deadlineLabel("2026-12-07", now)?.text).toBe("Closes today");
    expect(deadlineLabel("2026-12-06", now)?.closed).toBe(true);
    expect(deadlineLabel("2026-12-12", now)?.text).toBe("5 days left");
  });
  it("never excludes on missing information", () => {
    expect(educationFits(null, "grade_9")).toBe(true);
    expect(educationFits("diploma", null)).toBe(true);
    expect(educationFits("diploma", "grade_12")).toBe(false);
    expect(educationFits("grade_12", "bachelors")).toBe(true);
  });
});

describe("reading requests", () => {
  it("understands the examples from the brief", () => {
    expect(parseRequest("I completed Grade 12 and I live in Ndola. I have no work experience. Help me find a job.")).toMatchObject({ town: "Ndola", province: "Copperbelt", education: "grade_12", experience: "none" });
    expect(parseRequest("I am a university graduate looking for an internship in Lusaka.")).toMatchObject({ department: "internships", town: "Lusaka", education: "bachelors" });
    const e = parseRequest("I am a qualified electrician looking for work on the Copperbelt.");
    expect(e).toMatchObject({ province: "Copperbelt", categoryHint: "electrical" });
    expect(e.keywords).toContain("electrician");
    expect(parseRequest("I want to learn a skill that can help me earn money.")).toMatchObject({ department: "learning", wantsLearning: true });
  });
  it("handles provinces, remote work and CV requests", () => {
    expect(parseRequest("jobs in north-western province").province).toBe("North-Western");
    expect(parseRequest("any remote work from home?").remote).toBe(true);
    expect(parseRequest("help me write a CV").wantsCv).toBe(true);
  });
});

describe("matching", () => {
  it("explains fit without deciding for the person", () => {
    const m = scoreMatch({ department: "jobs", category: "retail", title: "Cashier", province: "Copperbelt", town: "Ndola", educationLevel: "diploma", noExperienceOk: true }, { province: "Copperbelt", town: "Ndola", educationLevel: "grade_12", experienceLevel: "none" });
    expect(m.reasons[0]).toMatch(/Ndola/);
    expect(m.gaps[0]).toMatch(/Diploma/);
  });
});

describe("CVs and cover letters", () => {
  it("validates and fills defaults", () => { const cv = cvDataSchema.parse({}); expect(cv.skills).toEqual([]); expect(cvGaps(cv).length).toBeGreaterThan(2); });
  it("drafts a letter only from what the person wrote", () => {
    const cv = emptyCv();
    cv.personal.fullName = "Mwila Banda"; cv.personal.phone = "0977000001"; cv.skills = ["customer care", "Excel"];
    const letter = draftCoverLetter(cv, { title: "Cashier", organisationName: "Shoprite", town: "Kitwe" }, { today: new Date("2026-12-07") });
    expect(letter).toContain("Cashier position at Shoprite in Kitwe");
    expect(letter).toContain("customer care and Excel");
    expect(letter).toContain("start of my career");
    expect(letter).not.toMatch(/university|degree|years of experience/i);
    expect(letter.trim().endsWith("Mwila Banda")).toBe(true);
  });
});
