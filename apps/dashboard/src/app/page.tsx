import Link from "next/link";
import { getSession } from "@/lib/session";

export default async function HomePage() {
  const session = await getSession();

  return (
    <>
      <h1>Control plane</h1>
      <p className="lede">
        Connect a GitHub repo, trigger deploys, watch logs, roll back, and
        attach custom domains — against the local TypeScript API.
      </p>
      <div className="panel">
        {session ? (
          <>
            <p style={{ marginTop: 0 }}>
              Signed in as <strong>{session.login}</strong> ({session.mode}).
            </p>
            <Link className="btn btn-primary" href="/sites">
              View sites
            </Link>
          </>
        ) : (
          <>
            <p style={{ marginTop: 0 }}>
              Sign in to create sites and mutate deploys.
            </p>
            <Link className="btn btn-primary" href="/login">
              Login
            </Link>
          </>
        )}
      </div>
    </>
  );
}
