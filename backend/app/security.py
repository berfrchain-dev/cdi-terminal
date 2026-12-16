"""Request identity and rate limiting, shared by every router."""

from fastapi import Request
from slowapi import Limiter

from .config import get_settings

settings = get_settings()


def client_ip(request: Request) -> str:
    # Behind the Next.js proxy every request comes from the proxy; the user is in XFF.
    if settings.trust_proxy:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "anonymous"


limiter = Limiter(key_func=client_ip, default_limits=[settings.rate_limit])
