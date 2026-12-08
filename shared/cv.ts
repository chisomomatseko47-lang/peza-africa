// CVs, cover letters and interview preparation.
// Everything here is built ONLY from what the person typed. Nothing invents
// qualifications, jobs, dates or referees.

import { z } from "zod";

export const CV_TEMPLATES = {
  school_leaver: { label: "School leaver", blurb: "No work history yet? Lead with school, skills and activities.", order: ["summary", "education", "skills", "experience", "certifications", "languages", "references"] },
  graduate: { label: "Graduate", blurb: "Lead with your qualification, then attachments and projects.", order: ["summary", "education", "experience", "skills", "certifications", "languages", "references"] },
  professional: { label: "Experienced professional", blurb: "Lead with your work history and results.", order: ["summary", "experience", "skills", "education", "certifications", "languages", "references"] },
  trades: { label: "Skilled trades", blurb: "Lead with trade certificates, skills and jobs you've done.", order: ["summary", "skills", "certifications", "experience", "education", "languages", "references"] },
  career_change: { label: "Career changer", blurb: "Lead with transferable skills, then experience.", order: ["summary", "skills", "experience", "education", "certifications", "languages", "references"] },
} as const;
export type CvTemplate = keyof typeof CV_TEMPLATES;
export const CV_TEMPLATE_KEYS = Object.keys(CV_TEMPLATES) as [CvTemplate, ...CvTemplate[]];
export type CvSection = (typeof CV_TEMPLATES)[CvTemplate]["order"][number];

const s = (max: number) => z.string().trim().max(max);
export const cvDataSchema = z.object({
  personal: z.object({
    fullName: s(120).default(""),
    headline: s(140).default(""),
    phone: s(30).default(""),
    email: s(160).default(""),
    town: s(80).default(""),
    province: s(40).default(""),
  }).default({ fullName: "", headline: "", phone: "", email: "", town: "", province: "" }),
  summary: s(1200).default(""),
  education: z.array(z.object({ institution: s(160), qualification: s(160), start: s(20).default(""), end: s(20).default(""), notes: s(400).default("") })).max(12).default([]),
  experience: z.array(z.object({ role: s(120), organisation: s(160), start: s(20).default(""), end: s(20).default(""), current: z.boolean().default(false), duties: z.array(s(300)).max(10).default([]) })).max(15).default([]),
  skills: z.array(s(60)).max(30).default([]),
  certifications: z.array(z.object({ name: s(160), issuer: s(160).default(""), year: s(10).default("") })).max(15).default([]),
  languages: z.array(z.object({ name: s(40), level: s(40).default("") })).max(10).default([]),
  activities: s(800).default(""),
  references: z.array(z.object({ name: s(120), role: s(120).default(""), organisation: s(160).default(""), phone: s(30).default(""), email: s(160).default("") })).max(4).default([]),
  referencesOnRequest: z.boolean().default(true),
});
export type CvData = z.infer<typeof cvDataSchema>;
export const emptyCv = (): CvData => cvDataSchema.parse({});

/** Sections with nothing in them, so the builder can nudge (never fill in). */
export function cvGaps(cv: CvData): string[] {
  const g: string[] = [];
  if (!cv.personal.fullName) g.push("Add your full name");
  if (!cv.personal.phone && !cv.personal.email) g.push("Add a phone number or email so employers can reach you");
  if (!cv.summary) g.push("Write 2–3 sentences about yourself and the work you want");
  if (cv.education.length === 0) g.push("Add your school or college, even if you didn't finish");
  if (cv.skills.length < 3) g.push("List at least 3 skills (e.g. customer care, Microsoft Word, driving)");
  return g;
}

// ── Cover letters ────────────────────────────────────────────────────────────

export interface LetterTarget { title: string; organisationName: string; town?: string | null }

