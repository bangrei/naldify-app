import type { Site } from "@naldify/shared";
import { pool } from "../db.js";
import { mapSite, type SiteRow } from "../mappers.js";

export async function listSites(accountId?: string): Promise<Site[]> {
  const result = accountId
    ? await pool.query<SiteRow>(
        `SELECT * FROM sites WHERE account_id = $1 ORDER BY created_at DESC`,
        [accountId],
      )
    : await pool.query<SiteRow>(
        `SELECT * FROM sites ORDER BY created_at DESC`,
      );
  return result.rows.map(mapSite);
}

export async function getSiteById(id: string): Promise<Site | null> {
  const result = await pool.query<SiteRow>(
    `SELECT * FROM sites WHERE id = $1`,
    [id],
  );
  const row = result.rows[0];
  return row ? mapSite(row) : null;
}

export async function getSiteByRepo(
  repoFullName: string,
): Promise<Site | null> {
  const result = await pool.query<SiteRow>(
    `SELECT * FROM sites WHERE repo_full_name = $1`,
    [repoFullName],
  );
  const row = result.rows[0];
  return row ? mapSite(row) : null;
}

export async function createSite(input: {
  accountId: string;
  name: string;
  slug: string;
  repoFullName?: string | null;
  defaultBranch?: string;
  githubInstallationId?: number | null;
}): Promise<Site> {
  const result = await pool.query<SiteRow>(
    `INSERT INTO sites (
       account_id, name, slug, repo_full_name, default_branch, github_installation_id
     ) VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      input.accountId,
      input.name,
      input.slug,
      input.repoFullName ?? null,
      input.defaultBranch ?? "main",
      input.githubInstallationId ?? null,
    ],
  );
  return mapSite(result.rows[0]!);
}

export async function updateSiteInstallation(
  siteId: string,
  installationId: number | null,
): Promise<Site | null> {
  const result = await pool.query<SiteRow>(
    `UPDATE sites
     SET github_installation_id = $2, updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [siteId, installationId],
  );
  const row = result.rows[0];
  return row ? mapSite(row) : null;
}
