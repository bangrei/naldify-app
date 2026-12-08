import { fetchSites } from "@/lib/api";

export default async function SitesPage() {
  const { sites, error } = await fetchSites();

  return (
    <>
      <h1>Sites</h1>
      <p className="lede">
        Stub list from the control-plane API. Create/deploy flows will replace
        the in-memory demo site.
      </p>

      {error ? (
        <p className="error">
          Could not load sites from API ({error}). Is{" "}
          <code>pnpm dev:api</code> running?
        </p>
      ) : null}

      {sites.length === 0 && !error ? (
        <p className="meta">No sites yet.</p>
      ) : (
        <ul className="site-list">
          {sites.map((site) => (
            <li key={site.id} className="site-row">
              <div>
                <strong>{site.name}</strong>
                <span className="meta">
                  {site.slug}
                  {site.repoFullName ? ` · ${site.repoFullName}` : ""}
                </span>
              </div>
              <span className="badge">stub</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
