# Job Application Tracker

Track job applications on a Kanban board, paste a job posting to have Claude
fill in the form, get a daily email about applications that have gone quiet,
and see basic stats about how your search is going.

Single-user for now. The plan and scope live in [`docs/roadmap.md`](docs/roadmap.md).

![Dragging application cards between status columns on the Kanban board](docs/screenshots/board-drag.gif)

![Stats page with conversion rates, status breakdown and applications per week](docs/screenshots/stats.png)

## Stack

| | |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Web (`apps/web`) | Next.js 15 (App Router), React 19, Tailwind, shadcn/ui |
| API (`apps/api`) | NestJS 11, Prisma, PostgreSQL |
| Jobs | BullMQ + Redis |
| AI | Anthropic Claude API (`@anthropic-ai/sdk`) |
| Email | Resend (REST API) |
| Shared (`packages/`) | `types` (zod schemas + TS types), `config` (eslint, tsconfig, tailwind) |

## Running locally

Requires Node 20+, pnpm 9 (`corepack enable`) and Docker.

```bash
pnpm install
docker compose up -d                       # Postgres on :5433, Redis on :6380
cp apps/api/.env.example apps/api/.env     # fill in the JWT secrets and ANTHROPIC_API_KEY
cp apps/web/.env.local.example apps/web/.env.local
pnpm --filter api prisma:migrate           # apply migrations
pnpm dev                                   # web on :3000, api on :3001
```

Leave `RESEND_API_KEY` empty in development: reminder emails are then logged
instead of sent.

## Commands

```bash
pnpm dev                           # web + api together
pnpm lint                          # whole workspace
pnpm typecheck                     # tsc --noEmit everywhere
pnpm --filter api test             # backend unit tests (Jest)
pnpm --filter api test:e2e         # backend e2e (Supertest; needs Postgres + Redis)
pnpm --filter web test             # frontend tests (Vitest + Testing Library)
pnpm --filter api prisma:migrate   # create and apply a migration
```

Deployment (Vercel + Railway) is described in [`docs/deploy.md`](docs/deploy.md).

## Architecture decisions

**One zod schema per contract, shared by both sides.** Request bodies,
responses, env vars and AI output are all validated with zod. The schemas live
in `packages/types`, so the API validates input with the same schema the web
form uses, and the web app parses API responses with it too. `any` is not
allowed; unknown data is `unknown` until a schema narrows it.

**Controller → Service → Repository.** Controllers only validate and
delegate. Business logic sits in services, and each module's repository is the
only code that touches Prisma. Pure calculations, such as the stats
aggregation and the reminder "is this due?" rule, live in plain functions so
they can be unit-tested without Nest or a database.

**Soft deletes in one place.** Nothing is hard-deleted. A Prisma client
extension (`apps/api/src/prisma/soft-delete.extension.ts`) turns `delete` into
setting `deletedAt` and filters deleted rows out of reads, so individual
queries don't need to remember to.

**Slow work runs in BullMQ jobs.** AI calls and emails never run inside a
request. Parsing a job posting returns `202` and queues a job, and the web app
polls for the result. Reminders run on a daily BullMQ job scheduler that
queues one digest job per user.

**AI output is untrusted input.** Every Claude call goes through the `ai/`
module. Prompts live in `ai/prompts/`, and token usage is logged on every call
(and stored per parse). The model's output is parsed with zod; if it doesn't
match, the job retries, and the raw output is never shown. Errors that won't
succeed on retry (bad request, auth) fail at once. The API key exists only on
the backend.

**Auth cookies are re-issued on the web origin.** The API issues a JWT access
token and a refresh token as httpOnly cookies. In production the web app and
the API run on different sites, so the browser would treat the API's cookies
as third-party and drop them. Instead the browser only ever talks to the web
app: server components and server actions call the API and re-set its cookies
on the web origin (`apps/web/src/lib/auth-cookies.ts`). Refresh tokens get
their own table so they can be rotated and revoked per device.

**Server components by default.** Data is read in server components, and
mutations go through server actions with `useActionState`. `"use client"` is
used only where it's needed (the drag-and-drop board, the job-posting import,
forms driven by `useActionState`).
The stats charts are plain HTML and CSS rendered on the server, with no chart
library and no client JS.

**Reminders fire once per stretch of silence.** An application is "stale"
when it's `APPLIED` or `INTERVIEWING` and hasn't been updated for the
user's threshold (`REMINDER_STALE_DAYS` unless set on `/settings`). Sent reminders are logged in their own
`ApplicationReminder` table rather than on `Application`, because writing
there would bump `Application.updatedAt`, which is the very signal the rule
reads. Each email carries a per-user, per-day idempotency key, so a retried
job doesn't send it twice.

**Status history lives in `Activity`.** Creating an application and every
real status change write an `Activity` row in the same nested Prisma write as
the update, so the log can't drift from the application. The statuses are
stored as structured `fromStatus`/`toStatus` columns, not only as display
text, because the stats query reads them: an application "reached" a status
if it's its current one or appears on either end of any history entry.

