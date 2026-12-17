# Roadmap

Referenced from `CLAUDE.md` → *Scope discipline*. Phase 2 doesn't start until
Phase 1 is fully done and deployed.

## Phase 1 — Two-week plan

### Week 1 — working skeleton, deployed

**Day 1-2**
- Monorepo setup (pnpm workspaces + Turborepo, `packages/types`, `packages/config`)
- Prisma schema: `User`, `Application`, `Company`, `Activity`
- Auth: register / login / refresh, JWT (access + refresh) + httpOnly cookie

**Day 3-4**
- Application CRUD
  - NestJS: controller → service → repository (Prisma)
  - Next.js: list page + detail page

**Day 5**
- Deploy: Vercel (web) + Railway (api + Postgres + Redis) — see `docs/deploy.md`
  - Redis deferred to Day 8-9: nothing uses it until the BullMQ AI jobs
- GitHub Actions: lint + typecheck + test on push
- **Status (2026-11-01):** CI and the deploy runbook are merged; the deploy
  itself is postponed because Railway paused new signups after its 2026-10-21
  incident. Feature work continues locally until signups reopen.

**Definition of done for week 1:** you can add your own application on a live
URL. It doesn't need to look good — it needs to work.

### Week 2 — the part that actually adds value

**Day 6-7**
- Kanban board with drag & drop (applied → interview → offer → rejected)
- Needs a drag & drop library — decide and get sign-off before starting
  (candidate: `@dnd-kit/core`), per the "ask before adding a library" rule.

**Day 8-9**
- AI module: paste a job posting, Claude API extracts company / position /
  tech stack, validated with zod, runs as a BullMQ job
