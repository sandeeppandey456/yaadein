"""WhatsApp outbound + media adapters.

Providers (WHATSAPP_PROVIDER):
- mock (default): log the message and return a wa.me deep link; no real send,
  so the whole Q&A flow is testable with zero keys.
- meta: WhatsApp Business Platform / Meta Cloud API
  (META_WHATSAPP_TOKEN + META_WHATSAPP_PHONE_NUMBER_ID).
- twilio: Twilio WhatsApp API (TWILIO_ACCOUNT_SID/AUTH_TOKEN/WHATSAPP_FROM).

24-hour window caveat (Meta & Twilio): free-form text can only be sent within
24h of the user's last message. Outside that window Meta requires an approved
message template — set META_WHATSAPP_TEMPLATE to a template name whose single
body parameter is the question text, and send_question will use it.
"""
import logging
import urllib.parse

import httpx

from .config import settings

log = logging.getLogger("yaadein.whatsapp")


def normalize_phone(phone: str) -> str:
    """Digits with country code, e.g. '+91 98765 43210' -> '919876543210'."""
    return "".join(ch for ch in (phone or "") if ch.isdigit())


def wa_me_url(phone: str, text: str) -> str:
    digits = normalize_phone(phone)
    base = f"https://wa.me/{digits}" if digits else "https://wa.me/"
    return f"{base}?text={urllib.parse.quote(text)}"


def provider() -> str:
    p = (settings.whatsapp_provider or "mock").lower()
    if p == "meta" and not (settings.meta_whatsapp_token and settings.meta_whatsapp_phone_number_id):
        return "mock"
    if p == "twilio" and not (settings.twilio_account_sid and settings.twilio_auth_token
                              and settings.twilio_whatsapp_from):
        return "mock"
    return p if p in ("meta", "twilio") else "mock"


def send_text(phone: str, text: str, template_param: str | None = None) -> dict:
    """Send a WhatsApp text. Returns {provider, status, detail, whatsapp_url}.
    Never raises: failures come back as status='failed'."""
    digits = normalize_phone(phone)
    url = wa_me_url(digits, text)
    p = provider()
    try:
        if p == "meta":
            return _send_meta(digits, text, template_param, url)
        if p == "twilio":
            return _send_twilio(digits, text, url)
    except Exception as e:  # keep webhook/question flows alive
        log.exception("WhatsApp send failed")
        return {"provider": p, "status": "failed", "detail": str(e)[:500], "whatsapp_url": url}
    log.info("WHATSAPP (mock, no provider keys) to=%s\n%s", digits, text)
    return {"provider": "mock", "status": "mock_logged",
            "detail": "No WhatsApp provider configured; message logged, use the wa.me link to send manually",
            "whatsapp_url": url}


def _send_meta(digits: str, text: str, template_param: str | None, url: str) -> dict:
    base = f"https://graph.facebook.com/{settings.meta_graph_version}/{settings.meta_whatsapp_phone_number_id}/messages"
    headers = {"Authorization": f"Bearer {settings.meta_whatsapp_token}"}
    if settings.meta_whatsapp_template and template_param is not None:
        # Outside the 24h window: approved template, {{1}} = the question.
        payload = {"messaging_product": "whatsapp", "to": digits, "type": "template",
                   "template": {"name": settings.meta_whatsapp_template,
                                "language": {"code": "en"},
                                "components": [{"type": "body", "parameters": [
                                    {"type": "text", "text": template_param}]}]}}
    else:
        payload = {"messaging_product": "whatsapp", "to": digits, "type": "text",
                   "text": {"body": text}}
    with httpx.Client(timeout=30) as c:
        r = c.post(base, headers=headers, json=payload)
        r.raise_for_status()
        mid = (r.json().get("messages") or [{}])[0].get("id", "")
    return {"provider": "meta", "status": "sent", "detail": f"message_id={mid}", "whatsapp_url": url}


def _send_twilio(digits: str, text: str, url: str) -> dict:
    endpoint = (f"https://api.twilio.com/2010-04-01/Accounts/"
                f"{settings.twilio_account_sid}/Messages.json")
    with httpx.Client(timeout=30) as c:
        r = c.post(endpoint,
                   auth=(settings.twilio_account_sid, settings.twilio_auth_token),
                   data={"From": settings.twilio_whatsapp_from,
                         "To": f"whatsapp:+{digits}", "Body": text})
        r.raise_for_status()
        sid = r.json().get("sid", "")
    return {"provider": "twilio", "status": "sent", "detail": f"sid={sid}", "whatsapp_url": url}


def download_meta_media(media_id: str) -> tuple[bytes, str]:
    """Meta Cloud API: resolve media id -> temporary URL -> download bytes.
    Returns (data, mime_type). Mockable in tests."""
    headers = {"Authorization": f"Bearer {settings.meta_whatsapp_token}"}
    with httpx.Client(timeout=60, follow_redirects=True) as c:
        meta = c.get(f"https://graph.facebook.com/{settings.meta_graph_version}/{media_id}",
                     headers=headers)
        meta.raise_for_status()
        info = meta.json()
        data = c.get(info["url"], headers=headers)
        data.raise_for_status()
        return data.content, info.get("mime_type", "audio/ogg")


def download_twilio_media(media_url: str) -> tuple[bytes, str]:
    """Twilio media URLs need basic auth with the account credentials."""
    with httpx.Client(timeout=60, follow_redirects=True) as c:
        r = c.get(media_url, auth=(settings.twilio_account_sid, settings.twilio_auth_token))
        r.raise_for_status()
        return r.content, r.headers.get("content-type", "audio/ogg")
