"""Google Sign-In: verify a Google ID token (from Google Identity Services
on the frontend) against Google's JWKS using the official google-auth library.

The token's audience must match GOOGLE_CLIENT_ID (the OAuth *web* client ID).
Returns the verified claims dict (sub, email, email_verified, name, picture).
Raises ValueError on any verification failure. Kept in its own module so tests
can monkeypatch `verify_google_id_token` without network access.
"""
from .config import settings


def verify_google_id_token(credential: str) -> dict:
    if not settings.google_client_id:
        raise ValueError("GOOGLE_CLIENT_ID is not configured on the server")
    if not credential:
        raise ValueError("Missing Google credential")
    # Imported lazily so the API still boots if google-auth is unavailable.
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token as google_id_token

    claims = google_id_token.verify_oauth2_token(
        credential, google_requests.Request(), settings.google_client_id)
    # verify_oauth2_token already checks signature, expiry, issuer and audience.
    if claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise ValueError("Unexpected token issuer")
    if not claims.get("sub") or not claims.get("email"):
        raise ValueError("Google token missing sub/email")
    return claims
