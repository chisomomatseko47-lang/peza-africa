import { describe, expect, it } from "vitest";
import { CHANGE_OF_MIND_DAYS, RETURN_POLICY, RETURN_POLICY_SUMMARY } from "./returnPolicy";
import { returnsBody, staticPage, renderBody } from "../server/lib/seo";

const text = [...RETURN_POLICY_SUMMARY, ...RETURN_POLICY.flatMap((s) => [s.heading, ...(s.paragraphs ?? []), ...(s.bullets ?? [])])].join(" ");

describe("returns policy", () => {
  it("states the legal minimums: 7-day change of mind, refund or replacement for faulty goods", () => {
    expect(CHANGE_OF_MIND_DAYS).toBeGreaterThanOrEqual(7);
    expect(text).toMatch(/replacement/i);
    expect(text).toMatch(/full refund/i);
    expect(text).toMatch(/Competition and Consumer Protection Act, 2010/);
    expect(text).toMatch(/Electronic Communications and Transactions Act, 2021/);
  });
  it("never claims more than we can show", () => {
    expect(text).not.toMatch(/lawyer|attorney|guarantee|best|#1|no questions asked/i);
  });
  it("names the business behind Peza and a phone number", () => {
    expect(text).toContain("Peza is run by Kivara Technologies");
    expect(text).toContain("+260 57 332 2357");
  });
  it("has unique section ids for the page anchors", () => {
    const ids = RETURN_POLICY.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("is an indexable page with the full text in the server-rendered body", () => {
    const page = staticPage("returns");
    expect(page.status).toBe(200);
    expect(page.noindex).toBeFalsy();
    const html = renderBody(returnsBody());
    expect(html).toContain("<h1>Returns and refunds policy</h1>");
    expect(html).toContain("Faulty, damaged or not as described");
    expect(html).toContain('<a href="/returns">');
  });
});
