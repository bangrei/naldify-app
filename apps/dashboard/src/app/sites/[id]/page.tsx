import Link from "next/link";
import {
  apiBaseUrl,
  fetchDeploys,
  fetchDomains,
  fetchSite,
  originUrl,
} from "@/lib/api";
import {
  RollbackButton,
  TriggerDeployButton,
} from "@/components/DeployActions";
import { DomainForm } from "@/components/DomainForm";
import { LiveLogs } from "@/components/LiveLogs";

export default async function SiteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deploy?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { site, error } = await fetchSite(id);
  if (!site) {
    return (
      <>
        <h1>Site</h1>
        <p className="error">{error ?? "not found"}</p>
        <Link href="/sites">Back</Link>
      </>
    );
  }

  const { deploys, error: deployError } = await fetchDeploys(site.id);
  const { domains, cnameTarget, productionUrl, error: domainError } =
    await fetchDomains(site.id);
  const selectedDeployId =
    sp.deploy ||
    deploys.find((d) => d.isCurrent)?.id ||
    deploys[0]?.id ||
    null;

  return (
    <>
      <p className="meta">
        <Link href="/sites">Sites</Link> / {site.slug}
      </p>
      <div className="page-head">
        <div>
          <h1>{site.name}</h1>
          <p className="lede">
            {site.repoFullName ?? "No repo linked"} · branch{" "}
            {site.defaultBranch}
          </p>
        </div>
        <TriggerDeployButton siteId={site.id} />
      </div>

      <section className="section">
        <h2>URLs</h2>
        <ul className="plain-list">
          <li>
            Local origin:{" "}
            <a href={originUrl(site.slug)} target="_blank" rel="noreferrer">
              {originUrl(site.slug)}
            </a>
          </li>
          {productionUrl ? (
            <li>
              Production (CDN):{" "}
              <a href={productionUrl} target="_blank" rel="noreferrer">
                {productionUrl}
              </a>
            </li>
          ) : null}
        </ul>
      </section>

      <section className="section">
        <h2>Deploys</h2>
        {deployError ? <p className="error">{deployError}</p> : null}
        {deploys.length === 0 ? (
          <p className="meta">No deploys yet. Trigger one above.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Commit</th>
                  <th>Branch</th>
                  <th>Current</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {deploys.map((d) => (
                  <tr key={d.id} className={sp.deploy === d.id ? "active-row" : ""}>
                    <td>
                      <Link href={`/sites/${site.id}?deploy=${d.id}`}>
                        {d.status}
                      </Link>
                    </td>
                    <td>
                      <code>{d.commitSha?.slice(0, 7) ?? "—"}</code>
                    </td>
                    <td>{d.branch ?? "—"}</td>
                    <td>{d.isCurrent ? "yes" : ""}</td>
                    <td>
                      <RollbackButton
                        deployId={d.id}
                        disabled={d.isCurrent || d.status === "failed"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedDeployId ? (
        <section className="section">
          <h2>Live logs</h2>
          <LiveLogs deployId={selectedDeployId} apiBase={apiBaseUrl()} />
        </section>
      ) : null}

      <section className="section">
        <h2>Custom domains</h2>
        {domainError ? <p className="error">{domainError}</p> : null}
        {cnameTarget ? (
          <p className="meta">CNAME target: <code>{cnameTarget}</code></p>
        ) : null}
        {domains.length ? (
          <ul className="plain-list">
            {domains.map((d) => (
              <li key={d.id}>
                <code>{d.hostname}</code> · {d.status}
              </li>
            ))}
          </ul>
        ) : (
          <p className="meta">No custom domains yet.</p>
        )}
        <div className="panel" style={{ marginTop: "1rem" }}>
          <DomainForm siteId={site.id} />
        </div>
      </section>
    </>
  );
}
