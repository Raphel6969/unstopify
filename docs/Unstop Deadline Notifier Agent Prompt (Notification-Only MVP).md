# Unstop Deadline Notifier: Agent Prompt (Notification-Only MVP)

One job: read each teammate's Unstop deadlines, store them, and send timely reminders on WhatsApp. Search, recommendations, discovery feeds and team dashboards are **out of scope**.

Stack: FastAPI + small React UI, Neon Postgres, one Render free web service, WhatsApp Cloud API with Telegram as fallback. Budget target: ₹0.

## 0. Instructions to the coding agent

You are building a small multi-user tool for a team of about 4 students who keep missing Unstop deadlines (PPT submissions, quizzes, forms, rounds, registrations). **A reminder that arrives on time is the only thing that matters.** Keep everything else minimal.

Rules:

1. Do **Milestone 0 (spikes)** first and stop for approval. Do not start Milestone 1 before the owner approves your spike report.
2. When reality contradicts this document, stop and report with a proposed alternative. Do not silently work around it.
3. No paid services, no Redis or Celery, no libraries needing paid keys. No secrets in Git; maintain `.env.example`.
4. Boring and small: Python 3.12, FastAPI, SQLAlchemy 2 (sync) with psycopg 3, Alembic, APScheduler (in-memory), httpx, pydantic v2, cryptography (Fernet). Frontend: React + TypeScript + Vite + Tailwind, dark-first, served by FastAPI as static files (one Render service, same origin).
5. All times stored as UTC `timestamptz`; default display timezone `Asia/Kolkata`.
6. Never call live Unstop, Google, Meta or Telegram in CI. Use recorded fixtures and fakes.

## 1. Decisions and honest limits

### 1.1 Reading "my Unstop"

A server cannot log into a student's Unstop account without storing their password or session cookies. **Do not do that.** Do not bypass CAPTCHA or anti-bot measures, and do not run server-side Playwright against authenticated Unstop pages.

Deadlines come from three permitted sources, in priority order:

1. **Gmail (primary).** Unstop's emails for registrations, rounds, announcements and reminders. Read-only Gmail OAuth, filtered to Unstop senders.
2. **Unstop's public opportunity data (enrichment).** Once an email gives an opportunity URL or id, fetch that opportunity's public details (round dates, submission windows). Unstop has no documented API, but its own site uses public JSON endpoints (e.g. `https://unstop.com/api/public/opportunity/search-result`). These are **unofficial, may change, and their terms-of-service stance is unclear**. The agent must find the per-opportunity detail endpoint in Milestone 0, keep requests rare and polite (identifying User-Agent, at most 1 request per second, only for opportunities the user is registered in, at most every 12 hours), and treat failure as non-fatal.
3. **Optional later: a user-run browser extension** that reads the user's own logged-in "registered" page and POSTs a list of opportunity ids to the backend with a personal token. The user triggers it; the server never sees their Unstop credentials. Only build after Milestone 4 and only if the owner asks.

A "scraper of my Unstop account" is therefore replaced by Gmail plus public details. State this clearly in the README.

### 1.2 WhatsApp is the target channel, but it is not unconditionally free

- **Meta WhatsApp Cloud API test number (free):** Meta creates a test business number for you and it can send free messages to **up to 5 verified recipient numbers**. Each recipient number must be added and verified in the Meta dashboard (Meta sends a confirmation code to that phone), and after the first template message the recipient must tap to allow the test number. This fits a team of 4, and the owner is one of the 5 slots.
- **Business-initiated messages need templates.** Free-form text only works if the user messaged the number in the last 24 hours (otherwise error 131047). Reminders are business-initiated, so the engine must send **pre-approved template messages**. Meta pre-provides only `hello_world`. M0 must prove whether a custom reminder template can be created and approved on the test account.
- **Test-account access tokens may expire every 24 hours** (reported by developers). M0 must prove whether a permanent System User token works with the test account; if not, WhatsApp on the free test number cannot run unattended and the plan changes.
- **Going beyond 5 people or a real number costs money.** Recently quoted India rates are about ₹0.145 per delivered utility template; for 5 people with about 30 reminders a month that is roughly ₹20 a month. Pricing and policy changed on 1 October 2026, so do not rely on this figure; report current rates. That is an owner decision, not something the agent turns on.
- **Never use Baileys or whatsapp-web.js or any unofficial WhatsApp automation.** Account-ban risk, and Render's ephemeral disk loses the session.
- **Telegram is the guaranteed free fallback** and the first channel to ship end-to-end. WhatsApp plugs into the same `NotificationChannel` interface.

