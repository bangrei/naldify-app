import Link from "next/link";
import { fetchSites } from "@/lib/api";
import { getSession } from "@/lib/session";

export default async function SitesPage() {
  const session = await getSession();
  const { sites, error } = await fetchSites();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sites</h1>
          <p className="lede">
            Signed in as {session?.login}. Connect a repo and ship from the UI.
          </p>
        </div>
        <Link className="btn btn-primary" href="/sites/new">
          New site
        </Link>
      </div>

      {error ? (
        <p className="error">
          Could not load sites ({error}). Is <code>pnpm dev:api</code> running?
        </p>
      ) : null}

      {sites.length === 0 && !error ? (
        <p className="meta">No sites yet. Create one to get started.</p>
      ) : (
        <ul className="site-list">
          {sites.map((site) => (
            <li key={site.id} className="site-row">
              <div>
                <Link href={`/sites/${site.id}`}>
                  <strong>{site.name}</strong>
                </Link>
                <span className="meta">
                  {site.slug}
                  {site.repoFullName ? ` · ${site.repoFullName}` : ""}
                </span>
              </div>
              <span className="badge">{site.currentDeployId ? "live" : "idle"}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
