import type { Domain, DomainStatus } from "@naldify/shared";
import { pool } from "../db.js";

interface DomainRow {
  id: string;
  site_id: string;
  hostname: string;
  status: DomainStatus;
  cloudflare_hostname_id: string | null;
  ssl_status: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapDomain(row: DomainRow): Domain {
  return {
    id: row.id,
    siteId: row.site_id,
    hostname: row.hostname,
    status: row.status,
    cloudflareHostnameId: row.cloudflare_hostname_id ?? null,
    sslStatus: row.ssl_status ?? null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at),
  };
}

export async function listDomainsForSite(siteId: string): Promise<Domain[]> {
  const result = await pool.query<DomainRow>(
    `SELECT * FROM domains WHERE site_id = $1 ORDER BY created_at DESC`,
    [siteId],
  );
  return result.rows.map(mapDomain);
}

export async function getDomainById(id: string): Promise<Domain | null> {
  const result = await pool.query<DomainRow>(
    `SELECT * FROM domains WHERE id = $1`,
    [id],
  );
  const row = result.rows[0];
  return row ? mapDomain(row) : null;
}

export async function getDomainByHostname(
  hostname: string,
): Promise<Domain | null> {
  const result = await pool.query<DomainRow>(
    `SELECT * FROM domains WHERE hostname = $1`,
    [hostname.toLowerCase()],
  );
  const row = result.rows[0];
  return row ? mapDomain(row) : null;
}

export async function createDomain(input: {
  siteId: string;
  hostname: string;
  status?: DomainStatus;
  cloudflareHostnameId?: string | null;
  sslStatus?: string | null;
}): Promise<Domain> {
  const result = await pool.query<DomainRow>(
    `INSERT INTO domains (site_id, hostname, status, cloudflare_hostname_id, ssl_status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [
      input.siteId,
      input.hostname.toLowerCase(),
      input.status ?? "pending",
      input.cloudflareHostnameId ?? null,
      input.sslStatus ?? null,
    ],
  );
  return mapDomain(result.rows[0]!);
}

export async function updateDomain(
  id: string,
  patch: {
    status?: DomainStatus;
    cloudflareHostnameId?: string | null;
    sslStatus?: string | null;
  },
): Promise<Domain | null> {
  const result = await pool.query<DomainRow>(
    `UPDATE domains
     SET status = COALESCE($2, status),
         cloudflare_hostname_id = COALESCE($3, cloudflare_hostname_id),
         ssl_status = COALESCE($4, ssl_status),
         updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      patch.status ?? null,
      patch.cloudflareHostnameId ?? null,
      patch.sslStatus ?? null,
    ],
  );
  const row = result.rows[0];
  return row ? mapDomain(row) : null;
}

export async function updateDomainStatus(
  id: string,
  status: DomainStatus,
): Promise<Domain | null> {
  return updateDomain(id, { status });
}