**Notes and interviews count as follow-up.** Adding a note or scheduling,
moving or cancelling an interview bumps `Application.updatedAt` in the same
transaction, so the stale reminder doesn't nag about an application you're
actively working on. Interviews are their own table (they can be moved or
cancelled); notes are `NOTE` entries in `Activity`, the only kind of history
entry that can be deleted.

**Contacts don't.** Recruiters and other people are stored per application
in their own `Contact` table. Saving one writes no history entry and leaves
`Application.updatedAt` alone: writing down who the recruiter is isn't
following up, so it shouldn't silence the stale reminder.

**Attachments live in Postgres.** The CV or cover letter sent with an
application is stored as `bytea` in an `Attachment` row (up to 5 MB, 20 per
application), so there's no file storage service to run or back up
separately. List queries never select the bytes. The type is decided by the
file's extension *and* its first bytes (PDF, DOCX, TXT, PNG, JPEG); the
browser's MIME type is ignored. Downloads always come with
`Content-Disposition: attachment` and `nosniff`, so an uploaded file is never
rendered on our origin; the web app proxies them like the CSV and `.ics`
downloads. Like contacts, attachments write no history entry and don't count
as follow-up. Multer (already part of `@nestjs/platform-express`) parses the
upload; no new library.

**Planned follow-ups count only once they're done.** A `FollowUp` is a note
for a calendar day ("e-mail Jane again on Dec 3"), stored as a date without
time and read in the user's time zone. Planning or editing one leaves
`Application.updatedAt` alone; marking it done writes a `FOLLOW_UP_DONE`
history entry and bumps it, like a note. Due follow-ups go out in one e-mail
per user at `REMINDER_HOUR` local, from the same hourly scan as the stale
digest. `FollowUp.remindedAt` makes each one e-mailed once; moving it to
another day clears it. Because overdue, never-e-mailed follow-ups are always
included, a missed scan hour only delays them to the next day.

**Interview times belong to the browser.** A `datetime-local` input has no
time zone and server actions run in UTC, so the interview form converts the
value to ISO in the browser before submitting, and times are formatted on the
client after hydration (`useIsClient`), not on the server.

**Interview reminders scan instead of scheduling.** An hourly job e-mails
about interviews starting within `INTERVIEW_REMINDER_LEAD_HOURS` (24) rather
than queueing one delayed job per interview, so reschedules and cancellations
need no queue bookkeeping. `Interview.remindedForScheduledAt` records which
time was reminded about; a reschedule makes it differ, so the new time is
reminded again.

**Board filters live in the URL.** Search (position, company or location),
status, tech, work mode, date and salary filters are query params on `/applications`, read by the server component and passed
through to `GET /applications`, so a filtered board survives a refresh and can
be bookmarked. The filter bar is a plain `<form method="get">`, so it needs no
client JavaScript. Both sides parse the params with the same zod schema; the
page drops an invalid field instead of failing. Prisma doesn't escape `%` or
`_` in `contains`, so the repository escapes them itself.

**Settings override env defaults.** Time zone and stale threshold are
nullable columns on `User`; null means `REMINDER_TZ` / `REMINDER_STALE_DAYS`,
so changing the env still moves every user who never picked a value. One
helper (`settings/effective-settings.ts`) resolves them for the reminder jobs
and the stats stale count, and falls back to the default if a stored zone is
no longer valid, so one row can't break a scan for everyone.

**Digests go out at the user's local time.** The digest scan runs every hour
(UTC) and only queues users whose local hour is `REMINDER_HOUR` (9), so each
user gets it at 09:00 in their own zone. The digest date in the idempotency
key is the user's local date. Both send jobs re-read the settings, so turning
a reminder off also stops one that's already queued.

**CSV import is all-or-nothing and skips duplicates.** `POST /applications/import`
validates every row with the same zod schema as `POST /applications` and
rejects the whole file (with row numbers) if any row is invalid, so a
half-imported file never needs cleaning up. Rows matching an application the
user already has (company and position ignoring case, plus applied day) are
skipped, so re-uploading a file or an export adds nothing. It runs in the
request, not as a BullMQ job: at most 1 000 inserts in one transaction.
`GET /applications/export` takes the board filters; the web app proxies it
through a route handler because the auth cookies live on the web origin.
Cells starting with `= + - @` get a leading `'` against spreadsheet formula
injection, and import strips it again. The CSV reader/writer is a small
hand-written one in `applications/csv/`, not a library.

