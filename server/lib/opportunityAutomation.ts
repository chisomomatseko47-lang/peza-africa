// Scheduled upkeep for PEZA Opportunities. Each job records a row in
// automation_runs so admins can see what ran, what it did and what failed.
//
// None of these jobs publish anything. They expire, flag, and notify.

import { pruneRateLimits } from "./rateLimit.js";
import { sql } from "drizzle-orm";
import { db as defaultDb } from "../../db/index.js";
import { rows, one, type Db } from "./sql.js";
import { checkLink } from "./opportunityChecks.js";
import { logReview, CARD_COLS, FROM, LIVE, type OppCard } from "./opportunities.js";
import { scoreMatch } from "../../shared/matching.js";
import { educationFits } from "../../shared/opportunities.js";
import { getProvider } from "./whatsapp.js";
import { normalizeZambianPhone } from "./phone.js";

export async function recordRun<T extends object>(db: Db, job: string, fn: () => Promise<T>): Promise<T & { runId: number }> {
  const run = await one<{ id: number }>(db, sql`insert into automation_runs (job) values (${job}) returning id`);
  try {
    const stats = await fn();
    await db.execute(sql`update automation_runs set status = 'ok', stats = ${JSON.stringify(stats)}::jsonb, finished_at = now() where id = ${run!.id}`);
    return { ...stats, runId: run!.id };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.execute(sql`update automation_runs set status = 'failed', error = ${msg.slice(0, 1000)}, finished_at = now() where id = ${run!.id}`);
    throw e;
  }
}

/** Close listings whose deadline or expiry has passed. */
export async function expireListings(db: Db = defaultDb) {
  return recordRun(db, "expire", async () => {
    const done = await rows<{ id: number }>(db, sql`update opportunities set status = 'expired', updated_at = now()
      where status in ('published','paused') and ((deadline is not null and deadline < (now() at time zone 'Africa/Lusaka')::date) or (expires_at is not null and expires_at < now()))
      returning id`);
    for (const r of done) await logReview(db, r.id, null, "expired");
    return { expired: done.length };
  });
}

/** Check application links of live listings, oldest-checked first. Broken links are flagged for admins, not hidden. */
export async function checkLinks(db: Db = defaultDb, opts: { batch?: number; fetchImpl?: typeof fetch } = {}) {
  return recordRun(db, "link_check", async () => {
    const due = await rows<{ id: number; url: string; prev: string | null }>(db, sql`select id, apply_url as url, link_status as prev from opportunities
      where status = 'published' and apply_url is not null and (last_checked_at is null or last_checked_at < now() - interval '3 days') order by last_checked_at asc nulls first limit ${opts.batch ?? 25}`);
    let ok = 0, broken = 0, skipped = 0;
    for (const d of due) {
      const r = await checkLink(d.url, opts.fetchImpl);
      if (r === "skipped") { skipped++; await db.execute(sql`update opportunities set link_status = 'unchecked', last_checked_at = now() where id = ${d.id}`); continue; }
      if (r === "ok") ok++; else broken++;
      await db.execute(sql`update opportunities set link_status = ${r}, last_checked_at = now() where id = ${d.id}`);
      if (r === "broken" && d.prev !== "broken") await logReview(db, d.id, null, "link_broken", d.url);
    }
    return { checked: due.length, ok, broken, skipped };
  });
}

export type Channel = "in_app" | "email" | "whatsapp";
export interface Notifier {
  channel: Channel;
  isConfigured(): boolean;
  send(to: { userId: string; email: string | null; phone: string | null; name: string | null }, items: { title: string; org: string; url: string }[], heading: string): Promise<boolean>;
}

const BASE_URL = () => process.env.PUBLIC_APP_URL || "https://shop.peza.africa";

export function inAppNotifier(db: Db): Notifier {
  return {
    channel: "in_app", isConfigured: () => true,
    async send(to, items, heading) {
      const body = items.map((i) => `• ${i.title} (${i.org})`).join("\n");
      await db.execute(sql`insert into notifications (user_id, type, title, message) values (${to.userId}, 'opportunity', ${heading}, ${body})`);
      return true;
    },
  };
}

