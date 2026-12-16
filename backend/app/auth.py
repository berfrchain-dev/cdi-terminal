"""Authentication.

- Passwords: Argon2id (argon2-cffi defaults, RFC 9106), rehashed when parameters change.
- Sessions: random 256-bit tokens in an HttpOnly, SameSite=Strict cookie; only the SHA-256 of
  the token is stored, so a leaked database cannot be replayed as cookies.
- Brute force: per-IP rate limit on the login route, plus per-account lockout that doubles on
  each repeat (15 min, 30 min, ... capped at 24 h). Lockout applies to any e-mail, existing or
  not, and failures always cost one Argon2 verification, so neither the answer nor its timing
  reveals whether an account exists.
- CSRF: state-changing routes require a custom header (cross-site forms cannot send it, and
  CORS only allows GET) and an allowed Origin when the browser sends one.
- Audit: every login success, failure, lockout and logout is recorded with time and IP.
"""

from __future__ import annotations

import asyncio
import hashlib
import secrets
import sqlite3
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from .config import get_settings
from .security import client_ip, limiter

settings = get_settings()
hasher = PasswordHasher()
# Verified against when the e-mail is unknown, so every failure costs the same time.
_DUMMY_HASH = hasher.hash(secrets.token_urlsafe(24))

MIN_PASSWORD = 12
MAX_PASSWORD = 256  # bounds the hashing cost of a single request
MAX_LOCKOUT_SECONDS = 24 * 3600
CSRF_HEADER = "x-requested-with"
CSRF_VALUE = "gi-terminal"


def cookie_name() -> str:
    # The __Host- prefix makes the browser refuse the cookie unless it is Secure, Path=/ and
    # has no Domain, which blocks cookie injection from subdomains.
    return "__Host-gi_session" if settings.cookie_secure else "gi_session"


def normalize_email(email: str) -> str:
    return email.strip().lower()


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def validate_new_password(password: str) -> None:
    if len(password) < MIN_PASSWORD:
        raise ValueError(f"Password must be at least {MIN_PASSWORD} characters.")
    if len(password) > MAX_PASSWORD:
        raise ValueError(f"Password must be at most {MAX_PASSWORD} characters.")
    if password.strip() != password or len(set(password)) < 6:
        raise ValueError("Weak password: no leading or trailing spaces, and at least 6 distinct characters.")


def validate_email(email: str) -> str:
    email = normalize_email(email)
    local, sep, domain = email.partition("@")
    if not sep or not local or "." not in domain or len(email) > 254 or " " in email:
        raise ValueError("Invalid email address.")
    return email


