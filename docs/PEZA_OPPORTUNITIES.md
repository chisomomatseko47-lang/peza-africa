# PEZA Opportunities

Jobs, gigs, internships, learning and business opportunities for Zambia, built into the existing PEZA app. It replaces the old "Find Work" page: `/jobs` now redirects to `/opportunities/jobs`.

Core job seeking is free and always will be. Payment never affects verification or how verified listings rank.

## What's in it

| Area | Where | Notes |
|---|---|---|
| Discover home | `/opportunities` | Search, province picker, department tiles, recommended listings (only when the seeker has a profile), latest, closing soon, verified employers |
| Browse by department | `/opportunities/{jobs,gigs,internships,learning,business}` | Filters are kept in the URL. Mobile bottom sheet. An education filter includes listings that don't state a level, so nobody is excluded on assumptions |
| Listing detail | `/opportunities/o/:slug` | "How PEZA checked this" panel, apply with a PEZA CV or by external link/email/phone, track an external application, save, share, report |
| My applications | `/opportunities/applications` | Statuses draft → withdrawn. Employer statuses appear only when the employer set them. Upcoming interviews |
| Profile & alerts | `/opportunities/profile` | Two separate opt-ins: "Let verified employers find me" and "AI help". Alert channels need explicit consent, which is timestamped |
| CV builder | `/opportunities/cv`, `/opportunities/cv/:id` | 5 templates. "Download PDF" saves a real, text-based A4 PDF built in the browser with jsPDF (`src/lib/cvPdf.ts`, loaded only when used). "Print instead" uses print CSS that shows only the CV. Cover letters use only facts from the CV |
| Careers assistant | `/opportunities/assistant` | Template answers grounded in live PEZA listings. Optional Gemini rewrite. Never promises a job |
| Career tools / Safety | `/opportunities/career`, `/opportunities/safety` | Interview prep per department, guidance paths, skills in demand (shown only when ≥ 2 listings ask for a skill), scam signs |
| Post a gig | `/opportunities/post-gig` | Individuals, gigs only. Every gig is reviewed by a person |
| Employer portal | `/opportunities/employers` | Profile, verification (private documents), listings (pause/resume/close/renew/delete draft), applicants, candidate search (verified employers only), insights |
| Public employer page | `/opportunities/employer/:slug` | |
| Admin | `/admin/opportunities/*` | Overview, listing queue (approve / reject / pause / remove / edit / add from source), employers (verify / reject / suspend / reinstate, audited document views), reports, sources & automation, employer pricing |

## Trust model

- **A person decides.** Automation only flags. AI never makes verification or moderation decisions.
- **Auto-publish** happens only when the employer is verified by PEZA staff *and* the automatic checks find nothing. Everything else, including all gigs, admin-added and imported listings, goes to `pending_review`.
- **Automatic checks** (`server/lib/opportunityChecks.ts`): fees requested, guaranteed outcomes, pressure tactics, ID requested up front, personal email or phone-only contact, short or insecure links, unusually high pay for no experience, contradictory experience, a "grant" that mentions repayment, "free" learning without a confirmed source, past deadline, thin description, overseas jobs with fees, and possible duplicates.
- **Reports:** three open reports, or one fee/scam report on an unverified listing, send a listing back to review at once.
- **Badges:**
  - Verified employer: staff checked registration and the poster's authority.
  - Source checked: staff confirmed the listing at its original source and recorded how.
  - Unverified.
- **Suspending an employer** pauses all of its live and pending listings.
- **Sources:** listings come only from employers, partners and licensed feeds or authorised APIs. A source must be approved with a written terms-of-use note before anything can be imported from it. There is no scraping.

## Architecture

- **Database:** `db/migrations/0018_peza_opportunities.sql` adds 15 tables with RLS on and no policies. The browser can't read them through Supabase REST; all access goes through the server's tRPC routers, the same model as the rest of PEZA. Drizzle mirrors are in `db/schema.ts`.
- **Routers:**
  - `opps`: public and seeker procedures.
  - `employer`: employer portal.
  - `oppAdmin`: admin only, with writes recorded in `admin_audit_log`.
  - `assistant`: careers assistant.
- **Shared vocabulary:** `shared/opportunities.ts` (departments, categories, all 10 provinces with districts, education ranks, statuses) and `shared/matching.ts`. CV logic is in `shared/cv.ts`.
- **Automation:** `server/lib/opportunityAutomation.ts` runs daily via `/api/cron/opportunities` (Vercel cron `30 4 * * *` UTC = 06:30 Lusaka), guarded by `CRON_SECRET`. It:
  - expires listings past their deadline;
  - checks apply links (25 per run, with an SSRF guard; a broken link is flagged, not hidden);
  - sends alerts, respecting consent, frequency and dedupe;
  - sends closing-soon reminders for saved listings.

  Admins can also run each job from the admin console.
