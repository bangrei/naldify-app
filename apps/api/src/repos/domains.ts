import type { Domain, DomainStatus } from "@naldify/shared";
import { pool } from "../db.js";

interface DomainRow {
  id: string;
  site_id: string;
  hostname: string;
  status: DomainStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapDomain(row: DomainRow): Domain {
  return {
    id: row.id,
    siteId: row.site_id,
    hostname: row.hostname,
    status: row.status,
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
}): Promise<Domain> {
  const result = await pool.query<DomainRow>(
    `INSERT INTO domains (site_id, hostname, status)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [
      input.siteId,
      input.hostname.toLowerCase(),
      input.status ?? "pending",
    ],
  );
  return mapDomain(result.rows[0]!);
}

export async function updateDomainStatus(
  id: string,
  status: DomainStatus,
): Promise<Domain | null> {
  const result = await pool.query<DomainRow>(
    `UPDATE domains SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`,
    [id, status],
  );
  const row = result.rows[0];
  return row ? mapDomain(row) : null;
}
