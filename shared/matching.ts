// Matching people to opportunities, and reading plain-language requests.
// Pure functions: used by the server for recommendations, alerts and the
// career assistant. Nothing here decides whether someone "qualifies": it only
// explains how a listing lines up with what the person told us.

import { DEPARTMENTS, EDUCATION, PROVINCES, educationFits, type Department, type Education, type Experience } from "./opportunities.js";

export interface SeekerForMatch {
  province?: string | null;
  town?: string | null;
  educationLevel?: string | null;
  experienceLevel?: string | null;
  skills?: string[];
  interests?: string[]; // department keys or category keys
}
export interface OppForMatch {
  department: string;
  category: string;
  title: string;
  description?: string | null;
  requirements?: string[];
  province?: string | null;
  town?: string | null;
  workMode?: string | null;
  nationwide?: boolean;
  educationLevel?: string | null;
  experienceLevel?: string | null;
  noExperienceOk?: boolean;
}

const EXP_RANK: Record<string, number> = { none: 0, entry: 1, mid: 2, senior: 3 };

export function scoreMatch(o: OppForMatch, s: SeekerForMatch): { score: number; reasons: string[]; gaps: string[] } {
  let score = 0;
  const reasons: string[] = [], gaps: string[] = [];

  if (o.workMode === "remote") { score += 15; reasons.push("Remote: work from anywhere"); }
  else if (o.nationwide) { score += 15; reasons.push("Open across Zambia"); }
  else if (s.town && o.town && s.town.toLowerCase() === o.town.toLowerCase()) { score += 40; reasons.push(`In ${o.town}, where you live`); }
  else if (s.province && o.province === s.province) { score += 30; reasons.push(`In ${o.province} Province`); }
  else if (s.province && o.province) { gaps.push(`Based in ${o.town ?? o.province}, not ${s.town ?? s.province}`); }

  if (o.educationLevel && s.educationLevel) {
    if (educationFits(o.educationLevel, s.educationLevel)) { score += 20; reasons.push("Matches your education level"); }
    else gaps.push(`Asks for ${EDUCATION[o.educationLevel as Education]?.label ?? o.educationLevel}; you told us ${EDUCATION[s.educationLevel as Education]?.label ?? s.educationLevel}`);
  } else if (!o.educationLevel) score += 5;

  const need = o.noExperienceOk ? 0 : EXP_RANK[o.experienceLevel ?? ""] ?? null;
  const have = EXP_RANK[s.experienceLevel ?? ""] ?? null;
  if (o.noExperienceOk) { score += have === 0 ? 20 : 8; reasons.push("No experience needed"); }
  else if (need !== null && have !== null) {
    if (have >= need) { score += 15; reasons.push("Matches your experience"); }
    else gaps.push(`Looks for ${o.experienceLevel} experience`);
  }

  const hay = [o.title, o.description ?? "", ...(o.requirements ?? [])].join(" ").toLowerCase();
  const hits = (s.skills ?? []).filter((k) => k.trim().length > 2 && hay.includes(k.trim().toLowerCase()));
  if (hits.length) { score += Math.min(24, hits.length * 8); reasons.push(`Uses your skills: ${hits.slice(0, 3).join(", ")}`); }

  if (s.interests?.includes(o.department) || s.interests?.includes(o.category)) { score += 15; reasons.push("In an area you're interested in"); }
  return { score, reasons, gaps };
}

// ── Reading a request in plain language ─────────────────────────────────────

export interface ParsedRequest {
  department?: Department;
  categoryHint?: string;
  province?: string;
  town?: string;
  education?: Education;
  experience?: Experience;
  remote?: boolean;
  wantsCv?: boolean;
  wantsInterview?: boolean;
  wantsLearning?: boolean;
  keywords: string[];
}

const DEPT_WORDS: [RegExp, Department][] = [
  [/\b(intern(ship)?s?|attachment|graduate\s+(trainee|programme|program)|apprentice(ship)?|school\s+leaver\s+programme)\b/i, "internships"],
  [/\b(scholarships?|bursar(y|ies)|courses?|learn|training|tevet|certificat(e|ion)s?\s+course|study|skills?\s+(to|that)|free\s+online)\b/i, "learning"],
  [/\b(grants?|loans?|tenders?|funding|startup|start-up|my\s+business|sme|investor|accelerator|incubator|supplier)\b/i, "business"],
  [/\b(gigs?|side\s+hustle|piece\s?work|part[-\s]time\s+money|extra\s+(money|income)|casual\s+(work|labour)|freelanc\w*|earn\s+(some\s+)?money)\b/i, "gigs"],
];
const TRADE_WORDS: Record<string, string> = {
  electrician: "electrical", electrical: "electrical", plumber: "plumbing", plumbing: "plumbing", cleaner: "cleaning", cleaning: "cleaning",
  driver: "logistics", delivery: "delivery", photographer: "photography", designer: "design", nurse: "healthcare", teacher: "education",
  accountant: "banking", accounting: "banking", farmer: "agriculture", farming: "agriculture", miner: "mining", mining: "mining",
  developer: "technology", programmer: "technology", builder: "construction", bricklayer: "construction", welder: "skilled", chef: "hospitality", cook: "hospitality",
};
const STOP = new Set("i im i'm am a an the and or to for in on at of my me with have has had no not job jobs work find help looking look want need can you please some any live living from just completed finished done get who where what how is are was been do does it that this there their they we our your yours its into about as by be also am".split(" "));

