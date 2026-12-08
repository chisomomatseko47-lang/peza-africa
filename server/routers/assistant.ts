import { z } from "zod";
import { sql } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure } from "../trpc.js";
import { rows, one, type Db } from "../lib/sql.js";
import { limit } from "../lib/rateLimit.js";
import { getAi, ASSISTANT_SYSTEM } from "../lib/ai.js";
import { search, type OppCard } from "../lib/opportunities.js";
import { parseRequest, describeRequest, scoreMatch, type ParsedRequest } from "../../shared/matching.js";
import { draftCoverLetter, cvDataSchema, INTERVIEW_GENERAL, INTERVIEW_BY_DEPARTMENT, INTERVIEW_DAY_TIPS } from "../../shared/cv.js";
import { EDUCATION, educationFits, formatPay, type Education } from "../../shared/opportunities.js";

type Found = OppCard & { reasons: string[]; gaps: string[] };

/** Search real listings, loosening the filters step by step if nothing matches. */
async function findFor(db: Db, p: ParsedRequest) {
  const base = { department: p.department, province: p.remote ? undefined : p.province, town: p.remote ? undefined : p.town, education: p.education, noExperience: p.experience === "none" ? true : undefined,
    workMode: p.remote ? ("remote" as const) : undefined, sort: "relevant" as const, limit: 12, offset: 0 };
  const attempts: { f: typeof base & { q?: string }; loosened?: string }[] = [
    { f: { ...base, q: p.keywords.length ? p.keywords.join(" or ") : undefined } },
    { f: base, loosened: p.keywords.length ? "I couldn't find exact matches for your words, so here are related listings" : undefined },
    { f: { ...base, town: undefined }, loosened: p.town ? `Nothing open in ${p.town} right now, so I looked across ${p.province} Province` : undefined },
    { f: { ...base, town: undefined, province: undefined }, loosened: p.province ? `Nothing open in ${p.province} right now, so I looked across Zambia and remote work` : undefined },
    { f: { ...base, town: undefined, province: undefined, noExperience: undefined, education: undefined }, loosened: "I widened the search, so check each listing's requirements carefully" },
  ];
  for (const a of attempts) {
    const r = await search(db, a.f);
    if (r.items.length) return { items: r.items, total: r.total, loosened: a.loosened };
  }
  return { items: [] as OppCard[], total: 0, loosened: undefined };
}

function templateReply(p: ParsedRequest, found: Found[], loosened: string | undefined, training: OppCard[]) {
  const lines: string[] = [];
  if (found.length) {
    lines.push(`${loosened ? `${loosened}. ` : ""}Here ${found.length === 1 ? "is 1 listing" : `are ${found.length} listings`} on PEZA for ${describeRequest(p)}:`);
    for (const o of found) {
      const where = o.workMode === "remote" ? "Remote" : o.town ?? o.province ?? "Zambia";
      const pay = formatPay(o);
      lines.push(`• ${o.title} at ${o.organisationName} (${where})${pay ? `, ${pay}` : ""}.${o.gaps.length ? ` Note: ${o.gaps[0]}.` : o.reasons.length ? ` ${o.reasons[0]}.` : ""}`);
    }
    lines.push("Open a listing to see exactly what it asks for and how to apply. These are suggestions, not a promise of a job.");
  } else {
    lines.push(`I couldn't find any open listings for ${describeRequest(p)} on PEZA right now. New opportunities are added often: turn on alerts in your profile and we'll tell you when one appears.`);
  }
  if (p.experience === "none") lines.push("No experience yet is normal. Internships, attachments and casual gigs are good first steps. Put school projects, volunteering and church or community roles on your CV: they count.");
  if (training.length) lines.push(`To build skills, look at: ${training.map((t) => `${t.title} (${t.organisationName})`).join("; ")}.`);
  if (p.wantsCv) lines.push("You can make a free CV in Career tools → CV builder, with templates for school leavers, graduates and tradespeople.");
  if (p.wantsInterview) lines.push("For interview practice, open Career tools → Interview prep.");
  lines.push("Remember: genuine employers never ask you to pay to apply. Report any listing that does.");
  return lines.join("\n\n");
}