/** A plain, honest cover letter draft from the person's own CV. They edit it before sending. */
export function draftCoverLetter(cv: CvData, target: LetterTarget, opts: { today?: Date } = {}): string {
  const name = cv.personal.fullName || "[Your name]";
  const date = (opts.today ?? new Date()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const latestEdu = cv.education[0];
  const latestJob = cv.experience[0];
  const skills = cv.skills.slice(0, 4);

  const intro = `I am writing to apply for the ${target.title} position at ${target.organisationName}${target.town ? ` in ${target.town}` : ""}.`;
  const background: string[] = [];
  if (latestJob) background.push(`I ${latestJob.current ? "currently work" : "have worked"} as ${/^[aeiou]/i.test(latestJob.role) ? "an" : "a"} ${latestJob.role} at ${latestJob.organisation}${latestJob.duties[0] ? `, where my work includes ${lowerFirst(latestJob.duties[0]).replace(/\.$/, "")}` : ""}.`);
  if (latestEdu) background.push(`I ${latestEdu.end && !/present|now|current/i.test(latestEdu.end) ? "completed" : "am studying for"} ${latestEdu.qualification} at ${latestEdu.institution}.`);
  if (!latestJob && !latestEdu && cv.summary) background.push(cv.summary);
  const skillLine = skills.length ? `I bring skills in ${listJoin(skills)}, which I believe are relevant to this role.` : "";
  const firstJob = !latestJob ? "Although I am at the start of my career, I am reliable, eager to learn and ready to work hard." : "";
  const close = `I would welcome the opportunity to discuss how I can contribute to ${target.organisationName}. I can be reached on ${[cv.personal.phone, cv.personal.email].filter(Boolean).join(" or ") || "[your phone or email]"}. Thank you for considering my application.`;

  return [date, "", "Dear Hiring Manager,", "", intro, "", [background.join(" "), skillLine, firstJob].filter(Boolean).join(" "), "", close, "", "Yours faithfully,", "", name].join("\n");
}
const lowerFirst = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const listJoin = (a: string[]) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

// ── Interview preparation ───────────────────────────────────────────────────

export const INTERVIEW_GENERAL = [
  { q: "Tell us about yourself.", tip: "Two minutes: where you're from, what you studied or have done, and why you want this job. Practise it out loud." },
  { q: "Why do you want to work here?", tip: "Mention something specific about the organisation. Read their website or ask people who know them." },
  { q: "What are your strengths?", tip: "Pick two and give a real example of each, e.g. how you handled customers at a family shop." },
  { q: "What is a weakness you are working on?", tip: "Be honest, then say what you are doing to improve it." },
  { q: "Tell us about a time you solved a problem.", tip: "Use STAR: Situation, Task, Action, Result. School, church or community examples count." },
  { q: "Where do you see yourself in five years?", tip: "Show you want to grow, ideally with them." },
  { q: "Do you have any questions for us?", tip: "Always ask one, e.g. 'What does a normal day look like?' or 'How will my work be measured?'" },
];
export const INTERVIEW_BY_DEPARTMENT: Record<string, { q: string; tip: string }[]> = {
  jobs: [{ q: "How do you handle pressure and deadlines?", tip: "Give an example where you planned your time and delivered." }, { q: "What salary are you expecting?", tip: "Research the range first. Give a range, and say you're open to discussion." }],
  internships: [{ q: "What did you learn in your studies that applies here?", tip: "Link one or two courses or projects to the work they do." }, { q: "What do you hope to learn from this programme?", tip: "Name skills you want to build and show you'll take it seriously." }],
  gigs: [{ q: "Can you show examples of work you've done?", tip: "Keep photos of past jobs on your phone, with permission from clients." }, { q: "How do you price your work?", tip: "Know your costs (transport, materials, time) before you quote." }],
  learning: [{ q: "Why do you deserve this scholarship?", tip: "Talk about your goals, your effort so far and how you'll use what you learn for your community." }],
  business: [{ q: "How will you use the money and how will you measure success?", tip: "Bring simple numbers: costs, expected sales, and what changes in 12 months." }],
};
export const INTERVIEW_DAY_TIPS = [
  "Arrive 15 minutes early. Plan transport the day before.",
  "Bring copies of your CV, NRC and certificates in a clean folder.",
  "Dress neatly. Clean and tidy matters more than expensive.",
  "Switch your phone to silent.",
  "Genuine employers do not ask you to pay for an interview, training or a uniform before you start.",
];
