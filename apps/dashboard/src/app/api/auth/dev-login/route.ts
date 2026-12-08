import { NextRequest, NextResponse } from "next/server";
import { dashEnv } from "@/lib/env";
import { encodeSession, sessionCookieOptions } from "@/lib/session";

/** Stub/dev login when GitHub OAuth secrets are missing. */
export async function POST(req: NextRequest) {
  if (!dashEnv.authStubMode && dashEnv.githubOauthLive) {
    return NextResponse.json(
      { error: "stub_disabled", message: "Live OAuth is configured" },
      { status: 403 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as { login?: string };
  const login = body.login?.trim() || "ops";
  const token = await encodeSession({
    login,
    name: `Naldify ${login}`,
    mode: "stub",
  });

  const res = NextResponse.json({
    ok: true,
    stub: true,
    user: { login, mode: "stub" },
  });
  res.cookies.set(dashEnv.cookieName, token, sessionCookieOptions());
  return res;
}

export async function GET(req: NextRequest) {
  if (!dashEnv.authStubMode && dashEnv.githubOauthLive) {
    return NextResponse.redirect(new URL("/login?error=stub_disabled", req.url));
  }
  const token = await encodeSession({
    login: "ops",
    name: "Naldify Ops",
    mode: "stub",
  });
  const next = req.nextUrl.searchParams.get("next") || "/sites";
  const res = NextResponse.redirect(new URL(next, req.url));
  res.cookies.set(dashEnv.cookieName, token, sessionCookieOptions());
  return res;
}