### 1.3 Free hosting reality (checked 9 Nov 2026)

- Render free web service sleeps after 15 minutes without inbound traffic, takes about a minute to wake, may restart anytime, and has an ephemeral disk. 750 free instance hours per workspace per month fits **one** always-on service. Do not use Render Postgres (free ones expire).
- Neon free autosuspends after 5 minutes idle and has about 100 CU-hours a month (storage reported as 0.5 GB or 1 GB; design for 0.5 GB). A database woken every few minutes exhausts the quota mid-month.
- Therefore: the keep-alive ping never touches the DB; the scheduler works from an in-memory "next due" time and wakes the DB only when work is due; all jobs share fixed time slots (section 3).
- Unverified, check in M0: Render free may block outbound SMTP ports. Send email via an HTTPS API (Brevo or Resend), not SMTP.

## 2. User-facing flow

1. **Sign in** with Google (OpenID only, no passwords). Allowed only if the email is in `ALLOWED_EMAILS`.
2. **Connect Gmail** (read-only, only on click). Show exactly what is read: only Unstop emails; bodies are never stored.
3. **Connect a channel:**
   - Telegram: dashboard shows a one-time code; user sends `/start <code>` to the bot.
   - WhatsApp: user enters their number (E.164). Status becomes `awaiting_owner_approval`. The owner's admin page lists pending numbers with instructions to add and verify the number in Meta's dashboard and then press "Mark verified". The user then receives a test template message.
4. **Choose default reminder rules** (pre-filled: 3 days, 1 day, 3 hours before; send time 09:00 IST for day-based reminders; quiet hours 23:00 to 07:00 except reminders within 3 hours of the deadline).
5. **Ingestion** runs on schedule. Each deadline found enters the **Review inbox** as `needs_review`.
6. The user is notified on their channel: "3 new deadlines found, review them" with a link. In the web UI they tick "remind me" (and adjust offsets) or "ignore". A setting **"auto-approve new deadlines"** skips review and applies default rules. ("Ask me to set reminders" is implemented as this review step, because interactive WhatsApp replies are limited; a Telegram inline-button version may follow.)
7. **Reminders** fire at the computed times and keep working with the browser closed.
8. **Deadline changes** are detected, history is kept, and affected reminders are rescheduled with a notice.
9. **Export:** a button downloads all of the user's deadlines as CSV/XLSX. The database is the source of truth, but they asked for a spreadsheet-like view too.

## 3. Scheduler design (critical)