- Prompts live under `ai/prompts/`, not embedded in code
- **Status (2026-11-04):** done on `feat/ai-job-parser`. `POST /ai/job-postings`
  returns 202 and queues a BullMQ job. The web app polls `GET /ai/job-postings/:id`
  and pre-fills the new-application form; nothing is saved without the user.
  Adds `Application.techStack`. Libraries: `@anthropic-ai/sdk`, `bullmq` 5.x
  (bundles ioredis; 6.x doesn't), `@nestjs/bullmq` 11.x (12.x is ESM-only).

**Day 10**
- Cron + email reminders ("no update on application X for 7 days")
- Needs an email provider — decide before this day (candidate: Resend)
- **Status (2026-11-05):** done on `feat/email-reminders`. A BullMQ job
  scheduler runs a scan daily at 09:00 Europe/Istanbul (`REMINDER_CRON` /
  `REMINDER_TZ`) and queues one digest email per user listing `APPLIED` /
  `INTERVIEWING` applications whose `updatedAt` is 7+ days old
  (`REMINDER_STALE_DAYS`). Sends go through `ApplicationReminder` so an
  application is reminded once per stretch of silence, until it's updated
  again. Resend is called over plain `fetch` (no SDK), with an idempotency key
  per user per day; without `RESEND_API_KEY` (dev/test) emails are logged.
  No new libraries.

**Day 11-12**
- Tests (unit for service methods, e2e for auth + critical endpoints)
- README: architecture decisions section
- Basic stats charts
- **Status (2026-11-06):** done on `feat/stats-dashboard`. `GET /applications/stats`
  returns counts by status, applications per week (last 12 UTC weeks, by
  `appliedAt` falling back to `createdAt`), conversion rates, and the stale count
  (same rule as reminders). `/applications/stats` renders it with server-only
  HTML/CSS charts — no chart library. Conversion rates use current status only
  (no status history; `Activity.STATUS_CHANGE` is never written), so they're
  shown as minimums. Test coverage was audited: every business-logic service
  already had unit tests, and auth / applications / ai / notifications have
  e2e tests. `README.md` added with an architecture decisions section.

## Phase 2

Started on 2026-11-08 before the Phase 1 deploy, by the user's decision: the
deploy is still blocked on Railway signups, and all Phase 1 features are
merged. The deploy stays the one open Phase 1 item.

- **Status history**
  - **Status (2026-11-08):** done on `feat/status-history`. Creating an
    application writes an `APPLICATION_CREATED` activity, and every real status
    change writes a `STATUS_CHANGE` activity with new `Activity.fromStatus` /
    `toStatus` columns. Same-status updates (a Kanban card dropped back into its
    own column) add nothing. The migration backfills an "Added" entry with
    unknown status for existing applications. `GET /applications/:id/activities`
    returns the timeline newest first, and the detail page renders it.
    Conversion rates now count every status an application reached (current
    plus both ends of each history entry) instead of current status only.
    No new libraries.

- **Notes and interviews**
  - **Status (2026-11-09):** done on `feat/notes-interviews`. Notes are `NOTE`
    activities, added from the detail page's History section and soft-deleted
    (not editable); only NOTE entries can be deleted. Interviews are their own
    `Interview` model (kind, time, notes) under
    `/applications/:applicationId/interviews`, editable and cancellable (soft
    delete). Scheduling, rescheduling and cancelling write timeline entries;
    kind/notes-only edits don't. Adding a note or changing an interview bumps
    `Application.updatedAt`, so the stale reminder treats it as followed up.
    Interview times are converted to UTC in the browser and shown in the
    viewer's time zone. No new libraries.
- **Interview reminder e-mails**
  - **Status (2026-11-10):** done on `feat/interview-reminders`. An hourly
    BullMQ scan (`INTERVIEW_REMINDER_CRON`) queues one e-mail per interview
    starting within `INTERVIEW_REMINDER_LEAD_HOURS` (24), skipping cancelled
    interviews and REJECTED / WITHDRAWN or deleted applications. The send job
    re-checks before sending; `Interview.remindedForScheduledAt` makes it
    once per interview time, so a rescheduled interview is reminded again.
    Times are shown in `REMINDER_TZ`. Same queue, e-mail sender and retry
    handling as the stale digest. No new libraries.
- **Upcoming interviews**
  - **Status (2026-11-10):** done on `feat/upcoming-interviews`.
    `GET /interviews/upcoming?days=7` (1-30) lists the user's interviews from
    an hour ago through the window, soonest first, with the application and
    company; cancelled interviews and REJECTED / WITHDRAWN or deleted
    applications are left out (same rule as reminders, now shared as
    `ClosedApplicationStatusValues`). The applications page shows them above
    the board when there are any. No schema change, no new libraries.
- **Search and filters**
  - **Status (2026-11-11):** done on `feat/application-filters`.
    `GET /applications` takes `q` (case-insensitive, position or company),
    repeated `status`, `tech` (exact entry) and inclusive UTC `from` / `to`
    days on `appliedAt` falling back to `createdAt`; all combine with AND.
    `GET /applications/tech-stack` lists the user's distinct tech entries for
    the dropdown. The board's filter bar is a server-rendered GET form, so
    filters live in the URL; invalid params are dropped. Upcoming interviews
    aren't filtered. No schema change, no new libraries.
- **User settings**
  - **Status (2026-11-12):** done on `feat/user-settings`. `/settings` lets
    a user change their name, time zone, stale digest on/off and its day
    threshold (1-90), and interview reminders on/off (`GET`/`PATCH /settings`,
    new nullable / boolean columns on `User`). Unset values fall back to
    `REMINDER_TZ` / `REMINDER_STALE_DAYS`. The digest scan is now hourly and
    sends at `REMINDER_HOUR` (9) in each user's zone (`REMINDER_CRON` removed);
    interview reminder times use the user's zone; the stats stale count uses
    the user's threshold. No new libraries.
- **CSV import / export**
  - **Status (2026-11-15):** done on `feat/csv-import-export`.
    `GET /applications/export` downloads the user's applications as CSV
    (UTF-8 with BOM, CRLF), honouring the board's filters; the board's
    "Export CSV" link goes through a web route handler. `POST /applications/import`
    takes the file's text (up to 1 000 rows / 1 MB), matches headers by name,
    validates every row with `CreateApplicationInputSchema` and is
    all-or-nothing: any invalid row rejects the file with row-numbered errors.
    Rows matching an existing application (company + position ignoring case,
    plus applied day) or an earlier row are skipped and counted. Imported
    applications get an "Imported as <status>" history entry. Formula-like
    cells are prefixed with `'` on export and restored on import. JSON and
    server action body limits raised to 2 MB. No schema change, no new
    libraries (hand-written RFC 4180 parser).
- **Archive and restore**
  - **Status (2026-11-16):** done on `feat/archive-restore`. The detail
    page's "Delete" is now "Archive" (still `DELETE /applications/:id`, a soft
    delete) and writes an `ARCHIVED` history entry. A new "Archived" page
    (`GET /applications/archived`) lists them with a Restore button
    (`POST /applications/:id/restore`, writes `RESTORED`). New `ActivityType`
    values via migration. The soft-delete extension now keeps an explicit
    top-level `deletedAt` filter. No new libraries.

