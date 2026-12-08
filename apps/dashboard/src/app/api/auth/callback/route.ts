import { NextRequest, NextResponse } from "next/server";
import { dashEnv } from "@/lib/env";
import { encodeSession, sessionCookieOptions } from "@/lib/session";

export async function GET(req: NextRequest) {
  if (!dashEnv.githubOauthLive) {
    return NextResponse.redirect(new URL("/login?error=oauth_not_configured", req.url));
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const expected = req.cookies.get("oauth_state")?.value;
  if (!code || !state || !expected || state !== expected) {
    return NextResponse.redirect(new URL("/login?error=invalid_state", req.url));
  }

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: dashEnv.githubClientId,
      client_secret: dashEnv.githubClientSecret,
      code,
      redirect_uri: `${dashEnv.appUrl}/api/auth/callback`,
    }),
  });
  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    error?: string;
  };
  if (!tokenJson.access_token) {
    return NextResponse.redirect(
      new URL(`/login?error=${tokenJson.error ?? "token_failed"}`, req.url),
    );
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "naldify-dashboard",
    },
  });
  if (!userRes.ok) {
    return NextResponse.redirect(new URL("/login?error=user_failed", req.url));
  }
  const user = (await userRes.json()) as {
    login: string;
    name?: string;
    avatar_url?: string;
  };

  const token = await encodeSession({
    login: user.login,
    name: user.name || user.login,
    avatarUrl: user.avatar_url,
    mode: "oauth",
  });

  const res = NextResponse.redirect(new URL("/sites", req.url));
  res.cookies.set(dashEnv.cookieName, token, sessionCookieOptions());
  res.cookies.delete("oauth_state");
  return res;
}
