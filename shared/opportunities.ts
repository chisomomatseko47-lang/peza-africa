// PEZA Opportunities: the shared vocabulary for server and app.
// Keep labels short and plain: many readers are on a first smartphone.

export const DEPARTMENTS = {
  jobs: { label: "Jobs", plural: "jobs", emoji: "💼", blurb: "Full-time, part-time and contract work" },
  gigs: { label: "Gigs & side hustles", plural: "gigs", emoji: "🛠️", blurb: "Casual work, services and extra income" },
  internships: { label: "Internships & graduates", plural: "internships", emoji: "🎓", blurb: "Attachments, trainee and school-leaver programmes" },
  learning: { label: "Learning & skills", plural: "courses and scholarships", emoji: "📚", blurb: "Scholarships, bursaries, TEVET and free courses" },
  business: { label: "Business opportunities", plural: "business opportunities", emoji: "🚀", blurb: "Grants, loans, tenders and accelerators" },
} as const;
export type Department = keyof typeof DEPARTMENTS;
export const DEPARTMENT_KEYS = Object.keys(DEPARTMENTS) as [Department, ...Department[]];

export const CATEGORIES: Record<Department, Record<string, string>> = {
  jobs: {
    government: "Government", private: "Private sector", banking: "Banking & finance", mining: "Mining", engineering: "Engineering",
    healthcare: "Healthcare", education: "Education", agriculture: "Agriculture", construction: "Construction", hospitality: "Hospitality & tourism",
    retail: "Retail & sales", logistics: "Logistics & transport", technology: "Technology", telecoms: "Telecommunications", ngo: "NGOs",
    international: "International organisations", remote: "Remote work", graduate: "Graduate recruitment", entry: "Entry-level", skilled: "Skilled & professional",
  },
  gigs: {
    freelancing: "Freelancing", design: "Graphic design", photography: "Photography", delivery: "Delivery", construction: "Construction",
    plumbing: "Plumbing", electrical: "Electrical", cleaning: "Cleaning", domestic: "Domestic work", events: "Event staffing",
    temporary: "Temporary work", casual: "Casual labour", farm: "Farm work", digital: "Digital services", other: "Other local services",
  },
  internships: {
    university: "University internships", attachment: "Industrial attachments", graduate_trainee: "Graduate trainee programmes", apprenticeship: "Apprenticeships",
    school_leaver: "School leaver programmes", entry: "Entry-level jobs", paid_internship: "Paid internships", development: "Professional development",
  },
  learning: {
    scholarship: "Scholarships", bursary: "Bursaries", tevet: "TEVET programmes", free_course: "Free online courses", certification: "Professional certifications",
    digital: "Digital skills", entrepreneurship: "Entrepreneurship programmes", technical: "Technical training", vocational: "Vocational education", skills: "Skills initiatives",
  },
  business: {
    grant: "Business grants", startup: "Startup funding", sme_finance: "SME financing", competition: "Business competitions", empowerment: "Government empowerment",
    training: "Entrepreneurship training", supplier: "Supplier opportunities", tender: "Tenders", partnership: "Partnerships", accelerator: "Incubators & accelerators",
  },
};
export const categoryLabel = (dept: string, cat: string) => CATEGORIES[dept as Department]?.[cat] ?? cat;
export function isCategoryOf(dept: Department, cat: string) { return cat in CATEGORIES[dept]; }