export const assistantRouter = router({
  ask: publicProcedure.input(z.object({ message: z.string().trim().min(2).max(600) })).mutation(async ({ ctx, input }) => {
    await limit(ctx.db, `assistant:${ctx.user?.id ?? ctx.ip}`, 20, 10 * 60_000, "You've asked a lot of questions quickly. Please wait a few minutes.");
    const p = parseRequest(input.message);
    // Fill gaps from the person's saved profile (their own data, used only for this answer).
    if (ctx.user) {
      const me = await one<{ province: string | null; town: string | null; educationLevel: string | null; experienceLevel: string | null; skills: string[] }>(ctx.db, sql`
        select province, town, education_level as "educationLevel", experience_level as "experienceLevel", skills from seeker_profiles where user_id = ${ctx.user.id}`);
      if (me) {
        if (!p.province && !p.remote && me.province) { p.province = me.province; p.town = p.town ?? me.town ?? undefined; }
        if (!p.education && me.educationLevel) p.education = me.educationLevel as Education;
      }
    }
    const { items, total, loosened } = await findFor(ctx.db, p);
    const seeker = { province: p.province, town: p.town, educationLevel: p.education, experienceLevel: p.experience };
    const found: Found[] = items.map((o) => ({ ...o, ...scoreMatch(o, seeker) })).sort((a, b) => (b as unknown as { score: number }).score - (a as unknown as { score: number }).score).slice(0, 5);
    const training = p.department === "learning" ? [] : (await search(ctx.db, { department: "learning", province: p.province, education: p.education, sort: "closing", limit: 2, offset: 0 })).items;
    const educationNote = p.education ? found.filter((o) => !educationFits(o.educationLevel, p.education)).map((o) => `${o.title} asks for ${EDUCATION[o.educationLevel as Education]?.label}`) : [];

    let reply = templateReply(p, found, loosened, training);
    let aiUsed = false;
    const ai = getAi();
    if (ai.isConfigured()) {
      const facts = found.map((o) => ({ title: o.title, organisation: o.organisationName, place: o.workMode === "remote" ? "Remote" : o.town ?? o.province, pay: formatPay(o), deadline: o.deadline, asks_education: o.educationLevel, no_experience_ok: o.noExperienceOk, how_it_compares: [...o.reasons, ...o.gaps] }));
      const rewritten = await ai.generate(ASSISTANT_SYSTEM, `Person asked: """${input.message}"""\n\nListings PEZA found (the ONLY ones you may mention):\n${JSON.stringify(facts)}\n\nTraining options:\n${JSON.stringify(training.map((t) => ({ title: t.title, provider: t.organisationName })))}\n\nTemplate answer to rewrite:\n${reply}`);
      if (rewritten) { reply = rewritten; aiUsed = true; }
    }
    return { reply, understood: p, opportunities: found, training, total, educationNote, aiUsed };
  }),

  /** Cover letter draft from the person's OWN CV. Never adds facts. */
  coverLetter: protectedProcedure.input(z.object({ cvId: z.number().int(), opportunityId: z.number().int() })).mutation(async ({ ctx, input }) => {
    const cv = await one<{ data: unknown }>(ctx.db, sql`select data from cvs where id = ${input.cvId} and user_id = ${ctx.user.id}`);
    const o = await one<{ title: string; organisationName: string; town: string | null }>(ctx.db, sql`select title, organisation_name as "organisationName", town from opportunities where id = ${input.opportunityId} and status in ('published','closed','expired')`);
    if (!cv || !o) return { letter: null };
    return { letter: draftCoverLetter(cvDataSchema.parse(cv.data ?? {}), o) };
  }),

  interviewPrep: publicProcedure.input(z.object({ department: z.string().max(20).optional() }).optional()).query(({ input }) => ({
    general: INTERVIEW_GENERAL, specific: INTERVIEW_BY_DEPARTMENT[input?.department ?? "jobs"] ?? [], dayTips: INTERVIEW_DAY_TIPS,
  })),

  status: publicProcedure.query(() => ({ aiEnabled: getAi().isConfigured() })),

  /** Skills that show up most in live listings the person could aim for: honest, data-based guidance. */
  skillsInDemand: publicProcedure.input(z.object({ department: z.string().max(20).optional(), province: z.string().max(40).optional() }).optional()).query(async ({ ctx, input }) => {
    const r = await rows<{ skill: string; n: number }>(ctx.db, sql`select lower(trim(x)) as skill, count(*)::int as n from opportunities o, jsonb_array_elements_text(o.requirements) x
      where o.status = 'published' ${input?.department ? sql`and o.department = ${input.department}` : sql``} ${input?.province ? sql`and o.province = ${input.province}` : sql``}
      group by 1 having count(*) >= 2 order by n desc limit 15`);
    return r;
  }),
});