- **Rate limits** (`server/lib/rateLimit.ts`) are counted in Postgres (`rate_limit_hits`, migration `0019_rate_limits.sql`), so they hold across serverless instances. If the database can't be reached, the limiter falls back to an in-memory count rather than blocking people. Old counters are deleted by the daily maintenance job.

## Environment variables

All are optional. Each feature reports clearly when it isn't configured.

| Variable | Used for | If missing |
|---|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-2.5-flash`) | Rewording assistant answers | Template answers over real listings. The UI says so |
| `RESEND_API_KEY`, `ALERTS_EMAIL_FROM` | Email alerts | Email channel skipped; in-app alerts still sent |
| `WA_OPPORTUNITY_TEMPLATE` (+ existing WhatsApp provider vars) | WhatsApp alerts (approved template: {{1}} heading, {{2}} list, {{3}} link) | WhatsApp channel skipped |
| `PUBLIC_APP_URL` | Links in alerts | `https://shop.peza.africa` |
| `CRON_SECRET` | Protects `/api/cron/opportunities` | Cron route refuses requests |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Private `employer-docs` bucket for verification documents | Document upload fails with a clear error; verification can still use a registration number |

## Setup

1. The private `employer-docs` Storage bucket is created automatically on the first upload (public off, 5 MB, PDF/JPEG/PNG). You can also create it yourself; make sure public access is off.
2. Apply `db/migrations/0018_peza_opportunities.sql`, `0019_rate_limits.sql` and `0020_drop_legacy_jobs.sql`, in that order. 0018 and 0019 only add tables; 0020 drops the old jobs tables. **Needs your approval for production.**
3. Set the optional environment variables above in Vercel.
4. Give at least one moderator `role = 'admin'`, so pending listings and employers get reviewed.
5. Optionally, create employer pricing plans in Admin → Sources & automation. Nothing is shown to employers until a plan is active.
6. Optionally, register approved partner or feed sources before importing.

## Tests

`npx vitest run` gives 22 files and 165 tests, all passing (7 Dec 2026). This includes a shared rate-limit test against real Postgres and a test that the CV PDF is a real multi-page PDF containing the CV text.

The integration tests (`server/test/opportunities.int.test.ts`, 22 end-to-end scenarios) run every migration on a real in-process Postgres (PGlite) and call the routers as real users. They cover:

- moderation and auto-publish rules
- fee detection, duplicates
- cross-employer isolation, CV privacy
- employer-only statuses, external tracking
- reports, gigs
- business and learning rules, candidate search
- suspension
- assistant grounding
- alerts with consent, expiry and renewal
- admin stats

Also run on 7 Dec 2026:

- `npx tsc -b` passes.
- `npx eslint .` has 0 errors (warnings only).
- `vite build` succeeds.

A browser check covered the public pages on desktop and mobile without a database: layout, routing, `/jobs` redirect, unknown-department redirect, the sign-in redirect for protected pages, the mobile filter sheet, and the error state with retry. Signed-in flows were tested through the integration tests, not in a browser, because that needs Supabase credentials.

## Known limitations

- **Nothing is seeded.** There are no listings or employers until real employers post or admins add listings from permitted sources. Empty states explain this.
- **Translations:** the section navigation, home headline, scam warning and error messages go through the app's existing `t()` dictionary (`src/lib/i18n.tsx`, keys `opps.*`). Bemba and Nyanja text still needs native speakers; until then those keys show English. The rest of the Opportunities pages are not yet moved to `t()`. Tonga and Lozi aren't app languages yet: adding them also needs the `preferredLanguage` values extended in the database and `auth.updateProfile`.
- **Districts and towns** cover the main ones per province; unknown towns can still be typed where free text is allowed.
- **Candidate invites** create an in-app notification only.
- **Employer pricing:** payment isn't connected yet. Mobile money and card payments are planned; until then the employer portal shows paid plans as "Coming soon" and nothing can be bought.
- **Legacy jobs removed:** the old Find Work page, its `job` router, and the `jobs` / `job_applications` tables are gone (migration `0020_drop_legacy_jobs.sql`, approved 7 Dec 2026).
- **Migration test:** `0013_lockdown_rls_function.sql` is Supabase-specific and is skipped by the PGlite test (asserted).

## Launch checklist

- [ ] Approve and apply migrations 0018 and 0019 to production.
- [ ] Confirm the `employer-docs` bucket is private after the first upload.
- [ ] Confirm `CRON_SECRET` is set and the new cron appears in Vercel.
- [ ] Assign moderators; agree a review time target (the UI says "usually within 2 working days").
- [ ] Onboard a first set of real, verified employers and approved partner sources.
- [ ] (Optional) Set the Gemini, Resend and WhatsApp template variables, and send a test alert to a staff account.
- [ ] Check the scam-safety copy with a local partner (e.g. the Department of Labour) before promoting.
- [x] Remove the legacy `jobs` tables (migration 0020).
