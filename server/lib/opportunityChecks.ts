// Automatic trust checks for opportunity listings.
//
// These checks only RAISE concerns for a person to review. They never approve
// anything and never reject anything on their own: a listing with any flag
// always waits for an admin (see decideInitialStatus).

export type Severity = "high" | "medium" | "low";
export type RiskFlag = { code: string; severity: Severity; message: string };

export interface ListingForChecks {
  department: string;
  title: string;
  organisationName: string;
  employerKind?: string | null;
  description: string;
  summary?: string | null;
  howToApply: string;
  requirements?: string[];
  applyUrl?: string | null;
  applyEmail?: string | null;
  applyPhone?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryPeriod?: string | null;
  experienceLevel?: string | null;
  noExperienceOk?: boolean;
  fundingType?: string | null;
  costType?: string | null;
  sourceUrl?: string | null;
  international?: boolean;
  deadline?: string | null; // YYYY-MM-DD
}

const WEIGHT: Record<Severity, number> = { high: 40, medium: 20, low: 5 };

const FEE = /\b(registration|application|processing|interview|medical|training|uniform|placement|visa|booking|administration|admin|commitment|security)\s+fees?\b|\bpay\s+(a\s+)?(small\s+)?(fee|deposit|k\s?\d)|\bsend\s+(us\s+)?(money|k\s?\d|airtime)|\b(airtel|mtn|zamtel)\s+money\b.*\b(pay|send|deposit)|\b(pay|send|deposit)\b.*\b(airtel|mtn|zamtel)\s+money\b|\bdeposit\s+of\s+k?\s?\d/i;
const GUARANTEE = /\b(100\s?%|guaranteed)\s+(job|employment|placement|income|approval)|\bjob\s+guaranteed\b|\bno\s+interview\s+needed\b/i;
const PRESSURE = /\b(limited\s+slots|only\s+\d+\s+slots|act\s+now|today\s+only|first\s+come\s+first\s+served|hurry)\b/i;
const ID_UPFRONT = /\bsend\s+(a\s+)?(copy\s+of\s+)?(your\s+)?(nrc|passport|id\s+card|bank\s+(card|details)|pin)\b/i;
const FREE_MAIL = /@(gmail|yahoo|ymail|hotmail|outlook|live|icloud|aol|proton(mail)?)\.[a-z.]+$/i;
const SHORTENER = /^https?:\/\/(bit\.ly|tinyurl\.com|t\.co|cutt\.ly|rb\.gy|is\.gd|shorturl\.at|tiny\.cc|ow\.ly|rebrand\.ly)\//i;
const YEARS = /\b(\d{1,2})\s*\+?\s*(?:or\s+more\s+)?years?['’]?\s+(?:of\s+)?(?:\w+\s+){0,3}experience\b/gi;
const REPAY = /\b(repay|repayment|interest\s+rate|collateral|loan)\b/i;

/** Monthly pay above this for a no-experience role is worth a second look (whole kwacha). */
const NO_EXPERIENCE_MONTHLY_CEILING = 25_000;
const PER_MONTH: Record<string, number> = { hour: 176, day: 22, week: 4.33, month: 1, year: 1 / 12 };

export function monthlyEquivalent(amount: number, period: string | null | undefined): number | null {
  if (!period || !(period in PER_MONTH)) return null;
  return Math.round(amount * PER_MONTH[period]);
}

export function checkListing(l: ListingForChecks, today: string = new Date().toISOString().slice(0, 10)): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const add = (code: string, severity: Severity, message: string) => flags.push({ code, severity, message });
  const text = [l.title, l.summary, l.description, l.howToApply, ...(l.requirements ?? [])].filter(Boolean).join("\n");
  const charges = l.department === "jobs" || l.department === "gigs" || l.department === "internships";

  if (charges && FEE.test(text)) add("fee_requested", "high", "Mentions a fee or payment from applicants. Genuine employers do not charge people to apply.");
  if (GUARANTEE.test(text)) add("guaranteed_outcome", "high", "Promises a guaranteed job, income or approval.");
  if (PRESSURE.test(text)) add("pressure_tactics", "medium", "Uses pressure wording such as limited slots or act now.");
  if (ID_UPFRONT.test(text)) add("id_upfront", "medium", "Asks for NRC, passport or bank details up front.");

  if (l.applyEmail && FREE_MAIL.test(l.applyEmail.trim()) && l.employerKind && l.employerKind !== "individual")
    add("personal_email", "medium", `Applications go to a personal email (${l.applyEmail.split("@")[1]}) for an organisation.`);
  if (!l.applyUrl && !l.applyEmail && l.applyPhone && charges && l.employerKind !== "individual")
    add("phone_only", "low", "The only way to apply is a phone number.");
  if (l.applyUrl) {
    if (SHORTENER.test(l.applyUrl)) add("short_link", "medium", "Application link is a link shortener that hides the real website.");
    else if (/^http:\/\//i.test(l.applyUrl)) add("insecure_link", "low", "Application link is not secure (http).");
  }

  const top = l.salaryMax ?? l.salaryMin;
  const noExp = l.noExperienceOk || l.experienceLevel === "none";
  if (top != null && noExp) {
    const monthly = monthlyEquivalent(top, l.salaryPeriod);
    if (monthly != null && monthly > NO_EXPERIENCE_MONTHLY_CEILING)
      add("pay_unusually_high", "medium", `Pay of about K${monthly.toLocaleString("en-ZM")} a month is unusually high for a role needing no experience.`);
  }
  if (noExp) {
    const years = [...text.matchAll(YEARS)].map((m) => Number(m[1])).filter((n) => n >= 2);
    if (years.length) add("contradictory_experience", "medium", `Says no experience is needed but also asks for ${Math.max(...years)} years of experience.`);
  }

  if (l.department === "business" && l.fundingType === "grant" && REPAY.test(text))
    add("grant_mentions_repayment", "high", "Labelled a grant but mentions repayment, interest or a loan.");
  if (l.department === "learning" && l.costType === "free" && !l.sourceUrl)
    add("free_unconfirmed", "medium", "Marked free without a link to the provider confirming it.");

  if (l.deadline && l.deadline < today) add("deadline_passed", "high", "The application deadline has already passed.");
  if ((l.description ?? "").trim().length < 80) add("thin_description", "low", "Very short description.");
  if (l.international && charges && FEE.test(text)) add("abroad_fee", "high", "Overseas job that mentions fees: a common trafficking and scam pattern.");

  return flags;
}

export function riskScore(flags: RiskFlag[]): number {
  return Math.min(100, flags.reduce((s, f) => s + WEIGHT[f.severity], 0));
}

/**
 * Where a new listing starts. Only a listing from a VERIFIED employer with no
 * flags at all goes live straight away; everything else waits for a person.
 */
export function decideInitialStatus(args: { employerVerified: boolean; flags: RiskFlag[]; submit: boolean }): "draft" | "pending_review" | "published" {
  if (!args.submit) return "draft";
  return args.employerVerified && args.flags.length === 0 ? "published" : "pending_review";
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").replace(/\b(ltd|limited|plc|zambia|the|a|an|of|and)\b/g, " ").replace(/\s+/g, " ").trim();
/** Same organisation + same title + same place = probably the same vacancy. */
export function dedupeKey(o: { organisationName: string; title: string; town?: string | null; province?: string | null; workMode?: string | null }): string {
  const place = o.workMode === "remote" ? "remote" : norm(o.town) || norm(o.province) || "any";
  return `${norm(o.organisationName)}|${norm(o.title)}|${place}`;
}

// ── Link checking ────────────────────────────────────────────────────────────

/** Refuse to fetch internal addresses (basic SSRF guard for poster-supplied links). */
export function isFetchableUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return false;
  if (u.username || u.password) return false;
  return true;
}

export async function checkLink(url: string, fetchImpl: typeof fetch = fetch, timeoutMs = 8000): Promise<"ok" | "broken" | "skipped"> {
  if (!isFetchableUrl(url)) return "skipped";
  const attempt = async (method: "HEAD" | "GET") => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { method, redirect: "follow", signal: ctl.signal, headers: { "user-agent": "PEZA-LinkCheck/1.0 (+https://shop.peza.africa)" } });
      return res.status;
    } catch { return 0; } finally { clearTimeout(t); }
  };
  let status = await attempt("HEAD");
  if (status === 405 || status === 403 || status === 0 || status >= 500) status = await attempt("GET");
  if (status === 0) return "broken";
  // 401/403 often means "sign in to apply" on a job portal: the page exists.
  return status < 400 || status === 401 || status === 403 || status === 429 ? "ok" : "broken";
}