/** Email through Resend's HTTP API, only when RESEND_API_KEY and ALERTS_EMAIL_FROM are set. */
export function emailNotifier(env = process.env, fetchImpl: typeof fetch = fetch): Notifier {
  return {
    channel: "email", isConfigured: () => !!env.RESEND_API_KEY && !!env.ALERTS_EMAIL_FROM,
    async send(to, items, heading) {
      if (!to.email || !env.RESEND_API_KEY || !env.ALERTS_EMAIL_FROM) return false;
      const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
      const html = `<p>${esc(heading)}</p><ul>${items.map((i) => `<li><a href="${esc(i.url)}">${esc(i.title)}</a> (${esc(i.org)})</li>`).join("")}</ul>
        <p style="color:#666;font-size:12px">PEZA never asks you to pay to apply for a job. Change or stop these emails: ${esc(BASE_URL())}/opportunities/profile</p>`;
      const res = await fetchImpl("https://api.resend.com/emails", { method: "POST", headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: env.ALERTS_EMAIL_FROM, to: [to.email], subject: heading, html }) });
      return res.ok;
    },
  };
}

/**
 * WhatsApp alerts are business-initiated, so Meta requires a pre-approved
 * template. Set WA_OPPORTUNITY_TEMPLATE to its name (params: {{1}} heading,
 * {{2}} list of titles, {{3}} link). Without it, WhatsApp alerts stay off.
 */
export function whatsappNotifier(env = process.env): Notifier {
  const provider = getProvider(env);
  return {
    channel: "whatsapp", isConfigured: () => provider.isConfigured() && !!env.WA_OPPORTUNITY_TEMPLATE,
    async send(to, items, heading) {
      const phone = normalizeZambianPhone(to.phone);
      if (!phone || !env.WA_OPPORTUNITY_TEMPLATE) return false;
      const list = items.slice(0, 3).map((i) => i.title).join("; ");
      const r = await provider.sendTemplate(phone, env.WA_OPPORTUNITY_TEMPLATE, [heading, list, `${BASE_URL()}/opportunities`]);
      return r.ok;
    },
  };
}

type AlertRow = { userId: string; departments: string[]; categories: string[]; provinces: string[]; educationLevel: string | null; employmentTypes: string[]; minSalary: number | null; verifiedOnly: boolean;
  frequency: string; inApp: boolean; email: boolean; whatsapp: boolean; emailConsentAt: Date | null; whatsappConsentAt: Date | null; lastSentAt: Date | null;
  name: string | null; userEmail: string | null; phone: string | null; seekerProvince: string | null; seekerTown: string | null; seekerEducation: string | null; seekerExperience: string | null; skills: string[] | null };

/** Pure: does a listing pass a person's alert filters? */
export function passesAlert(o: OppCard, a: Pick<AlertRow, "departments" | "categories" | "provinces" | "educationLevel" | "employmentTypes" | "minSalary" | "verifiedOnly">): boolean {
  if (a.departments.length && !a.departments.includes(o.department)) return false;
  if (a.categories.length && !a.categories.includes(o.category)) return false;
  if (a.provinces.length && !(o.workMode === "remote" || o.nationwide || (o.province && a.provinces.includes(o.province)))) return false;
  if (a.educationLevel && !educationFits(o.educationLevel, a.educationLevel)) return false;
  if (a.employmentTypes.length && !(o.employmentType && a.employmentTypes.includes(o.employmentType))) return false;
  if (a.minSalary && !((o.salaryMax ?? o.salaryMin ?? 0) >= a.minSalary)) return false;
  if (a.verifiedOnly && o.verification === "unverified") return false;
  return true;
}

