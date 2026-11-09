import os
import re
import secrets
from datetime import datetime
from email.utils import parsedate_to_datetime
from urllib.parse import urlencode

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="Unstopify", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

oauth_states: set[str] = set()
connected_gmail: dict[str, dict[str, str]] = {}
channels: list[dict[str, str]] = []
deadlines: list[dict[str, object]] = []


class ChannelRequest(BaseModel):
    kind: str = Field(pattern="^(telegram|whatsapp)$")
    address: str = Field(min_length=3, max_length=80)


class TestMessageRequest(BaseModel):
    kind: str = Field(pattern="^(telegram|whatsapp)$")
    address: str = Field(min_length=3, max_length=80)
    message: str = Field(min_length=1, max_length=1000)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "unstopify"}


@app.get("/api/integrations/gmail/status")
def gmail_status() -> dict[str, object]:
    return {
        "connected": bool(connected_gmail),
        "configured": bool(os.getenv("GOOGLE_CLIENT_ID") and os.getenv("GOOGLE_CLIENT_SECRET")),
        "account_email": next(iter(connected_gmail.values()), {}).get("email"),
    }


@app.get("/api/deadlines")
def list_deadlines() -> list[dict[str, object]]:
    return deadlines


@app.post("/api/integrations/gmail/sync")
async def gmail_sync() -> dict[str, object]:
    integration = connected_gmail.get("default")
    if not integration:
        raise HTTPException(400, "Connect Gmail first.")
    async with httpx.AsyncClient(timeout=15) as client:
        profile, messages = await _gmail_requests(client, integration["access_token"])
        if profile.status_code == 401 or messages.status_code == 401:
            refresh_token = integration.get("refresh_token")
            if not refresh_token:
                raise HTTPException(401, "Gmail access expired. Reconnect Gmail.")
            token_response = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "client_id": os.environ["GOOGLE_CLIENT_ID"],
                    "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
                    "refresh_token": refresh_token,
                    "grant_type": "refresh_token",
                },
            )
            if token_response.is_error:
                raise HTTPException(401, "Gmail authorization expired. Reconnect Gmail.")
            new_token = token_response.json().get("access_token")
            if not new_token:
                raise HTTPException(502, "Google returned no access token while refreshing Gmail.")
            integration["access_token"] = new_token
            profile, messages = await _gmail_requests(client, new_token)
    if profile.is_error:
        raise HTTPException(
            502,
            f"Gmail profile request failed ({profile.status_code}). {profile.json().get('error', {}).get('message', 'Check the Gmail scope and account permissions.')}",
        )
    if messages.is_error:
        raise HTTPException(
            502,
            f"Gmail message search failed ({messages.status_code}). {messages.json().get('error', {}).get('message', 'Check the Gmail API and OAuth permissions.')}",
        )
    data = messages.json()
    message_items = data.get("messages", [])[:25]
    parsed_deadlines: list[dict[str, object]] = []
    headers = {"Authorization": f"Bearer {integration['access_token']}"}
    async with httpx.AsyncClient(timeout=15) as client:
        for item in message_items:
            detail = await client.get(
                f"https://gmail.googleapis.com/gmail/v1/users/me/messages/{item['id']}",
                headers=headers,
                params={"format": "metadata", "metadataHeaders": ["Subject", "Date"]},
            )
            if detail.is_error:
                continue
            message = detail.json()
            header_map = {
                header["name"].lower(): header["value"]
                for header in message.get("payload", {}).get("headers", [])
            }
            subject = header_map.get("subject", "Unstop deadline")
            received_at = header_map.get("date", "")
            parsed_deadlines.append(_deadline_from_email(item["id"], subject, message.get("snippet", ""), received_at))
    deadlines[:] = _merge_deadlines(parsed_deadlines)
    connected_gmail["default"]["email"] = profile.json().get("emailAddress", "")
    return {
        "account_email": profile.json().get("emailAddress"),
        "message_count": len(parsed_deadlines),
        "message_ids": [item["id"] for item in data.get("messages", [])],
        "deadlines": parsed_deadlines,
        "query": "from:(unstop.com) newer_than:90d",
    }


def _deadline_from_email(message_id: str, subject: str, snippet: str, received_at: str) -> dict[str, object]:
    text = f"{subject} {snippet}"
    kind = "Quiz" if re.search(r"\bquiz\b", text, re.IGNORECASE) else "PPT submission" if re.search(r"\bppt|presentation|deck|submission\b", text, re.IGNORECASE) else "Registration" if re.search(r"\bregister|registration\b", text, re.IGNORECASE) else "Deadline"
    date_match = re.search(
        r"\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+(\d{4}))?",
        text,
        re.IGNORECASE,
    )
    due = "Needs confirmation"
    countdown = "Review date"
    due_at: str | None = None
    if date_match:
        year = int(date_match.group(3) or datetime.now().year)
        try:
            due_date = datetime.strptime(f"{date_match.group(1)} {date_match.group(2)[:3]} {year}", "%d %b %Y")
            due = due_date.strftime("%d %b %Y") + " · 11:59 PM"
            due_at = due_date.replace(hour=23, minute=59).isoformat()
            countdown = _countdown(due_date.replace(hour=23, minute=59))
        except ValueError:
            pass
    elif received_at:
        try:
            due = "Email received " + parsedate_to_datetime(received_at).strftime("%d %b")
        except (TypeError, ValueError, IndexError):
            pass
    return {
        "id": message_id,
        "title": subject.replace("Unstop", "").strip(" :-") or "Unstop deadline",
        "type": kind,
        "due": due,
        "countdown": countdown,
        "due_at": due_at,
        "source": "Gmail",
        "state": "Needs review",
        "color": "coral" if kind == "Quiz" else "violet" if kind == "PPT submission" else "blue",
        "origin_ref": message_id,
    }


