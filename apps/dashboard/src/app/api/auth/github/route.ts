import { NextResponse } from "next/server";
import { dashEnv } from "@/lib/env";

export async function GET() {
  if (!dashEnv.githubOauthLive) {
    return NextResponse.json(
      {
        error: "oauth_not_configured",
        message:
          "Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET for live OAuth, or use stub login.",
        stub: dashEnv.authStubMode,
      },
      { status: 400 },
    );
  }

  const state = crypto.randomUUID();
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", dashEnv.githubClientId);
  url.searchParams.set(
    "redirect_uri",
    `${dashEnv.appUrl}/api/auth/callback`,
  );
  url.searchParams.set("scope", "read:user user:email");
  url.searchParams.set("state", state);

  const res = NextResponse.redirect(url.toString());
  res.cookies.set("oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