- **Salary and location**
  - **Status (2026-11-19):** done on `feat/salary-location`. Applications
    get `location` (text), `workMode` (on-site / hybrid / remote) and a salary
    range: `salaryMin` / `salaryMax` (`Decimal(12, 2)`, strings over HTTP),
    `salaryCurrency` (ISO 4217) and `salaryPeriod` (year / month / hour).
    An amount needs a currency and period, and min must not exceed max; a
    PATCH is checked against the stored values. The detail page shows
    "Berlin · Hybrid · €60,000–€75,000 / year". The AI parser now fills
    location, work mode and salary instead of writing the location into
    notes (parses stored before this read back as failed). CSV, board
    filters and Kanban cards followed on 2026-11-22 (see below). No new
    libraries.

- **Interview calendar export**
  - **Status (2026-11-20):** done on `feat/interview-calendar`. Interviews
    download as iCalendar files: "Add to calendar" on each upcoming
    interview (`GET /applications/:applicationId/interviews/:interviewId/calendar`)
    and "Download all (.ics)" above the board (`GET /interviews/calendar`,
    every upcoming interview with no window limit, same rules as the
    upcoming list). Events are an hour long (no duration is stored), in UTC,
    with a stable UID so re-importing updates instead of duplicating. The web
    app proxies both through route handlers. Download only, no subscription
    feed. Hand-written RFC 5545 output (escaping, 75-byte folding). No schema
    change, no new libraries.
- **Salary and location across the app**
  - **Status (2026-11-22):** done on `feat/salary-location-everywhere`. The
    CSV export and import have `location`, `workMode`, `salaryMin`,
    `salaryMax`, `salaryCurrency` and `salaryPeriod` columns (after
    `techStack`); import upper-cases work mode and period, checks salary with
    the same rules as the form, and still accepts older files without these
    columns. The board search `q` also matches the location, and a new
    `workMode` filter (one value) joins the filter bar and the CSV export.
    Kanban cards show "Berlin · Hybrid" and the salary range when set; the
    card and the detail page share `formatLocation`. No salary filter (no
    currency conversion). No schema change, no new libraries.
- **Contacts**
  - **Status (2026-11-23):** done on `feat/contacts`. Each application can
    list people at the company: name (required), role, e-mail, phone,
    LinkedIn URL (http/https only, since it's rendered as a link) and notes,
    in a new `Contact` model (per application, soft delete). CRUD under
    `/applications/:applicationId/contacts`; the detail page shows them
    between Interviews and History with mailto/tel/LinkedIn links, edit and
    remove. Contacts write no history entries and don't bump
    `Application.updatedAt`, so they don't count as follow-up for the stale
    reminder. Not in CSV import/export. No new libraries.
- **Follow-up reminders**
  - **Status (2026-11-27):** done on `feat/follow-ups`. Each application can
    have planned follow-ups: a day (no time), a note and optionally one of
    its contacts, in a new `FollowUp` model (soft delete). CRUD under
    `/applications/:applicationId/follow-ups` plus `POST …/:id/done`, which
    writes a "Followed up: …" history entry (`FOLLOW_UP_DONE`) and bumps
    `Application.updatedAt`, so it counts for the stale reminder; planning
    and editing don't. Done follow-ups can't be edited or reopened.
    `GET /follow-ups/due` lists open ones due today or earlier in the
    user's time zone (REJECTED / WITHDRAWN and deleted applications left
    out); the board shows them above upcoming interviews and the detail page
    marks them red. The hourly digest scan also queues one "follow-ups due"
    e-mail per user at `REMINDER_HOUR` local; `remindedAt` sends each
    follow-up once, and changing its day clears it. New `/settings` switch
    `followUpRemindersEnabled`. Not in CSV, no recurring follow-ups. No new
    libraries.
- **Salary filter**
  - **Status (2026-11-30):** done on `feat/salary-filter`. `GET /applications`
    takes `salaryCurrency`, `salaryPeriod`, `salaryAtLeast` and
    `salaryAtMost`. Currency and period match exactly (no conversion); an
    amount needs both. An application matches when its salary range overlaps
    [at least, at most]; a one-sided range counts as that single amount, and
    applications without a salary never match an amount. The board's filter
    bar has a salary row and the CSV export honours it. The page now drops
    invalid filter fields until the rest is valid (a bad currency also drops
    the amount that needed it). No schema change, no new libraries.
