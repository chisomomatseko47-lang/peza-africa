import { describe, it, expect } from "vitest";
import { buildCvPdf, cvFileName } from "./cvPdf";
import { emptyCv } from "../../shared/cv";

describe("CV PDF", () => {
  it("builds a real PDF with the CV's text, across pages when long", async () => {
    const cv = emptyCv();
    cv.personal.fullName = "Mwila Banda";
    cv.personal.phone = "0977 000 000";
    cv.summary = "Reliable school leaver.";
    cv.experience = Array.from({ length: 15 }, (_, i) => ({ role: `Shop assistant ${i}`, organisation: "Kitwe Market", start: "2024", end: "2025", current: false, duties: ["Served customers", "Kept stock records", "Handled cash and mobile money", "Opened and closed the stall"] }));
    const doc = await buildCvPdf(cv, "school_leaver");
    const bytes = doc.output("arraybuffer");
    const head = new TextDecoder().decode(bytes.slice(0, 5));
    expect(head).toBe("%PDF-");
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    expect(doc.output()).toContain("Mwila Banda");
  });
  it("names the file after the person", () => {
    const cv = emptyCv(); cv.personal.fullName = "Chanda Mulenga";
    expect(cvFileName(cv)).toBe("Chanda-Mulenga-CV.pdf");
    expect(cvFileName(emptyCv())).toBe("my-CV.pdf");
  });
});