# ---------------------------------------------------------------- storage

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at REAL NOT NULL,
  last_login_at REAL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at REAL NOT NULL,
  last_seen_at REAL NOT NULL,
  idle_seconds INTEGER NOT NULL,
  expires_at REAL NOT NULL,
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS login_attempts (
  email TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  first_failure_at REAL,
  locked_until REAL NOT NULL DEFAULT 0,
  lockouts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at REAL NOT NULL,
  event TEXT NOT NULL,
  email TEXT,
  ip TEXT,
  detail TEXT
);
"""


class Store:
    """SQLite with WAL and one writer lock. Ample for a terminal with a handful of users."""

    def __init__(self, path: str) -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        # executescript commits on its own, so it runs outside tx().
        db = self._connect()
        try:
            db.executescript(SCHEMA)
        finally:
            db.close()

    def _connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA foreign_keys=ON")
        return db

    @contextmanager
    def tx(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            db = self._connect()
            try:
                db.execute("BEGIN IMMEDIATE")
                yield db
                db.execute("COMMIT")
            except BaseException:
                db.execute("ROLLBACK")
                raise
            finally:
                db.close()


_store: Store | None = None


def store() -> Store:
    global _store
    if _store is None:
        _store = Store(settings.auth_db_path)
    return _store


def audit(
    db: sqlite3.Connection, event: str, email: str | None, ip: str | None, detail: str = ""
) -> None:
    db.execute(
        "INSERT INTO audit_log(at, event, email, ip, detail) VALUES (?, ?, ?, ?, ?)",
        (time.time(), event, email, ip, detail[:500]),
    )


# ---------------------------------------------------------------- users (CLI and tests)


def create_user(email: str, password: str) -> None:
    email = validate_email(email)
    validate_new_password(password)
    with store().tx() as db:
        if db.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            raise ValueError("A user with this email already exists.")
        db.execute(
            "INSERT INTO users(email, password_hash, created_at) VALUES (?, ?, ?)",
            (email, hasher.hash(password), time.time()),
        )
        audit(db, "user_created", email, None)


def set_password(email: str, password: str) -> None:
    email = validate_email(email)
    validate_new_password(password)
    with store().tx() as db:
        row = db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if not row:
            raise ValueError("User not found.")
        db.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?", (hasher.hash(password), row["id"])
        )
        # A password change ends every open session of that user.
        db.execute("DELETE FROM sessions WHERE user_id = ?", (row["id"],))
        audit(db, "password_changed", email, None)


def set_disabled(email: str, disabled: bool) -> None:
    email = validate_email(email)
    with store().tx() as db:
        row = db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if not row:
            raise ValueError("User not found.")
        db.execute("UPDATE users SET disabled = ? WHERE id = ?", (int(disabled), row["id"]))
        if disabled:
            db.execute("DELETE FROM sessions WHERE user_id = ?", (row["id"],))
        audit(db, "user_disabled" if disabled else "user_enabled", email, None)


def unlock(email: str) -> None:
    with store().tx() as db:
        db.execute("DELETE FROM login_attempts WHERE email = ?", (normalize_email(email),))
        audit(db, "unlocked", normalize_email(email), None)


def list_users() -> list[dict[str, Any]]:
    with store().tx() as db:
        rows = db.execute(
            "SELECT email, disabled, created_at, last_login_at FROM users ORDER BY email"
        ).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------- login


class InvalidCredentials(Exception):
    pass


class AccountLocked(Exception):
    def __init__(self, retry_after: int) -> None:
        self.retry_after = retry_after


def authenticate(email_raw: str, password: str, ip: str) -> dict[str, Any]:
    """Blocking (Argon2 is CPU-bound): call through asyncio.to_thread."""
    email = normalize_email(email_raw)[:254]
    now = time.time()

    with store().tx() as db:
        attempt = db.execute("SELECT * FROM login_attempts WHERE email = ?", (email,)).fetchone()
        if attempt and attempt["locked_until"] > now:
            audit(db, "login_blocked", email, ip)
            raise AccountLocked(int(attempt["locked_until"] - now) + 1)
        user = db.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()

    usable = user is not None and not user["disabled"]
    try:
        hasher.verify(user["password_hash"] if usable else _DUMMY_HASH, password)
        verified = usable
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        verified = False

    with store().tx() as db:
        if not verified:
            window = settings.login_lockout_minutes * 60
            row = db.execute("SELECT * FROM login_attempts WHERE email = ?", (email,)).fetchone()
            lockouts = row["lockouts"] if row else 0
            if row is None or (row["first_failure_at"] or 0) < now - window:
                failures, first = 1, now
            else:
                failures, first = row["failures"] + 1, row["first_failure_at"]
            locked_until = 0.0
            if failures >= settings.login_max_failures:
                duration = min(window * 2**lockouts, MAX_LOCKOUT_SECONDS)
                locked_until = now + duration
                lockouts += 1
                failures = 0
                audit(db, "account_locked", email, ip, f"{int(duration)}s")
            db.execute(
                """INSERT INTO login_attempts(email, failures, first_failure_at, locked_until, lockouts)
                   VALUES (?, ?, ?, ?, ?)
                   ON CONFLICT(email) DO UPDATE SET failures=excluded.failures,
                     first_failure_at=excluded.first_failure_at,
                     locked_until=excluded.locked_until, lockouts=excluded.lockouts""",
                (email, failures, first, locked_until, lockouts),
            )
            audit(db, "login_failed", email, ip, "disabled" if user and user["disabled"] else "")
        else:
            db.execute("DELETE FROM login_attempts WHERE email = ?", (email,))
            db.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now, user["id"]))
            if hasher.check_needs_rehash(user["password_hash"]):
                db.execute(
                    "UPDATE users SET password_hash = ? WHERE id = ?",
                    (hasher.hash(password), user["id"]),
                )
            audit(db, "login_success", email, ip)

    # Raised only after the transaction commits: raising inside it would roll back the
    # failure count and the lockout would never trigger.
    if not verified:
        raise InvalidCredentials()
    return {"id": user["id"], "email": user["email"]}


# ---------------------------------------------------------------- sessions


def create_session(
    user_id: int, remember: bool, ip: str, user_agent: str, replace: str | None
) -> tuple[str, float]:
    token = secrets.token_urlsafe(32)
    now = time.time()
    if remember:
        idle = settings.session_remember_days * 86400
        expires = now + settings.session_remember_days * 86400
    else:
        idle = settings.session_idle_minutes * 60
        expires = now + settings.session_absolute_hours * 3600
    with store().tx() as db:
        # A fresh token on every login (no session fixation); drop the one it replaces.
        if replace:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(replace),))
        db.execute(
            "DELETE FROM sessions WHERE expires_at < ? OR last_seen_at + idle_seconds < ?",
            (now, now),
        )
        db.execute(
            "INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (hash_token(token), user_id, now, now, idle, expires, ip, user_agent[:300]),
        )
    return token, expires


def get_session(token: str) -> dict[str, Any] | None:
    if not token or len(token) > 100:
        return None
    now = time.time()
    with store().tx() as db:
        row = db.execute(
            """SELECT s.*, u.email, u.disabled FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.token_hash = ?""",
            (hash_token(token),),
        ).fetchone()
        if row is None:
            return None
        expired = row["expires_at"] < now or row["last_seen_at"] + row["idle_seconds"] < now
        if row["disabled"] or expired:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (row["token_hash"],))
            return None
        # Sliding idle timeout, written at most once a minute.
        if now - row["last_seen_at"] > 60:
            db.execute(
                "UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?", (now, row["token_hash"])
            )
    return {"userId": row["user_id"], "email": row["email"], "expiresAt": row["expires_at"]}


def delete_session(token: str, ip: str) -> None:
    with store().tx() as db:
        row = db.execute(
            "SELECT u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?",
            (hash_token(token),),
        ).fetchone()
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))
        if row:
            audit(db, "logout", row["email"], ip)


# ---------------------------------------------------------------- HTTP


class LoginBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=MAX_PASSWORD)
    remember: bool = False


def check_csrf(request: Request) -> None:
    if request.headers.get(CSRF_HEADER) != CSRF_VALUE:
        raise HTTPException(403, detail="Requisição recusada.")
    origin = request.headers.get("origin")
    if origin and origin not in settings.origins:
        raise HTTPException(403, detail="Origem não permitida.")


def no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


async def require_session(request: Request) -> dict[str, Any]:
    """Dependency for protected routes."""
    token = request.cookies.get(cookie_name(), "")
    session = await asyncio.to_thread(get_session, token) if token else None
    if session is None:
        raise HTTPException(401, detail="Sessão expirada. Entre novamente.")
    return session


router = APIRouter(prefix="/api/auth", tags=["auth"])


def iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, UTC).isoformat()


def _global_key(*_: Any, **__: Any) -> str:
    return "login-global"


@router.post("/login")
@limiter.limit(settings.login_rate_limit)
@limiter.limit(settings.login_global_rate_limit, key_func=_global_key)
async def login(request: Request, response: Response, body: LoginBody) -> dict[str, Any]:
    check_csrf(request)
    no_store(response)
    ip = client_ip(request)
    try:
        user = await asyncio.to_thread(authenticate, body.email, body.password, ip)
    except AccountLocked as exc:
        minutes = max(1, round(exc.retry_after / 60))
        raise HTTPException(
            429,
            detail="Acesso temporariamente bloqueado por excesso de tentativas. "
            f"Tente de novo em {minutes} min.",
            headers={"Retry-After": str(exc.retry_after), "Cache-Control": "no-store"},
        ) from None
    except InvalidCredentials:
        raise HTTPException(
            401, detail="E-mail ou senha incorretos.", headers={"Cache-Control": "no-store"}
        ) from None

    previous = request.cookies.get(cookie_name())
    token, expires = await asyncio.to_thread(
        create_session,
        user["id"],
        body.remember,
        ip,
        request.headers.get("user-agent", ""),
        previous,
    )
    response.set_cookie(
        cookie_name(),
        token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
        path="/",
        # Without "remember", a browser-session cookie; the server still enforces its limits.
        max_age=settings.session_remember_days * 86400 if body.remember else None,
    )
    return {"user": {"email": user["email"]}, "expiresAt": iso(expires)}


@router.get("/session")
async def session(
    response: Response, current: dict[str, Any] = Depends(require_session)
) -> dict[str, Any]:
    no_store(response)
    return {"user": {"email": current["email"]}, "expiresAt": iso(current["expiresAt"])}


@router.post("/logout", status_code=204)
async def logout(request: Request) -> Response:
    check_csrf(request)
    token = request.cookies.get(cookie_name())
    if token:
        await asyncio.to_thread(delete_session, token, client_ip(request))
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    response.delete_cookie(
        cookie_name(), path="/", secure=settings.cookie_secure, httponly=True, samesite="strict"
    )
    return response