- `GET /api/health`: static JSON, **no DB, no job work**. UptimeRobot hits it every 5 minutes so Render stays awake.
- `POST /api/internal/tick`: `Authorization: Bearer $TICK_SECRET` (constant-time compare). Called by cron-job.org every 10 minutes and by a GitHub Actions cron every 30 minutes as backup (GitHub disables scheduled workflows after 60 days of repo inactivity; put this in the runbook). Calls `run_due()`.
- An in-process APScheduler also calls `run_due()` every 60 seconds while the instance is awake. All entry points are safe to overlap.
- **WakePlan** (in memory): `next_reminder_at`, `next_ingest_at`, `next_housekeeping_at`. `run_due()` returns immediately without touching the DB when `now` is earlier than all of them. On boot the plan starts at "now" so one DB read catches up after a restart.
- Ingestion (Gmail sync plus Unstop enrichment) runs in fixed slots every 6 hours (for example 00:00, 06:00, 12:00, 18:00 IST), so one DB wake serves all users. `next_reminder_at` is the minimum `fire_at` of pending jobs; API changes that create or modify jobs update it. Round `fire_at` to a 15-minute grid so reminders cluster.
- **Neon budget:** each wake costs about 5 minutes of compute. Allow at most 48 wakes a day; target about 10. Log a `db_wake` event each time, expose today and month counts on an owner-only `/api/admin/stats`, and warn in the UI above 40 a day.
- **Queue:** `reminder_jobs` is the durable queue. Claim with `FOR UPDATE SKIP LOCKED LIMIT 50`; reset claims stuck in `sending` over 10 minutes; unique `dedupe_key` per job; advisory lock around ingestion.
- **Catch-up:** after downtime, reminders due within the last 6 hours are still sent; older ones are marked `missed` and summarized in one "you missed these" message per user.
- DB connection: Neon **pooled** URL, `sslmode=require`, `pool_pre_ping=True`, pool size at most 5, `pool_recycle=300`, retry the first connection 3 times with backoff (cold start). Alembic runs at startup under an advisory lock.
- The UI states plainly that reminders can arrive up to about 10 minutes late on free hosting. Last-hour reminders are the most exposed.

## 4. Data model (minimal)

- `users` (id, email unique, name, google\_sub unique, timezone, is\_owner, created\_at)
- `gmail_integrations` (user\_id PK, account\_email, encrypted\_refresh\_token, history\_id, status, last\_synced\_at, last\_error)
- `channels` (id, user\_id, kind `whatsapp|telegram|email`, address (E.164 / chat id / email), status `pending|awaiting_owner_approval|verified|failed|disabled`, verified\_at)
- `prefs` (user\_id PK, default\_offsets\_minutes int\[\] default {4320,1440,180}, send\_time\_local default 09:00, quiet\_start, quiet\_end, paused\_until, auto\_approve bool default false, primary\_channel\_id, fallback\_channel\_id)
- `opportunities` (id, source `unstop`, external\_id, title, organizer, url, fetched\_at, content\_hash; unique(source, external\_id))
- `deadlines` (id, user\_id, opportunity\_id nullable, kind enum `registration|round|quiz|submission|ppt|form|event_start|result|other`, title, due\_at, due\_at\_precision enum `datetime|date_only`, origin enum `email|unstop_public|manual`, origin\_ref (e.g. Gmail message id), confidence real, state enum `needs_review|active|ignored|done|expired`, remind\_offsets int\[\] nullable (override), created\_at; unique(user\_id, origin, origin\_ref, kind, due\_at))
- `deadline_history` (id, deadline\_id, previous\_due\_at, new\_due\_at, detected\_at)
- `reminder_jobs` (id, user\_id, deadline\_id, channel\_id, offset\_minutes, fire\_at, status `pending|sending|sent|failed|missed|cancelled`, attempts, next\_attempt\_at, last\_error, provider\_message\_id, sent\_at, dedupe\_key unique)
- `sync_runs` (id, job, started\_at, finished\_at, status, stats jsonb)
- `audit_log` (id, user\_id, action, detail jsonb, at); prune after 180 days

Storage hygiene: never store raw email bodies or raw API payloads; store normalized fields and hashes only. Housekeeping marks past deadlines `expired` and deletes ones older than 90 days.

## 5. Ingestion pipeline

### 5.1 Gmail

