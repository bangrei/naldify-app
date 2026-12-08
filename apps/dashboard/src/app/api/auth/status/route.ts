import { NextResponse } from "next/server";
import { dashEnv } from "@/lib/env";
import { getSession } from "@/lib/session";

export async function GET() {
  const session = await getSession();
  return NextResponse.json({
    authenticated: Boolean(session),
    user: session,
    oauthLive: dashEnv.githubOauthLive,
    stubMode: dashEnv.authStubMode,
    requiredEnv: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "DASHBOARD_SESSION_SECRET"],
  });
}
