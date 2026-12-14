import asyncio
from dataclasses import dataclass

from fastapi import HTTPException, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

from app.core.config import settings

GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


@dataclass(frozen=True)
class VerifiedGoogleUser:
    sub: str
    email: str
    first_name: str | None
    last_name: str | None


def _verify_token_sync(credential: str, client_id: str) -> dict:
    return id_token.verify_oauth2_token(
        credential,
        google_requests.Request(),
        client_id,
    )


async def verify_google_id_token(credential: str) -> VerifiedGoogleUser:
    """Валідує Google ID Token і повертає підтверджені дані користувача."""
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google-авторизацію не налаштовано на сервері",
        )

    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Невалідний або прострочений Google-токен",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        idinfo = await asyncio.to_thread(
            _verify_token_sync, credential, settings.GOOGLE_CLIENT_ID
        )
    except ValueError as exc:
        raise unauthorized from exc

    if idinfo.get("iss") not in GOOGLE_ISSUERS:
        raise unauthorized
    if idinfo.get("email_verified") is not True:
        raise unauthorized

    sub = idinfo.get("sub")
    email = idinfo.get("email")
    if not isinstance(sub, str) or not sub.strip() or not isinstance(email, str) or not email.strip():
        raise unauthorized

    return VerifiedGoogleUser(
        sub=sub.strip(),
        email=email.lower().strip(),
        first_name=idinfo.get("given_name"),
        last_name=idinfo.get("family_name"),
    )