import type { jsPDF as JsPdf } from "jspdf";
import { CV_TEMPLATES, type CvData, type CvTemplate, type CvSection } from "../../shared/cv";

// Builds a real, text-based A4 PDF from the CV (selectable text, ATS-friendly),
// with the same section order and wording as the on-screen CvDocument.
// jsPDF is loaded only when someone downloads, so it never weighs on page loads.

const MARGIN = 18; // mm
const PAGE_W = 210;
const PAGE_H = 297;
const WIDTH = PAGE_W - MARGIN * 2;

export async function buildCvPdf(cv: CvData, template: CvTemplate): Promise<JsPdf> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  let y = MARGIN;

  const ensure = (h: number) => { if (y + h > PAGE_H - MARGIN) { doc.addPage(); y = MARGIN; } };
  const text = (s: string, opts: { size?: number; bold?: boolean; color?: number; gap?: number; indent?: number } = {}) => {
    if (!s.trim()) return;
    doc.setFont("times", opts.bold ? "bold" : "normal");
    doc.setFontSize(opts.size ?? 10.5);
    doc.setTextColor(opts.color ?? 20);
    const lineH = (opts.size ?? 10.5) * 0.42;
    for (const line of doc.splitTextToSize(s, WIDTH - (opts.indent ?? 0)) as string[]) {
      ensure(lineH);
      doc.text(line, MARGIN + (opts.indent ?? 0), y);
      y += lineH;
    }
    y += opts.gap ?? 0.8;
  };
  /** A bold line with a right-aligned date range. */
  const row = (left: string, right: string) => {
    ensure(5);
    doc.setFont("times", "bold"); doc.setFontSize(10.5); doc.setTextColor(20);
    const rightW = right ? doc.getTextWidth(right) + 4 : 0;
    const lines = doc.splitTextToSize(left, WIDTH - rightW) as string[];
    doc.text(lines[0] ?? "", MARGIN, y);
    if (right) { doc.setFont("times", "normal"); doc.setTextColor(90); doc.text(right, PAGE_W - MARGIN, y, { align: "right" }); }
    y += 4.4;
    for (const extra of lines.slice(1)) { doc.setFont("times", "bold"); doc.setTextColor(20); ensure(4.4); doc.text(extra, MARGIN, y); y += 4.4; }
  };
  const heading = (s: string) => {
    ensure(12);
    y += 3;
    doc.setFont("times", "bold"); doc.setFontSize(10); doc.setTextColor(40);
    doc.text(s.toUpperCase(), MARGIN, y, { charSpace: 0.4 });
    y += 1.6;
    doc.setDrawColor(190); doc.setLineWidth(0.3); doc.line(MARGIN, y, PAGE_W - MARGIN, y);
    y += 4.2;
  };
  const range = (a: string, b: string) => [a, b].filter(Boolean).join(" - ");

  // Header
  text(cv.personal.fullName || "Your name", { size: 20, bold: true, gap: 1.5 });
  text(cv.personal.headline, { size: 12, color: 60, gap: 1 });
  const contact = [cv.personal.phone, cv.personal.email, [cv.personal.town, cv.personal.province].filter(Boolean).join(", ")].filter(Boolean);
  text(contact.join("  |  "), { size: 10, color: 90, gap: 1 });

  const sections: Record<CvSection, () => void> = {
    summary: () => { if (!cv.summary) return; heading("Profile"); text(cv.summary); },
    education: () => {
      if (!cv.education.length) return;
      heading("Education");
      for (const e of cv.education) { row(e.qualification, range(e.start, e.end)); text(e.institution, { gap: 0.3 }); text(e.notes, { color: 90 }); y += 1.2; }
    },
    experience: () => {
      if (!cv.experience.length) return;
      heading(template === "school_leaver" ? "Experience & volunteering" : "Work experience");
      for (const e of cv.experience) {
        row(e.role, range(e.start, e.current ? "Present" : e.end));
        text(e.organisation, { gap: 0.6 });
        for (const d of e.duties.filter(Boolean)) text(`•  ${d}`, { indent: 3, gap: 0.3 });
        y += 1.6;
      }
    },
    skills: () => { const s = cv.skills.filter(Boolean); if (!s.length) return; heading(template === "career_change" ? "Transferable skills" : "Skills"); text(s.join(", ")); },
    certifications: () => {
      if (!cv.certifications.length) return;
      heading("Certificates & licences");
      for (const c of cv.certifications) text(`•  ${c.name}${c.issuer ? `, ${c.issuer}` : ""}${c.year ? ` (${c.year})` : ""}`, { indent: 3, gap: 0.3 });
    },
    languages: () => {
      if (cv.languages.length) { heading("Languages"); text(cv.languages.map((l) => `${l.name}${l.level ? ` (${l.level})` : ""}`).join(", ")); }
      if (cv.activities) { heading("Activities"); text(cv.activities); }
    },
    references: () => {
      heading("References");
      if (cv.referencesOnRequest || !cv.references.length) { text("Available on request."); return; }
      for (const r of cv.references) text(`${r.name}${r.role ? `, ${r.role}` : ""}${r.organisation ? `, ${r.organisation}` : ""}${r.phone ? `  |  ${r.phone}` : ""}${r.email ? `  |  ${r.email}` : ""}`, { gap: 1 });
    },
  };
  for (const s of CV_TEMPLATES[template].order as readonly CvSection[]) sections[s]();
  return doc;
}

export function cvFileName(cv: CvData) {
  const base = (cv.personal.fullName || "my").trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "my";
  return `${base}-CV.pdf`;
}

/** Builds the PDF and saves it to the device. */
export async function downloadCvPdf(cv: CvData, template: CvTemplate) {
  const doc = await buildCvPdf(cv, template);
  doc.save(cvFileName(cv));
}