- Scope `gmail.readonly` (the metadata-only scope cannot search by query). This is a Google **restricted scope**. While the OAuth consent screen is in "Testing", refresh tokens reportedly expire after 7 days. Plan: publish to "In production" **unverified** (expect an "unverified app" warning and a 100-user cap, fine for a team). M0 must confirm token lifetime and behavior.
- Per user, in the 6-hour slot: use `users.history.list` from the stored `history_id`; on expiry fall back to a bounded `messages.list` with a query for Unstop senders and recent dates. Sender addresses and subject patterns live in config.
- **Do not guess Unstop's email formats.** The owner supplies 3 to 5 redacted real emails (registration confirmation, round announcement, deadline reminder, quiz invite if any). Build and test parsers on these fixtures.
- Extraction is rule-based: opportunity URL/id, title, date/time phrases (use `dateparser` with `Asia/Kolkata` default and `PREFER_DATES_FROM=future`), and kind by keyword (quiz, submit, PPT, deck, form, round, registration closes, results). Assign a `confidence` score. Date-only deadlines get `due_at_precision=date_only` and are treated as 23:59 IST of that day, with the UI saying so. Low confidence always goes to `needs_review`, even when auto-approve is on.
- Discard the body immediately after parsing. Keep only the message id as `origin_ref`.

### 5.2 Unstop public enrichment

- For each opportunity found in a user's emails: fetch public details by id and read rounds with dates (submission windows, quiz dates). Upsert `opportunities`; create `deadlines` with `origin=unstop_public`.
- Validate every query parameter against an allow-list. Unstop's list endpoint reportedly returns the whole archive for unrecognized filter values, so sanity-check response sizes and abort on anomalies.
- Reconcile email and public sources for the same opportunity and kind: prefer the source with the later `fetched_at` when they differ, keep both in history, and flag the conflict in review.
- If the endpoint fails 3 times in a row, send the owner a Telegram alert and show a banner; the Gmail path keeps working.

### 5.3 Manual entry

A "Add deadline" form (title, kind, date/time, link). Required fallback so users are never blocked.

### 5.4 Deadline change detection

If a deadline's `due_at` changes during reconciliation, write `deadline_history`, cancel and regenerate its pending reminder jobs, and send "Deadline changed: old → new; reminders rescheduled".

## 6. Reminder engine

1. **Materialize** jobs when a deadline becomes `active`, changes, or prefs change: one job per offset × channel. `fire_at = due_at − offset`; for whole-day offsets use `send_time_local` of that day; round to the 15-minute grid; skip past times. `dedupe_key = {user}:{deadline}:{offset}:{channel}` with `ON CONFLICT DO NOTHING`.
2. **Quiet hours:** move to the end of quiet hours, except reminders due within 3 hours of the deadline, which always send.
3. **Pause:** while `paused_until` is in the future, mark jobs `cancelled`.
4. **Delivery:** claim, send, record provider message id; on failure retry with backoff 1m, 5m, 30m, 2h, 6h (max 5). Permanent errors (recipient not allowlisted, blocked bot) mark the channel `failed` and show a UI banner. After the last attempt, fall back to the user's fallback channel once.
5. **Daily repeat** option: reminders every day at `send_time_local` until the deadline.
6. A "Send test" button sends through the selected channel.
7. **Message content** (concise, actionable): kind and title, due date and time in the user's timezone, time remaining, link. Example:

```
DEADLINE: Submission due in 3 days
XYZ Innovation Challenge (PPT)
Due: 20 Nov 2026, 11:59 PM IST
https://unstop.com/...
```

## 7. Channels

```python
class NotificationChannel(Protocol):
    def send(self, recipient: str, message: ReminderMessage) -> DeliveryResult: ...
```

`DeliveryResult` has `ok`, `provider_message_id`, `retryable`, `error_code`. Three implementations: `TelegramChannel`, `WhatsAppCloudChannel`, `EmailChannel` (HTTPS provider, default Brevo). The reminder engine knows nothing provider-specific.

**WhatsAppCloudChannel notes:**

