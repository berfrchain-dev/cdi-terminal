# Architecture

Gi Terminal is two services: a Next.js web app that renders the screens and a FastAPI service
that owns the data, the cache and authentication. The browser only ever talks to the web app.

## Request flow

```
browser
  │  pages, /login, /api/ai                     /api/painel, /api/brasil, /api/market-data,
  ▼                                             /api/history, /api/news, /api/auth/*
Next.js ──── middleware: session check ─────►  rewrites (beforeFiles) to API_URL
  │                                                │
  │  /api/ai (route handler, streams)              ▼
  ▼                                             FastAPI
OpenAI-compatible API (optional)                 ├─ auth router      SQLite (users, sessions,
                                                 ├─ data routes      login attempts, audit log)
                                                 └─ in-process cache ─► upstream sources
```

- **Pages** and the AI route are protected by `middleware.ts`, which asks the API to confirm the
  session cookie. It fails closed: any error or a 5-second timeout denies access.
- **Data and auth routes** are rewritten to the API by `next.config.mjs`. The API checks the
  session itself on every data route, so the rewrite never widens access.
- Because every call is same-origin, the session cookie is first-party and can use the `__Host-`
  prefix and `SameSite=Strict`.

## Repository layout

| Path | Contents |
| --- | --- |
| `app/` | Next.js App Router: the terminal page, the login page and the AI route handler |
| `components/terminal/` | Terminal UI: layout, views (one per screen), hooks, API clients, atoms |
| `components/auth/` | Login form |
| `components/ui/` | Generated UI primitives (Radix UI and Tailwind) |
| `lib/brasil/`, `lib/painel/` | TypeScript types that mirror the API response models |
| `styles/` | Design tokens (`tokens.css`) and global styles |
| `middleware.ts` | Session gate for pages and the AI route |
| `backend/app/` | FastAPI service (see below) |
| `backend/tests/` | API test suite |
| `scripts/dev-api.mjs` | Starts the API from its virtual environment during `npm run dev` |

## API modules

| Module | Responsibility |
| --- | --- |
| `main.py` | App setup, middleware (CORS, GZip, security headers), routes, background warmers |
| `config.py` | Settings from the environment (Pydantic Settings) |
| `auth.py` | Users, sessions, lockout, CSRF checks, audit log, auth routes |
| `auth_cli.py` | Operator CLI for account administration |
| `security.py` | Client IP resolution and the shared rate limiter |
| `core.py` | Dates in the Sao Paulo time zone, the upstream HTTP client and the cache |
| `sources.py` | One function per upstream source; each returns plain data or raises `UpstreamError` |
| `brasil.py` | Rates and capital-flight snapshot, with the signal thresholds |
| `painel.py` | Overview snapshot and the rule-based summary |
| `markets.py` | Global index and FX quotes in the shape the market table reads |
| `schemas.py` | Response models; they mirror `lib/brasil/types.ts` and must change together |

## API endpoints

| Method and path | Session | Purpose | Browser cache |
| --- | --- | --- | --- |
| `GET /health` | No | Liveness, version, cache and warm-up status | none |
| `POST /api/auth/login` | No | Sign in; rate limited and CSRF checked | none |
| `GET /api/auth/session` | Yes | Confirm the current session | none |
| `POST /api/auth/logout` | No | End the current session, if any; CSRF checked | none |
| `GET /api/painel` | Yes | Overview snapshot | 30 s, then 120 s stale |
| `GET /api/brasil` | Yes | Rates and capital-flight snapshot | 300 s, then 3600 s stale |
| `GET /api/market-data` | Yes | Global indices and FX | 60 s, then 300 s stale |
| `GET /api/history?id=&range=` | Yes | Daily closes for one index (`1D` to `1Y`, `YTD`) | 60 s, then 300 s stale |
| `GET /api/news?q=` | Yes | News from the last 7 days | 600 s, then 3600 s stale |

The interactive OpenAPI documentation is served at `/docs` when `DOCS_ENABLED` is on.

Route paths, JSON field names and status values (for example `juros`, `sem-token`, `alerta`) are
in Portuguese because they form the contract with the Portuguese-language interface. They are
part of the public API shape and are kept stable.

## Caching

The cache in `core.py` lives in the API process and has three behaviours:

- **Fresh.** A value is served while younger than its time to live.
- **Stale while revalidating.** Past its TTL, a value still inside its staleness window is served
  at once while a single background task rebuilds it.
- **Last good.** When an upstream fails, the last good value is kept for 30 days and served with a
  `stale` flag, so a source outage degrades one figure instead of a whole screen.

Concurrent requests for the same key share one upstream call (single flight), so a burst of users
never becomes a burst on a public API.

Two background tasks keep the first screens ready: the overview is rebuilt every 60 seconds and
the Brazil snapshot every 10 minutes. Each run only refetches what has expired.

## Data sources

| Source | Data |
| --- | --- |
| Banco Central do Brasil, SGS | Selic target (432) and monthly (4189), CDI (4389), IPCA 12 months (13522), PTAX (1), reserves (13621), portfolio flows (22924, 22927, 22939), direct investment (22885), profit remittances (22814), contracted FX flow (13961, 13967, 13970) |
| Banco Central do Brasil, Olinda | Focus survey expectations for Selic, IPCA and FX |
| FRED | Fed Funds (DFF), 2-year and 10-year Treasury yields (DGS2, DGS10) |
| B3 public files | DI1 futures settlement prices for the fixed-rate curve |
| IBGE and a public macro calendar feed | Brazilian releases and high-impact US events |
| Yahoo Finance chart API | Indices, FX, DXY and ETFs; unofficial, about 15 minutes delayed |
| Google News RSS | Headlines for the news screen |
| Dados de Mercado (optional, paid) | B3 foreign-investor flow; enabled by a token |

Balance-of-payments series are monthly and published about four weeks after the month closes.
The capital-flight thresholds in `brasil.py` are heuristics to flag stress, not an official model,
and the interface shows each rule next to its signal.

## Design tokens

Colours and type come only from `styles/tokens.css`. The brand colour is reserved for brand
marks and never encodes data, because on a market screen a red-family colour reads as a fall.
Data series use a petrol blue; green and red mean up and down only. Every text pair meets WCAG AA
contrast in the light and dark themes.