def _countdown(due_at: datetime) -> str:
    remaining = due_at - datetime.now()
    if remaining.total_seconds() <= 0:
        return "Past due"
    days, remainder = divmod(int(remaining.total_seconds()), 86400)
    hours, minutes = divmod(remainder, 3600)
    if days:
        return f"{days}d {hours}h"
    return f"{hours}h {minutes}m"


def _merge_deadlines(items: list[dict[str, object]]) -> list[dict[str, object]]:
    existing_states = {str(item.get("origin_ref")): item.get("state", "Needs review") for item in deadlines}
    for item in items:
        item["state"] = existing_states.get(str(item["origin_ref"]), item["state"])
    return items


async def _gmail_requests(client: httpx.AsyncClient, access_token: str) -> tuple[httpx.Response, httpx.Response]:
    headers = {"Authorization": f"Bearer {access_token}"}
    profile = await client.get("https://gmail.googleapis.com/gmail/v1/users/me/profile", headers=headers)
    messages = await client.get(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages",
        headers=headers,
        params={"q": "from:(unstop.com) newer_than:90d", "maxResults": 25},
    )
    return profile, messages


@app.get("/api/integrations/gmail/start")
def gmail_start() -> dict[str, str]:
    client_id = os.getenv("GOOGLE_CLIENT_ID")
    client_secret = os.getenv("GOOGLE_CLIENT_SECRET")
    redirect_uri = os.getenv("GOOGLE_REDIRECT_URI", "http://localhost:8000/api/integrations/gmail/callback")
    if not client_id or not client_secret:
        raise HTTPException(503, "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first.")
    state = secrets.token_urlsafe(24)
    oauth_states.add(state)
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "access_type": "offline",
        "prompt": "consent",
        "scope": "https://www.googleapis.com/auth/gmail.readonly",
        "state": state,
    }
    return {"url": "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params)}


@app.get("/api/integrations/gmail/callback", response_class=HTMLResponse)
async def gmail_callback(code: str = Query(...), state: str = Query(...)) -> str:
    if state not in oauth_states:
        raise HTTPException(400, "Invalid or expired OAuth state.")
    oauth_states.remove(state)
    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": os.environ["GOOGLE_CLIENT_ID"],
                "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
                "redirect_uri": os.getenv("GOOGLE_REDIRECT_URI", "http://localhost:8000/api/integrations/gmail/callback"),
                "grant_type": "authorization_code",
            },
        )
    if response.is_error:
        raise HTTPException(502, "Google could not exchange the authorization code.")
    token = response.json()
    connected_gmail["default"] = {"access_token": token["access_token"], "refresh_token": token.get("refresh_token", "")}
    return "<script>window.opener?.postMessage('gmail-connected','*');window.close()</script><p>Gmail connected. You can close this window.</p>"


@app.get("/api/channels")
def list_channels() -> list[dict[str, str]]:
    return channels


@app.post("/api/channels")
def register_channel(request: ChannelRequest) -> dict[str, str]:
    if request.kind == "whatsapp" and not request.address.startswith("+"):
        raise HTTPException(400, "WhatsApp numbers must use E.164 format, for example +919876543210.")
    item = {"kind": request.kind, "address": request.address, "status": "registered"}
    channels[:] = [channel for channel in channels if not (channel["kind"] == request.kind and channel["address"] == request.address)]
    channels.append(item)
    return item


@app.post("/api/channels/test")
async def send_test_message(request: TestMessageRequest) -> dict[str, object]:
    if request.kind == "telegram":
        token = os.getenv("TELEGRAM_BOT_TOKEN")
        if not token:
            raise HTTPException(503, "Set TELEGRAM_BOT_TOKEN first.")
        url = f"https://api.telegram.org/bot{token}/sendMessage"
        payload = {"chat_id": request.address, "text": request.message}
    else:
        token = os.getenv("WHATSAPP_TOKEN")
        phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID")
        if not token or not phone_number_id:
            raise HTTPException(503, "Set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID first.")
        url = f"https://graph.facebook.com/v21.0/{phone_number_id}/messages"
        payload = {
            "messaging_product": "whatsapp",
            "to": request.address,
            "type": "template",
            "template": {"name": os.getenv("WHATSAPP_TEMPLATE_NAME", "hello_world"), "language": {"code": "en_US"}},
        }
    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.post(url, json=payload, headers={"Authorization": f"Bearer {token}"} if request.kind == "whatsapp" else {})
    if response.is_error:
        raise HTTPException(response.status_code, f"Provider rejected the message: {response.text[:240]}")
    return {"ok": True, "provider_response": response.json()}