- **Attachments**
  - **Status (2026-12-02):** done on `feat/attachments`. Each application
    can keep files (CV, cover letter, other) in a new `Attachment` model,
    stored in Postgres as `bytea` (user's decision: no storage service).
    PDF, DOCX, TXT, PNG and JPEG up to 5 MB, at most 20 per application; the
    type is checked from the file's bytes against its extension, not from the
    browser's MIME type. `GET`/`POST` (multipart) under
    `/applications/:applicationId/attachments`, `GET …/:id/download` (always
    a download, `nosniff`) and `DELETE` (soft delete). The detail page lists
    them between Contacts and History with upload and remove; downloads go
    through a web route handler. No history entries, no `updatedAt` bump.
    Not in CSV, no replacing a file in place. No new libraries (Multer comes
    with `@nestjs/platform-express`).
- **Interview calendar subscription**
  - **Status (2026-12-08):** done on `feat/calendar-feed`. Settings has a
    "Calendar subscription" section that creates a secret feed URL
    (`POST /calendar-feed`), replaces it (the old URL stops working) or turns
    it off (`DELETE /calendar-feed`). `GET /calendar-feed/:token.ics` needs
    no session; the 256-bit token is stored only as a SHA-256 hash
    (`User.calendarFeedTokenHash`, unique), so the URL is shown once (user's
    decision). Unknown, revoked and malformed tokens are the same 404. The
    feed has the same interviews as "Download all" plus those from the last
    30 days (user's decision), so past events don't vanish, with calendar
    name and one-hour refresh hints. The URL points straight at the API (no
    web proxy, no cookies involved). The board links to it next to "Download
    all". No new libraries.
- **Password reset**
  - **Status (2026-12-09):** done on `feat/password-reset`. "Forgot
    password?" on the login page leads to `/forgot-password`;
    `POST /auth/forgot-password` always returns 202 (no account enumeration)
    and, at most every 2 minutes per account, records the request and queues
    a `send-password-reset` job on the reminders queue. The job creates a
    256-bit token (only its SHA-256 is stored, in new `User` columns), so no
    secret is kept in Redis, and e-mails `WEB_ORIGIN/reset-password?token=…`.
    The link works once and expires after `PASSWORD_RESET_TTL_MINUTES` (60);
    a newer request replaces it. `POST /auth/reset-password` sets the new
    password and revokes every refresh token in one transaction; unknown,
    expired and used tokens are the same 400. The user then logs in again
    (no auto-login). No new libraries.
- **Data export and account deletion**
  - **Status (2026-12-10):** done on `feat/account-export-delete`. Settings
    has "Your data" and "Delete account". `GET /account/export` downloads one
    JSON file (`format: "job-tracker-export"`, `version: 1`) with the user's
    profile and settings and every application, archived ones included
    (`archivedAt`), with history, interviews, contacts, follow-ups and
    attachment metadata; removed child rows, secrets and file contents are
    left out (user's decision: files stay downloadable one by one).
    `DELETE /account` needs the password (a wrong one is 403, so the web app
    doesn't treat it as a lost session) and, in one transaction, soft-deletes
    and anonymises the user (user's decision: no hard delete), soft-deletes
    every active application and AI parse, clears the calendar feed and reset
    tokens and revokes every session. The e-mail can register again.
    `AccessTokenGuard` now also checks that the user still exists, so an
    access token stops working at once. No schema change, no new libraries.
- **Tags**
  - **Status (2026-12-17):** done on `feat/tags`. Users create their own tags
    in Settings (name up to 30 characters, unique per user ignoring case; one
    of eight colors; at most 50 tags) and can rename, recolor or delete them
    (soft delete; a deleted tag disappears from every application). New
    `Tag` model with an implicit many-to-many to `Application` (user's
    decision: a model rather than a text list, so tags have colors and change
    everywhere at once). CRUD under `/tags`; `GET /tags` includes each tag's
    count of non-archived applications. Applications take `tagIds` (at most
    10, only the user's own tags, else 400) on create and update and return
    `tags`; `GET /applications` takes `tag` (one tag id). The application
    form has tag checkboxes, and Kanban cards, the detail page and the
    archive show colored chips; the board's filter bar has a Tag select.
    The account export lists tags. Not in CSV, not set by the AI parser, no
    history entries. No new libraries.

## Out of scope until explicitly requested

See `CLAUDE.md` → *Scope discipline*:

- Multi-tenant / team support
- Payments / subscriptions
- Mobile app
- Real-time (WebSocket) features
- LinkedIn/Indeed scraping

## Open decisions (resolve when the relevant day arrives)

- [x] Drag & drop library for the Kanban board (Day 6-7) → `@dnd-kit/core`
- [x] Email provider for reminders (Day 10) → Resend, via its REST API (no SDK)
- [x] Chart library for stats (Day 11-12) → none; plain HTML/CSS server components
