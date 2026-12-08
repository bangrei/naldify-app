function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

const githubClientId = process.env.GITHUB_CLIENT_ID?.trim() || "";
const githubClientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() || "";

export const dashEnv = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  sessionSecret:
    process.env.DASHBOARD_SESSION_SECRET?.trim() || "dev-dashboard-secret",
  githubClientId,
  githubClientSecret,
  githubOauthLive: Boolean(githubClientId && githubClientSecret),
  /** Stub/dev login when OAuth secrets missing (default true in that case). */
  authStubMode: bool(
    process.env.DASHBOARD_AUTH_STUB_MODE,
    !(githubClientId && githubClientSecret),
  ),
  cookieName: "naldify_session",
};