- Template with variables, for example body: `Reminder: {{1}} ({{2}}) is due on {{3}}, in {{4}}. Link: {{5}}`. Body must not start or end with a variable; submit with Utility category. If M0 shows custom templates cannot be approved on the test account, report it rather than inventing a workaround.
- Free-form sends are used only when the user's last inbound message is under 24 hours old (store `last_inbound_at` from the webhook); otherwise use the template.
- Webhook `GET/POST /api/whatsapp/webhook` with Meta's verify token and `X-Hub-Signature-256` verification; handle delivery statuses (`sent`, `delivered`, `read`, `failed`) to update jobs. Handle error codes 131030 (not allowlisted) and 131047 (outside 24-hour window).
- Tokens come from environment variables. Never log them.

**TelegramChannel:** webhook mode (not polling) with `X-Telegram-Bot-Api-Secret-Token` verification, so Telegram's own requests wake a sleeping service. Commands: `/start <code>`, `/upcoming` (next 7 days), `/pause 24h`, `/resume`, `/test`, `/help`. Respect 429 `retry_after`; 403 means the user blocked the bot.

## 8. Security

- Google OpenID login; signed `HttpOnly`, `Secure`, `SameSite=Lax` session cookie; mutating requests require a custom header for CSRF.
- Encrypt Gmail refresh tokens with Fernet (`MultiFernet` for rotation). Request Gmail scope only when the user clicks Connect. Disconnect revokes the token with Google and deletes the row.
- Every query is scoped by `user_id`; write tests that attempt cross-user reads.
- Rate limit with slowapi on auth, tick, and webhook routes. Validate all input with pydantic. Webhooks verified by signature or secret header.
- Account deletion cascades through all data, revokes Google tokens, and unlinks channels.
- Structured JSON logs without tokens, email contents, or phone numbers in full (mask all but the last 4 digits).
- Security headers (CSP, HSTS, X-Content-Type-Options). Dependabot enabled.

## 9. UI scope (5 screens)

1. **Deadlines:** upcoming list with countdowns, state badges, filter by kind, per-item reminder override, mark done.
2. **Review inbox:** new `needs_review` deadlines with source (email or Unstop), confidence, one-click approve/ignore, bulk approve.
3. **Settings:** channels (link/verify/test), default offsets, send time, quiet hours, pause, auto-approve, timezone, calendar export (optional), delete account.
4. **Connections:** Gmail status, last sync, errors, connect/disconnect.
5. **Owner admin:** pending WhatsApp numbers, Neon wake stats, last ingestion runs, failed jobs.

Plus an "Add deadline" form and an Export CSV/XLSX button. Health banners: Gmail disconnected, channel failed, Unstop enrichment stale.

## 10. Repository and configuration

```
notifier/
  backend/app/{api,core,db,models,services,jobs,integrations/{gmail,unstop},channels/{telegram,whatsapp,email}}
  backend/alembic/  backend/tests/fixtures/
  frontend/src/  Dockerfile  render.yaml  docs/  .github/workflows/{ci.yml,tick.yml}
```

