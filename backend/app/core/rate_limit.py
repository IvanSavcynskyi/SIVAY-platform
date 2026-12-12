import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

from app.core.config import settings

_REQUEST_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _get_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def rate_limit_auth(request: Request) -> None:
    """Обмежує кількість запитів до auth-ендпоінтів із однієї IP-адреси."""
    max_requests = settings.AUTH_RATE_LIMIT_MAX_REQUESTS
    window_seconds = settings.AUTH_RATE_LIMIT_WINDOW_SECONDS
    if max_requests <= 0 or window_seconds <= 0:
        return

    now = time.monotonic()
    key = f"{request.url.path}:{_get_client_ip(request)}"
    bucket = _REQUEST_BUCKETS[key]

    while bucket and now - bucket[0] >= window_seconds:
        bucket.popleft()

    if len(bucket) >= max_requests:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Забагато спроб авторизації. Спробуйте пізніше.",
            headers={"Retry-After": str(window_seconds)},
        )

    bucket.append(now)