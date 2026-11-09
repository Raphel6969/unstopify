# Unstopify

Unstopify is a notification-first deadline assistant for Unstop opportunities. It keeps the product focused on the next action: review a discovered deadline, enable reminders, and get notified on time.

The current vertical slice includes:

- A dark, responsive React dashboard with a low-noise deadline list.
- Review flow with one-click “Remind me” and “Ignore” actions.
- Manual “Add deadline” fallback form.
- Summary cards for the next deadline, active reminders, and review inbox.
- A FastAPI `/api/health` endpoint that does not touch the database.

## Run locally

```powershell
cd frontend
npm install
npm run dev
```

In another terminal:

```powershell
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

For real integrations, copy `.env.example` to `.env` and provide:

- Google OAuth web-client credentials, with the callback URL
  `http://localhost:8000/api/integrations/gmail/callback` registered in Google Cloud.
- A Telegram bot token. Create one with BotFather, send it `/start`, then register the
  numeric chat ID in Connections. The UI can send a real test message.
- A Meta WhatsApp Cloud API token and phone-number ID. Recipients must already be allowlisted in Meta, and the UI accepts E.164 numbers such as `+919876543210`.

The Connections screen now opens the real Google consent flow, reads only messages matching
`from:(unstop.com) newer_than:90d`, and can send provider test messages. Provider credentials
are intentionally never committed. The current OAuth/channel storage is in-memory scaffolding;
the next persistence milestone should encrypt Gmail refresh tokens and move channel records into
Postgres before deployment.

After Gmail sync, the frontend fetches normalized deadlines from `/api/deadlines`, replaces
the fixture list, preserves review decisions during a sync, and calculates countdowns for
recognized dates. The backend must never log into an Unstop account or store Unstop
credentials; the planned ingestion sources are read-only Gmail and permitted public
opportunity details.