export function parseRequest(text: string): ParsedRequest {
  const t = ` ${text.toLowerCase().replace(/[’']/g, "'")} `;
  const out: ParsedRequest = { keywords: [] };

  for (const [re, d] of DEPT_WORDS) if (re.test(t)) { out.department = d; break; }
  if (/\b(cv|resume|résumé|curriculum)\b/i.test(t)) out.wantsCv = true;
  if (/\binterview/i.test(t)) out.wantsInterview = true;
  if (/\b(learn|skill|course|train)/i.test(t)) out.wantsLearning = true;
  if (/\b(remote|work from home|online job|anywhere)\b/i.test(t)) out.remote = true;

  for (const [province, towns] of Object.entries(PROVINCES)) {
    for (const town of towns) if (new RegExp(`\\b${town.toLowerCase().replace(/[-']/g, "[-' ]?")}\\b`).test(t)) { out.town = town; out.province = province; break; }
    if (out.town) break;
  }
  if (!out.province) for (const p of Object.keys(PROVINCES)) if (new RegExp(`\\b${p.toLowerCase().replace("-", "[- ]?")}\\b`).test(t)) { out.province = p; break; }
  // "Lusaka" as a town also names the province; keep both.

  if (/\b(no|without)\s+(formal\s+)?(qualifications?|education|certificates?|schooling)\b/.test(t)) out.education = "none";
  else if (/\b(phd|doctorate)\b/.test(t)) out.education = "doctorate";
  else if (/\b(masters?|msc|mba)\b/.test(t)) out.education = "masters";
  else if (/\b(degree|bachelor'?s?|university\s+graduate|graduated\s+from\s+university|bsc|ba)\b/.test(t)) out.education = "bachelors";
  else if (/\bdiploma\b/.test(t)) out.education = "diploma";
  else if (/\bcertificate\b/.test(t)) out.education = "certificate";
  else if (/\b(grade\s*12|form\s*5|school\s+leaver|completed\s+(secondary|high)\s+school|matric)\b/.test(t)) out.education = "grade_12";
  else if (/\bgrade\s*9\b/.test(t)) out.education = "grade_9";
  else if (/\bgrade\s*7\b/.test(t)) out.education = "grade_7";
  else if (/\bgraduate\b/.test(t)) out.education = "bachelors";

  if (/\b(no|without|zero|don't have|do not have|never had)\s+(any\s+)?(work\s+|job\s+)?experience\b|\bfirst\s+job\b/.test(t)) out.experience = "none";
  else if (/\b(qualified|experienced|\d+\s+years)\b/.test(t)) out.experience = /\b([6-9]|\d{2})\s+years\b/.test(t) ? "senior" : /\b[3-5]\s+years\b/.test(t) ? "mid" : "entry";

  for (const [w, cat] of Object.entries(TRADE_WORDS)) if (new RegExp(`\\b${w}s?\\b`).test(t)) { out.categoryHint = cat; out.keywords.push(w); break; }

  const placeWords = new Set([out.town, out.province].filter(Boolean).map((x) => x!.toLowerCase()));
  for (const w of t.split(/[^a-z']+/)) {
    if (w.length < 4 || STOP.has(w) || placeWords.has(w) || out.keywords.includes(w)) continue;
    if (/^(grade|experience|qualified|qualifications?|university|graduate|completed|internship|scholarship|money|skill|skills|earn|learn|business)$/.test(w)) continue;
    out.keywords.push(w);
  }
  out.keywords = out.keywords.slice(0, 6);
  return out;
}

export function describeRequest(p: ParsedRequest): string {
  const bits: string[] = [];
  if (p.department) bits.push(DEPARTMENTS[p.department].plural);
  else bits.push("opportunities");
  if (p.remote) bits.push("you can do remotely");
  else if (p.town) bits.push(`in or near ${p.town}`);
  else if (p.province) bits.push(`in ${p.province} Province`);
  if (p.experience === "none") bits.push("that don't need work experience");
  if (p.education) bits.push(`suited to ${EDUCATION[p.education].label}`);
  return bits.join(" ");
}