/** The ten provinces and their districts. */
export const PROVINCES: Record<string, string[]> = {
  Lusaka: ["Lusaka", "Chilanga", "Chongwe", "Kafue", "Luangwa", "Rufunsa", "Shibuyunji", "Chirundu"],
  Copperbelt: ["Ndola", "Kitwe", "Chingola", "Mufulira", "Luanshya", "Chililabombwe", "Kalulushi", "Masaiti", "Mpongwe", "Lufwanyama"],
  Central: ["Kabwe", "Kapiri Mposhi", "Mkushi", "Serenje", "Mumbwa", "Chibombo", "Chisamba", "Itezhi-Tezhi", "Luano", "Ngabwe", "Chitambo"],
  Southern: ["Livingstone", "Choma", "Mazabuka", "Monze", "Kalomo", "Namwala", "Gwembe", "Siavonga", "Sinazongwe", "Kazungula", "Pemba", "Chikankata", "Zimba"],
  Eastern: ["Chipata", "Katete", "Petauke", "Lundazi", "Chadiza", "Nyimba", "Sinda", "Mambwe", "Vubwi", "Chasefu", "Lumezi"],
  Northern: ["Kasama", "Mbala", "Mpulungu", "Luwingu", "Mporokoso", "Kaputa", "Chilubi", "Mungwi", "Nsama", "Senga Hill", "Lupososhi", "Lunte"],
  Muchinga: ["Chinsali", "Mpika", "Nakonde", "Isoka", "Mafinga", "Shiwang'andu", "Kanchibiya", "Lavushimanda"],
  Luapula: ["Mansa", "Kawambwa", "Nchelenge", "Samfya", "Mwense", "Chiengi", "Milenge", "Chembe", "Chipili", "Mwansabombwe", "Lunga"],
  "North-Western": ["Solwezi", "Kasempa", "Mwinilunga", "Kabompo", "Zambezi", "Chavuma", "Mufumbwe", "Ikelenge", "Manyinga", "Kalumbila", "Mushindamo"],
  Western: ["Mongu", "Kaoma", "Senanga", "Sesheke", "Kalabo", "Lukulu", "Shang'ombo", "Limulunga", "Mulobezi", "Mwandi", "Nalolo", "Nkeyema", "Sikongo", "Sioma", "Luampa", "Mitete"],
};
export const PROVINCE_KEYS = Object.keys(PROVINCES) as [string, ...string[]];
/** Province for a district/town name, case-insensitive. */
export function provinceOf(town: string): string | null {
  const t = town.trim().toLowerCase();
  for (const [p, towns] of Object.entries(PROVINCES)) if (towns.some((x) => x.toLowerCase() === t)) return p;
  return null;
}

/** Ordered roughly by level. `skills` = practical experience, no formal certificate needed. */
export const EDUCATION = {
  none: { label: "No formal qualifications", rank: 0 },
  skills: { label: "Skills & practical experience", rank: 0 },
  grade_7: { label: "Grade 7", rank: 1 },
  grade_9: { label: "Grade 9", rank: 2 },
  grade_12: { label: "Grade 12", rank: 3 },
  certificate: { label: "Certificate", rank: 4 },
  diploma: { label: "Diploma", rank: 5 },
  bachelors: { label: "Bachelor's degree", rank: 6 },
  professional: { label: "Professional qualification", rank: 6 },
  masters: { label: "Master's degree", rank: 7 },
  doctorate: { label: "Doctorate", rank: 8 },
} as const;
export type Education = keyof typeof EDUCATION;
export const EDUCATION_KEYS = Object.keys(EDUCATION) as [Education, ...Education[]];

export const EXPERIENCE = { none: "No experience needed", entry: "Entry level (0–2 years)", mid: "Mid level (3–5 years)", senior: "Senior (6+ years)" } as const;
export type Experience = keyof typeof EXPERIENCE;
export const EXPERIENCE_KEYS = Object.keys(EXPERIENCE) as [Experience, ...Experience[]];

export const EMPLOYMENT_TYPES = {
  full_time: "Full-time", part_time: "Part-time", contract: "Contract", temporary: "Temporary", casual: "Casual",
  internship: "Internship", attachment: "Attachment", apprenticeship: "Apprenticeship", volunteer: "Volunteer", one_off: "One-off job",
} as const;
export type EmploymentType = keyof typeof EMPLOYMENT_TYPES;
export const EMPLOYMENT_TYPE_KEYS = Object.keys(EMPLOYMENT_TYPES) as [EmploymentType, ...EmploymentType[]];

