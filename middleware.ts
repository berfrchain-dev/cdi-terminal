import { type NextRequest, NextResponse } from "next/server";

// Every page (and the AI route) needs a valid session. Data routes are proxied to FastAPI,
// which checks the session itself. This check fails closed: if the API cannot confirm the
// session (down, timeout), access is denied rather than granted.
const API_URL = process.env.API_URL || "http://127.0.0.1:8000";
const SESSION_COOKIES = ["__Host-gi_session", "gi_session"];

function deny(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const login = new URL("/login", req.url);
  const next = req.nextUrl.pathname + req.nextUrl.search;
  if (next !== "/") login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export async function middleware(req: NextRequest) {
  if (!SESSION_COOKIES.some((name) => req.cookies.has(name))) return deny(req);

  try {
    const res = await fetch(`${API_URL}/api/auth/session`, {
      headers: {
        cookie: req.headers.get("cookie") ?? "",
        "x-forwarded-for": req.headers.get("x-forwarded-for") ?? "",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return NextResponse.next();
  } catch {
    // fall through: unreachable API means no access
  }
  return deny(req);
}

export const config = {
  // Everything except the login page, the auth API (proxied), the data APIs (checked by
  // FastAPI), Next internals and public brand files.
  matcher: ["/((?!login|api/|_next/|icon\\.svg|favicon\\.ico).*)", "/api/ai"],
};
