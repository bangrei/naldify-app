import Link from "next/link";
import { dashEnv } from "@/lib/env";
import { getSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const session = await getSession();
  const params = await searchParams;
  if (session) redirect(params.next || "/sites");

  return (
    <>
      <h1>Login</h1>
      <p className="lede">
        Ops access to the Naldify control plane. GitHub OAuth when credentials
        are configured; otherwise use stub/dev login.
      </p>

      {params.error ? (
        <p className="error">Login error: {params.error}</p>
      ) : null}

      <div className="panel stack-gap">
        {dashEnv.githubOauthLive ? (
          <a className="btn btn-primary" href="/api/auth/github">
            Continue with GitHub
          </a>
        ) : (
          <p className="meta" style={{ margin: 0 }}>
            Live GitHub OAuth needs <code>GITHUB_CLIENT_ID</code> and{" "}
            <code>GITHUB_CLIENT_SECRET</code>.
          </p>
        )}

        {dashEnv.authStubMode ? (
          <>
            <a
              className="btn"
              href={`/api/auth/dev-login?next=${encodeURIComponent(params.next || "/sites")}`}
            >
              Continue as ops (dev stub)
            </a>
            <p className="meta" style={{ margin: 0 }}>
              Stub mode is on because OAuth secrets are missing (or{" "}
              <code>DASHBOARD_AUTH_STUB_MODE=true</code>).
            </p>
          </>
        ) : null}
      </div>

      <p className="meta">
        <Link href="/">Back home</Link>
      </p>
    </>
  );
}