export const WORK_MODES = { onsite: "On site", remote: "Remote", hybrid: "Hybrid" } as const;
export const WORK_MODE_KEYS = Object.keys(WORK_MODES) as [keyof typeof WORK_MODES, ...(keyof typeof WORK_MODES)[]];
export const PAY_PERIODS = { hour: "per hour", day: "per day", week: "per week", month: "per month", year: "per year", once: "for the job" } as const;
export const PAY_PERIOD_KEYS = Object.keys(PAY_PERIODS) as [keyof typeof PAY_PERIODS, ...(keyof typeof PAY_PERIODS)[]];
export const COMPENSATION = { paid: "Paid", stipend: "Stipend / allowance", unpaid: "Unpaid", unspecified: "Pay not stated" } as const;
export const COMPENSATION_KEYS = Object.keys(COMPENSATION) as [keyof typeof COMPENSATION, ...(keyof typeof COMPENSATION)[]];

/** Business money is never all "grants": a loan must be repaid, a tender is a contract to bid for. */
export const FUNDING_TYPES = {
  grant: { label: "Grant", note: "Money you do not repay. Read the conditions carefully." },
  loan: { label: "Loan", note: "Money you must repay, usually with interest. This is not a grant." },
  investment: { label: "Investment", note: "Money in exchange for a share of your business or future returns." },
  tender: { label: "Tender", note: "A contract you bid for to supply goods or services." },
  competition: { label: "Competition", note: "Prizes for selected entrants. Not everyone who applies receives money." },
  training: { label: "Training / support", note: "Skills, mentoring or support rather than money." },
  partnership: { label: "Partnership", note: "Working with another organisation. Check what each side commits to." },
  other: { label: "Other", note: "Read the provider's details carefully." },
} as const;
export type FundingType = keyof typeof FUNDING_TYPES;
export const FUNDING_TYPE_KEYS = Object.keys(FUNDING_TYPES) as [FundingType, ...FundingType[]];

/** "free" may only be used when the provider says so; the form asks for proof. */
export const COST_TYPES = {
  free: "Free (confirmed by provider)", scholarship: "Fully funded scholarship", partial: "Partly funded", paid: "Fees apply", unspecified: "Cost not stated",
} as const;
export type CostType = keyof typeof COST_TYPES;
export const COST_TYPE_KEYS = Object.keys(COST_TYPES) as [CostType, ...CostType[]];

export const OPP_STATUSES = ["draft", "pending_review", "published", "paused", "closed", "expired", "rejected", "removed"] as const;
export type OppStatus = (typeof OPP_STATUSES)[number];
export const VERIFICATION = {
  unverified: { label: "Not yet verified", tone: "stone" },
  source_checked: { label: "Source checked by PEZA", tone: "sky" },
  employer_verified: { label: "Verified employer", tone: "emerald" },
} as const;
export const EMPLOYER_STATUSES = ["unverified", "pending", "verified", "rejected", "suspended"] as const;
export type EmployerStatus = (typeof EMPLOYER_STATUSES)[number];
export const EMPLOYER_KINDS = { company: "Company", government: "Government", ngo: "NGO / charity", international: "International organisation", institution: "School / college / university", individual: "Individual" } as const;
export const EMPLOYER_KIND_KEYS = Object.keys(EMPLOYER_KINDS) as [keyof typeof EMPLOYER_KINDS, ...(keyof typeof EMPLOYER_KINDS)[]];

export const APPLICATION_STATUSES = {
  draft: { label: "Draft", employer: false },
  ready: { label: "Ready to apply", employer: false },
  submitted: { label: "Submitted", employer: false },
  received: { label: "Received", employer: true },
  under_review: { label: "Under review", employer: true },
  interview: { label: "Interview", employer: true },
  offered: { label: "Offered", employer: true },
  unsuccessful: { label: "Unsuccessful", employer: true },
  withdrawn: { label: "Withdrawn", employer: false },
} as const;
export type ApplicationStatus = keyof typeof APPLICATION_STATUSES;
export const APPLICATION_STATUS_KEYS = Object.keys(APPLICATION_STATUSES) as [ApplicationStatus, ...ApplicationStatus[]];
/** Statuses a job seeker may set themselves on an application they track. */
export const SELF_STATUSES = ["draft", "ready", "submitted", "interview", "offered", "unsuccessful", "withdrawn"] as const;
/** Statuses an employer may set on an application sent through PEZA. */
export const EMPLOYER_SET_STATUSES = ["received", "under_review", "interview", "offered", "unsuccessful"] as const;

