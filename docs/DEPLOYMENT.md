# Deployment

The two services deploy separately: the web app to any Next.js host, the API as a container with
a persistent volume. The reference setup is Vercel for the web app and Fly.io for the API, but
nothing in the code depends on either.

## API

The API ships as the container in `backend/Dockerfile`: Python 3.13, Uvicorn on port 8080, one
worker, running as an unprivileged user. `backend/fly.toml` holds the Fly.io settings.

**Run exactly one process on one machine.** The data cache, the login rate limits and the SQLite
database live in that process. A second worker or machine would split the cache and let login
limits be bypassed.

Requirements for any host:

- A persistent volume mounted at `/data`, with `AUTH_DB_PATH=/data/gi.db`.
- HTTPS termination by a proxy that overwrites `X-Forwarded-For`, with `TRUST_PROXY=true`.
- `DOCS_ENABLED=false`.
- `ALLOWED_ORIGINS` set to the web app's exact origin.
- A health check on `GET /health`.
- No scale-to-zero: the background refresh keeps the first screens warm, and a cold start takes
  about a minute to fill the cache.

On Fly.io the app name is not committed. Deploy from `backend/` and pass it explicitly:

```bash
fly deploy --app <api-app> --ha=false
fly secrets set --app <api-app> ALLOWED_ORIGINS=https://<site-origin>
```

## Web app

Set `API_URL` to the API's public origin **before the build**: the rewrites are resolved at build
time. Set `ALLOWED_ORIGINS` to the site origin, and the AI variables if the commentary is wanted
(see [CONFIGURATION.md](CONFIGURATION.md)).

`.vercelignore` keeps the API, the docs and every local environment file out of the web upload.

## Accounts in production

The operator CLI runs inside the API container, as the application user, against the database on
the volume. On Fly.io:

```bash
fly ssh console --app <api-app>
cd /srv && setpriv --reuid=gi --regid=gi --init-groups \
  env AUTH_DB_PATH=/data/gi.db python -m app.auth_cli create-user <email>
```

Other commands: `set-password`, `disable`, `enable`, `unlock` (each takes an email) and `list`.
Disabling a user or changing a password ends that user's open sessions immediately.

## Backups

The volume holds the only stateful data: users, sessions and the audit log. Snapshot it on the
host's schedule; market data is rebuilt from the sources on start.

## Release checklist

1. `npm run typecheck`, `npm run lint`, `npm run test:api` and `npm run build` pass.
2. Deploy the API first when a change touches both sides, so the web app never calls a route that
   does not exist yet.
3. Check `GET /health` on the API and sign in once on the site.