Environment: `DATABASE_URL`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `TICK_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `PUBLIC_BASE_URL`, `ALLOWED_EMAILS`, `OWNER_EMAIL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_TEMPLATE_NAME`, `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`.

CI on GitHub Actions: lint, type-check, tests against a Postgres service container. Never point tests at the production Neon project.

## 11. Milestones and acceptance criteria

**M0: Spikes (stop and report).** Deliver `docs/spike-report.md` covering:

- **WhatsApp:** send `hello_world` from a Render-hosted script to the owner and one teammate via the test number; check whether a permanent System User token works with the test account or the token expires every 24 hours; try creating a custom Utility template with variables and record whether it gets approved; confirm the 5-recipient allowlist; record current India pricing for going beyond it.
- **Gmail:** OAuth in "In production, unverified" mode; confirm refresh token lifetime and the warning screen; run a query on the owner's inbox (with consent) and list the real Unstop sender addresses and subjects.
- **Unstop:** find the public detail endpoint, save fixtures, show a field map with round names and dates; confirm submission or quiz dates are present for at least 2 real opportunities.
- **Render and Neon:** pooled connection from Render; cold-start latency; confirm minimum compute size and current quotas; confirm the free service stays awake with the pinger and the wake counter stays low; test whether outbound SMTP is blocked.
- **Telegram:** webhook echo working, and a sleeping service wakes on a message.
- **Email API:** one message via Brevo or Resend over HTTPS.
- Summarize which assumptions held, which failed, and proposed plan changes. List what is needed from the owner. If WhatsApp on the test account cannot run unattended, say so and recommend Telegram-first plus the cheapest compliant WhatsApp option.

**M1: Foundation.** Repo, Docker, Alembic, Neon, Google login with allow-list, sessions, `/api/health`, `/api/internal/tick` with WakePlan, deployed on Render with pinger and GitHub Actions backup. *Done when:* a teammate signs in on the live URL, the service stays awake for 24 hours, and the DB wake counter stays under 20 per day.

**M2: Telegram reminders end to end with manual deadlines.** Channels, Telegram linking and commands, deadlines CRUD, reminder materialization, delivery engine, retries, quiet hours, pause, test, catch-up. *Done when:* a reminder arrives on Telegram at the scheduled time after the service had been allowed to sleep, and killing the process mid-send produces exactly one message after restart.

**M3: Gmail and Unstop ingestion.** Gmail connect/disconnect, history-based sync, parsers from fixtures, Unstop enrichment, Review inbox, change detection, export. *Done when:* a fresh real Unstop email produces a `needs_review` deadline within one sync slot, repeated syncs create no duplicates, and a moved deadline reschedules reminders with a notice.

**M4: WhatsApp channel and teammate onboarding.** `WhatsAppCloudChannel`, template send, webhook and statuses, 24-hour-window logic, number submission and owner approval, onboarding checklist in the UI. *Done when:* all four teammates receive a real reminder on WhatsApp, and a failed WhatsApp send falls back to Telegram or email once.

**M5: Hardening.** Owner stats, runbook (rotate tokens, add teammate, what to do when Neon quota is near, when GitHub cron stops), account deletion, cross-user authorization tests, accessibility pass.

**Later, only on request:** browser extension, Google Calendar sync, additional sources.

## 12. Setup checklist for the owner

1. Telegram bot token via BotFather.
2. Google Cloud project, web OAuth client, consent screen, redirect URI for the Render URL.
3. Neon project (pooled connection string) plus a separate one for tests.
4. Render web service (Docker, Free plan) from the GitHub repo.
5. cron-job.org job (every 10 minutes, POST `/api/internal/tick` with bearer header) and an UptimeRobot monitor on `/api/health` with email alerts.
6. Meta developer account, WhatsApp app with Cloud API, test number, and each teammate's number added and verified in API Setup.
7. A Brevo or Resend account and API key.
8. 3 to 5 redacted real Unstop emails for parser fixtures.
9. The list of allowed teammate emails.

## 13. Known risks

- Unstop public endpoints are unofficial and may change or be restricted; Gmail remains the primary source.
- Free Render may sleep or restart; mitigated by pings, DB-backed queue, catch-up and external monitoring. Reminders may be up to about 10 minutes late.
- Neon quota depends on wake discipline; monitor from M1. The fallback is the pay-as-you-go plan, an owner decision.
- WhatsApp on a free test number is capped at 5 recipients and may need manual token renewal; Telegram guarantees delivery in the meantime.
- Gmail restricted-scope friction; manual entry and the Telegram channel always work.
- Date parsing from emails can be wrong; the review step exists for this reason, and low confidence is never auto-approved.

## 14. First instruction to paste to the agent

> Read `docs/PLAN.md` fully. Do not write application code yet. Execute Milestone 0 only: create the minimal spike scripts, run what you can, and write `docs/spike-report.md` with each spike's result, every assumption that failed, and proposed changes to the plan. List exactly what you need from me (tokens, accounts, sample emails) as a checklist. Stop after the report and wait for my approval.