export const REPORT_REASONS = {
  scam: "Looks like a scam",
  fee_requested: "Asks me to pay a fee",
  fake_employer: "Employer seems fake",
  misleading_pay: "Pay looks misleading",
  expired: "Already closed or filled",
  wrong_info: "Wrong information",
  offensive: "Offensive or discriminatory",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
export const REPORT_REASON_KEYS = Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]];

export const LIMITS = { title: 140, summary: 280, description: 12000, requirement: 200, requirements: 20, howToApply: 3000, note: 1000 } as const;

// ── Formatting helpers (pure) ────────────────────────────────────────────────

const num = (n: number) => n.toLocaleString("en-ZM");
/** "K5,000–K8,000 per month", or null when the poster didn't disclose pay. */
export function formatPay(o: { salaryMin?: number | null; salaryMax?: number | null; salaryPeriod?: string | null; salaryCurrency?: string | null }): string | null {
  const { salaryMin: lo, salaryMax: hi } = o;
  if (lo == null && hi == null) return null;
  const sym = !o.salaryCurrency || o.salaryCurrency === "ZMW" ? "K" : `${o.salaryCurrency} `;
  const period = o.salaryPeriod ? ` ${PAY_PERIODS[o.salaryPeriod as keyof typeof PAY_PERIODS] ?? ""}`.trimEnd() : "";
  const range = lo != null && hi != null ? (lo === hi ? `${sym}${num(lo)}` : `${sym}${num(lo)}–${sym}${num(hi)}`) : lo != null ? `From ${sym}${num(lo)}` : `Up to ${sym}${num(hi!)}`;
  return `${range}${period}`;
}

/** Days until a deadline (date string or Date), counted in Zambian calendar days. */
export function daysLeft(deadline: string | Date | null | undefined, now: Date = new Date()): number | null {
  if (!deadline) return null;
  const iso = typeof deadline === "string" ? deadline.slice(0, 10) : deadline.toISOString().slice(0, 10);
  const endOfDay = new Date(`${iso}T23:59:59.999+02:00`); // Lusaka time
  return Math.floor((endOfDay.getTime() - now.getTime()) / 86_400_000);
}
export function deadlineLabel(deadline: string | Date | null | undefined, now: Date = new Date()): { text: string; urgent: boolean; closed: boolean } | null {
  const n = daysLeft(deadline, now);
  if (n === null) return null;
  if (n < 0) return { text: "Closed", urgent: false, closed: true };
  if (n === 0) return { text: "Closes today", urgent: true, closed: false };
  if (n === 1) return { text: "Closes tomorrow", urgent: true, closed: false };
  if (n <= 7) return { text: `${n} days left`, urgent: true, closed: false };
  const d = typeof deadline === "string" ? new Date(`${deadline.slice(0, 10)}T12:00:00+02:00`) : deadline!;
  return { text: `Closes ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lusaka" })}`, urgent: false, closed: false };
}

/** Whether a listing's minimum education is within what the person has. Unknown = yes (never exclude on a guess). */
export function educationFits(required: string | null | undefined, has: string | null | undefined): boolean {
  if (!required || !has) return true;
  const r = EDUCATION[required as Education]?.rank, h = EDUCATION[has as Education]?.rank;
  if (r === undefined || h === undefined) return true;
  return h >= r;
}
/** Education keys at or below a level, plus "unspecified" handled by callers. */
export function educationUpTo(level: Education): Education[] {
  const rank = EDUCATION[level].rank;
  return EDUCATION_KEYS.filter((k) => EDUCATION[k].rank <= rank);
}

export function oppPath(o: { slug: string }) { return `/opportunities/o/${o.slug}`; }