/** Send due alert digests. Respects frequency, channel consent and already-sent notices. */
export async function sendAlerts(db: Db = defaultDb, notifiers?: Notifier[]) {
  return recordRun(db, "alerts", async () => {
    const channels = notifiers ?? [inAppNotifier(db), emailNotifier(), whatsappNotifier()];
    const due = await rows<AlertRow>(db, sql`select a.user_id as "userId", a.departments, a.categories, a.provinces, a.education_level as "educationLevel", a.employment_types as "employmentTypes",
        a.min_salary as "minSalary", a.verified_only as "verifiedOnly", a.frequency, a.in_app as "inApp", a.email, a.whatsapp, a.email_consent_at as "emailConsentAt", a.whatsapp_consent_at as "whatsappConsentAt",
        a.last_sent_at as "lastSentAt", p.name, p.email as "userEmail", p.phone, s.province as "seekerProvince", s.town as "seekerTown", s.education_level as "seekerEducation", s.experience_level as "seekerExperience", s.skills
      from opportunity_alerts a join profiles p on p.id = a.user_id left join seeker_profiles s on s.user_id = a.user_id
      where a.frequency <> 'off' and (a.last_sent_at is null
        or (a.frequency = 'instant' and a.last_sent_at < now() - interval '1 hour')
        or (a.frequency = 'daily' and a.last_sent_at < now() - interval '20 hours')
        or (a.frequency = 'weekly' and a.last_sent_at < now() - interval '6 days 12 hours'))
      limit 500`);
    const fresh = await rows<OppCard>(db, sql`select ${CARD_COLS} ${FROM} where ${LIVE} and o.published_at > now() - interval '8 days' order by o.published_at desc limit 500`);
    let users = 0, sent = 0, failed = 0;
    for (const a of due) {
      const since = a.lastSentAt ? new Date(a.lastSentAt).getTime() : Date.now() - 7 * 86_400_000;
      const already = new Set((await rows<{ id: number }>(db, sql`select opportunity_id as id from opportunity_notices where user_id = ${a.userId} and kind = 'match'`)).map((r) => r.id));
      const seeker = { province: a.seekerProvince, town: a.seekerTown, educationLevel: a.seekerEducation, experienceLevel: a.seekerExperience, skills: a.skills ?? [] };
      const picks = fresh.filter((o) => !already.has(o.id) && new Date(o.publishedAt ?? 0).getTime() > since && passesAlert(o, a))
        .map((o) => ({ o, s: scoreMatch(o, seeker).score })).sort((x, y) => y.s - x.s).slice(0, 5).map((x) => x.o);
      await db.execute(sql`update opportunity_alerts set last_sent_at = now() where user_id = ${a.userId}`);
      if (!picks.length) continue;
      users++;
      const heading = picks.length === 1 ? "1 new opportunity matches your alerts" : `${picks.length} new opportunities match your alerts`;
      const items = picks.map((o) => ({ title: o.title, org: o.organisationName, url: `${BASE_URL()}/opportunities/o/${o.slug}` }));
      const wanted: Channel[] = [...(a.inApp ? ["in_app" as const] : []), ...(a.email && a.emailConsentAt ? ["email" as const] : []), ...(a.whatsapp && a.whatsappConsentAt ? ["whatsapp" as const] : [])];
      for (const ch of wanted) {
        const n = channels.find((c) => c.channel === ch);
        if (!n?.isConfigured()) continue;
        let ok = false;
        try { ok = await n.send({ userId: a.userId, email: a.userEmail, phone: a.phone, name: a.name }, items, heading); } catch { ok = false; }
        if (!ok) { failed++; continue; }
        sent++;
        for (const o of picks) await db.execute(sql`insert into opportunity_notices (user_id, opportunity_id, kind, channel) values (${a.userId}, ${o.id}, 'match', ${ch}) on conflict do nothing`);
      }
    }
    return { due: due.length, usersNotified: users, sent, failed };
  });
}

/** Remind people about SAVED opportunities closing within 2 days (in-app, once each). */
export async function closingSoonReminders(db: Db = defaultDb) {
  return recordRun(db, "closing_soon", async () => {
    const due = await rows<{ userId: string; id: number; title: string; deadline: string }>(db, sql`
      select s.user_id as "userId", o.id, o.title, o.deadline::text as deadline from saved_opportunities s join opportunities o on o.id = s.opportunity_id
      where o.status = 'published' and o.deadline between (now() at time zone 'Africa/Lusaka')::date and (now() at time zone 'Africa/Lusaka')::date + 2
        and not exists (select 1 from opportunity_notices n where n.user_id = s.user_id and n.opportunity_id = o.id and n.kind = 'closing_soon')
        and not exists (select 1 from opportunity_applications a where a.user_id = s.user_id and a.opportunity_id = o.id and a.status not in ('draft','ready'))
      limit 1000`);
    for (const d of due) {
      await db.execute(sql`insert into notifications (user_id, type, title, message) values (${d.userId}, 'opportunity', 'Closing soon', ${`"${d.title}" closes on ${d.deadline}. Apply before the deadline.`})`);
      await db.execute(sql`insert into opportunity_notices (user_id, opportunity_id, kind, channel) values (${d.userId}, ${d.id}, 'closing_soon', 'in_app') on conflict do nothing`);
    }
    return { reminded: due.length };
  });
}

export async function runMaintenance(db: Db = defaultDb) {
  const out: Record<string, unknown> = {};
  for (const [name, job] of [["expire", () => expireListings(db)], ["closingSoon", () => closingSoonReminders(db)], ["links", () => checkLinks(db)], ["alerts", () => sendAlerts(db)], ["rateLimitsPruned", () => pruneRateLimits(db)]] as const) {
    try { out[name] = await job(); } catch (e) { out[name] = { error: e instanceof Error ? e.message : String(e) }; }
  }
  return out;
}
