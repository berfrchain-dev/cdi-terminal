# Configuration

Every variable is optional for local development. With none set, the terminal runs in full on free
public data; only the AI commentary and the paid foreign-flow panel stay off.

Locally, both services read `.env.local` at the repository root (the API also reads
`backend/.env`). Start from [`.env.local.example`](../.env.local.example). In production, set
variables in each host's environment or secret store, never in a committed file.

## Web app (Next.js)

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_URL` | `http://127.0.0.1:8000` | Origin of the API. Read at build time by the rewrites, so it must be set before `next build`. |
| `ALLOWED_ORIGINS` | empty | Comma-separated origins accepted by the AI route. The deployment's own URL is added automatically on Vercel. |
| `AI_API_KEY` | empty | Key for the OpenAI-compatible provider. The AI route returns 503 without it. `OPENAI_API_KEY` is read as a fallback. |
| `AI_BASE_URL` | provider default | Base URL of any OpenAI-compatible API. Empty uses the OpenAI endpoint. |
| `AI_MODEL` | `gpt-4o-mini` | Model name sent to the provider. |
| `UPSTASH_REDIS_REST_URL` | empty | Shared store for the AI rate limit (20 requests per minute per IP). Without it each instance counts in memory. `KV_REST_API_URL` is read as a fallback. |
| `UPSTASH_REDIS_REST_TOKEN` | empty | Token for the store above. `KV_REST_API_TOKEN` is read as a fallback. |

## API (FastAPI)

Names are case-insensitive. Rate limits use the `count/period` syntax, for example `10/minute`.

### Network and data

| Variable | Default | Purpose |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:3100` | Origins allowed by CORS and by the login CSRF check. Set it to the exact site origin in production. |
| `TRUST_PROXY` | `true` | Read the client IP from `X-Forwarded-For`. Turn off if the API is reachable without a proxy that overwrites that header. |
| `RATE_LIMIT` | `120/minute` | Default per-IP limit on every route. |
| `COPOM_DATES` | empty | Copom meeting dates, `YYYY-MM-DD` comma-separated, from the official BCB calendar. No public API publishes them. |
| `DADOS_DE_MERCADO_TOKEN` | empty | Enables the B3 foreign-investor flow panel (paid). Without it the panel explains how to enable it. |
| `SNAPSHOT_DEADLINE_SECONDS` | `40` | Time budget for building the Brazil snapshot; slow sources fall back to the cache. |
| `UPSTREAM_CONCURRENCY` | `5` | Maximum concurrent upstream calls per snapshot. |
| `WARM_INTERVAL_SECONDS` | `600` | Background rebuild interval of the Brazil snapshot. `0` disables it. |
| `PAINEL_WARM_SECONDS` | `60` | Background rebuild interval of the overview. `0` disables it. |
| `DOCS_ENABLED` | `true` | Serve the OpenAPI documentation at `/docs`. Turn off in production. |

### Authentication

| Variable | Default | Purpose |
| --- | --- | --- |
| `AUTH_DB_PATH` | `data/gi.db` | SQLite file for users, sessions, login attempts and the audit log. Keep it on persistent storage and out of git. |
| `COOKIE_SECURE` | `true` | Secure, `__Host-` prefixed session cookie. Browsers accept it on `http://localhost`; turn off only for plain HTTP on another host. |
| `LOGIN_RATE_LIMIT` | `10/minute` | Login attempts per IP. |
| `LOGIN_GLOBAL_RATE_LIMIT` | `120/minute` | Login attempts across all clients. |
| `LOGIN_MAX_FAILURES` | `5` | Failures that trigger an account lockout. |
| `LOGIN_LOCKOUT_MINUTES` | `15` | Failure window and first lockout duration; repeats double it, up to 24 hours. |
| `SESSION_IDLE_MINUTES` | `120` | Idle timeout. |
| `SESSION_ABSOLUTE_HOURS` | `12` | Absolute session lifetime. |
| `SESSION_REMEMBER_DAYS` | `7` | Idle and absolute lifetime when "keep me signed in" is chosen. |

## Secrets

`AI_API_KEY`, `DADOS_DE_MERCADO_TOKEN` and `UPSTASH_REDIS_REST_TOKEN` are secrets. Keep them in the
host's secret store. All `.env*` files except the example are ignored by git and excluded from the
web deployment.