**Delete means archive.** Nothing is hard-deleted, so the UI calls it
"Archive": `DELETE /applications/:id` sets `deletedAt` and writes an
`ARCHIVED` history entry, `GET /applications/archived` lists them and
`POST /applications/:id/restore` brings one back (with a `RESTORED` entry and
a fresh `updatedAt`, so the stale digest doesn't fire right away). The
soft-delete extension adds `deletedAt: null` to every top-level read unless
the query sets `deletedAt` itself; `undefined` still gets the default.

**Salary is a Decimal string.** `salaryMin` / `salaryMax` are
`Decimal(12, 2)` columns and travel over HTTP as strings (`"65000.00"`), so
money is never rounded through a JS float. Amount, currency (ISO 4217) and
period (year / month / hour) are checked together by one shared function,
`salaryIssues`, which the zod schemas use and the service runs again on the
stored values merged with a PATCH. A currency or period without an amount is
dropped. The AI parser also extracts salary, location and work mode; the web
app drops anything unusable before pre-filling the form. Location, work mode
and salary show on the Kanban cards and are columns in the CSV export and
import (amounts as `65000.00`, enums like `REMOTE` / `YEAR`; import accepts
lower case). The salary filter compares only like with like: an amount
needs a currency and a period, which must match exactly (no conversion), and
an application matches when its range overlaps the filter's (a one-sided
range counts as that single amount). Applications without a salary never
match an amount.

**Calendar files and a secret feed URL.** Interviews download as `.ics`
files built by a small RFC 5545 writer in `interviews/ics.ts` (escaping and
75-byte line folding). Each event has a stable `UID`, so a newer file or feed
updates the event. Calendar apps can't send our auth cookies, so the
subscription feed (`GET /calendar-feed/:token.ics`, created in Settings) is
authorised by a random 256-bit token in its URL. Only the token's SHA-256 is
stored: the link is shown once, and a lost link is replaced, which revokes
the old one. A fast hash is enough for a random token of that size, and it
can be looked up through a unique index.

**Password reset without a secret in the queue.** "Forgot password?" e-mails
a one-time link that works for an hour (`PASSWORD_RESET_TTL_MINUTES`).
`POST /auth/forgot-password` always answers 202, so it doesn't reveal which
e-mails have accounts, and only records the request; the BullMQ job creates
the token and sends the e-mail, so the raw token never sits in Redis. Only
its SHA-256 is stored (same reasoning as the calendar feed). A newer request
makes older links and queued jobs obsolete, and a two-minute cooldown per
account limits e-mail spam without a rate-limit library. Resetting signs out
every session.

**Account deletion is a soft delete that anonymises.** The project keeps
to soft deletes, so deleting an account sets `deletedAt` on the user and
their applications instead of removing rows, but it also overwrites the
e-mail, name and password hash and clears every token, so the e-mail is free
for a new account and nothing can log in. Every protected request now checks
that the user still exists (one indexed lookup), because an access token
would otherwise outlive the account by up to 15 minutes. The data export is
one versioned JSON file without attachment contents, to keep it small and
avoid a ZIP library.

**Tags are their own model.** Unlike the tech stack (a plain `String[]`),
tags are a `Tag` table with a fixed color palette, linked to applications
through an implicit many-to-many relation, so renaming or deleting a tag
changes it everywhere. Deleting a tag is a soft delete; the links stay in
the join table and deleted tags are filtered out when reading. The links
themselves are part of the application and are replaced with `set`, like a
tech stack entry. Names are unique per user ignoring case, checked in the
service because Prisma can't model a partial unique index.

**Few dependencies.** New libraries need a reason. Resend is called with
plain `fetch` instead of its SDK, the charts use no library, and drag and drop
(`@dnd-kit/core`) was added only after it was agreed on.

### Known limitations

- **Status history starts in Nov 2026.** Applications created earlier got a
  backfilled "Added" entry with an unknown initial status; changes made before
  then aren't known, so stats can undercount for those applications.
- **A missed scan hour skips that day's digest.** If the API is down during
  a user's 09:00 hour, they get no digest that day; the next one covers the
  same applications.
- **Tech filter is case-sensitive.** Tech stack entries are stored as typed,
  so "React" and "react" are separate filter options.
- **Import can leave unused companies.** Companies are found or created
  before the import transaction, so a failed write can leave a new, unused
  `Company` row. Harmless for a single user.
- **No currency or period conversion.** Salaries are shown as entered; the
  salary filter only compares the same currency and period, and the board
  can't sort by salary.
- **Attachments are kept in the database.** Fine for one user's CVs, but
  they make database backups bigger; moving them to object storage would be
  the next step if that ever matters. They aren't in the CSV export.
- **Calendar events are always one hour.** Interviews have no stored
  duration. A downloaded file doesn't sync; subscribe in Settings for that.
  How often a subscribed calendar refreshes is up to the calendar app (Google
  Calendar can take hours), and the API must be reachable from the internet.
- **Deleted accounts' data stays in the database.** Applications, contacts
  and files of a deleted account are hidden, not erased; a scheduled hard
  delete would be the next step if that is needed.
- **Tags aren't in the CSV.** The CSV export and import have no tags
  column, and the board filters by one tag at a time.
- **No rate limit per IP.** The password reset cooldown is per account; there
  is no general request throttling yet.
- **Not deployed yet.** The Railway deploy is on hold while Railway has new
  signups paused (see the roadmap).
