# Security

Gi Terminal is a view-only application: it holds no orders, balances or customer data. The assets
worth protecting are the user accounts, the session tokens, the audit trail and the availability
of the API. This document describes the controls in place and their known limits.

## Reporting a vulnerability

Report suspected vulnerabilities privately to the repository maintainers, not in a public issue.
Include the affected component, the steps to reproduce and the impact you observed.

## Authentication

- **No public sign-up.** Accounts are created, disabled, re-enabled and unlocked by an operator
  through `python -m app.auth_cli`. Passwords are typed at a hidden prompt and never appear in
  arguments, shell history or process lists.
- **Password storage.** Argon2id with the argon2-cffi defaults (RFC 9106), rehashed on login when
  the parameters change. Passwords must be 12 to 256 characters, without leading or trailing
  spaces and with at least 6 distinct characters. The upper bound caps the hashing cost of a
  single request.
- **No account enumeration.** A login for an unknown email still performs one Argon2
  verification against a dummy hash and returns the same status and body as a wrong password.

## Brute-force protection

| Control | Limit |
| --- | --- |
| Per-IP login rate | 10 per minute |
| Global login rate | 120 per minute, across all clients |
| Per-account lockout | 5 failures within 15 minutes |
| Lockout duration | 15 minutes, doubling on each repeat, capped at 24 hours |

Lockout applies to any submitted email, existing or not, so it cannot be used to discover which
accounts exist. The per-IP limit reads the first `X-Forwarded-For` entry when `TRUST_PROXY` is on,
which is only as reliable as the proxy in front of the API. The global limit does not depend on
client identity and holds even when that header is forged; the test suite covers this case.

## Sessions

- Tokens are 256 bits from `secrets`, sent in a `__Host-` prefixed cookie that is `HttpOnly`,
  `Secure` and `SameSite=Strict`. A `gi_session` fallback name is used only when `COOKIE_SECURE`
  is off for local HTTP development.
- The database stores only the SHA-256 of each token, so a copy of the database cannot be replayed
  as cookies.
- Sessions expire after 2 hours idle or 12 hours absolute, and the cookie ends with the browser
  session. "Keep me signed in" sets both limits to 7 days and keeps the cookie across restarts.
- Changing a password or disabling a user deletes every open session of that user.
- The Next.js middleware fails closed: if the API cannot confirm a session within 5 seconds, the
  request is denied, not allowed.

## Cross-site protections

- **CSRF.** State-changing routes require a custom request header, which a cross-site form cannot
  send, and an allowed `Origin` whenever the browser sends one.
- **CORS.** The API allows `GET` only, and only from the origins listed in `ALLOWED_ORIGINS`.
- **Headers on the web app.** A Content Security Policy (`default-src 'self'`, no framing, no
  plugins, no third-party connections), HSTS in production, `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, a strict referrer policy and a Permissions-Policy that turns
  off camera, microphone and geolocation.
- **Headers on the API.** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and
  the same Permissions-Policy. Data responses are marked `private` so shared caches never store
  them.

## Input handling

- Request bodies are validated by Pydantic models that reject unknown fields.
- The news search term is limited to 2 to 120 characters from a restricted character set.
- The history endpoint accepts only known index identifiers and a fixed set of ranges.
- Links taken from upstream RSS feeds are kept only when they use `http` or `https`.

## Data handling

- The `audit_log` table records sign-in success, failure, lockout and sign-out with time, email
  and IP. The `sessions` table keeps the IP and user agent of each active session.
- Expired sessions are purged. Audit entries have no automatic retention limit: operators should
  define one that matches their privacy obligations.
- No market data is personal. No analytics or third-party scripts are loaded by the web app.

## Deployment hardening

- The API container runs as an unprivileged system user; the entrypoint only changes ownership
  of the data volume before dropping root.
- The interactive API documentation is disabled in production (`DOCS_ENABLED=false`).
- Serve both services over HTTPS only, set `ALLOWED_ORIGINS` to the exact site origin, and make
  sure the proxy in front of the API overwrites `X-Forwarded-For`.
- Secrets (`AI_API_KEY`, `DADOS_DE_MERCADO_TOKEN`, `UPSTASH_REDIS_REST_TOKEN`) are read from the
  environment only. None is committed; `.env*` files are ignored by git, except the example file.

## Known limitations

- Login rate limits and the data cache live in process memory. The API must run as a single
  process; horizontal scaling requires moving both to a shared store.
- The AI route rate limit falls back to per-instance memory when Upstash Redis is not configured.
