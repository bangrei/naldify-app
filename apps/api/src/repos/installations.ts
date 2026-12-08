import { pool } from "../db.js";

export interface GithubInstallation {
  id: string;
  accountId: string;
  installationId: number;
  accountLogin: string | null;
  accountType: string | null;
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Row {
  id: string;
  account_id: string;
  installation_id: string | number;
  account_login: string | null;
  account_type: string | null;
  suspended_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function map(row: Row): GithubInstallation {
  return {
    id: row.id,
    accountId: row.account_id,
    installationId: Number(row.installation_id),
    accountLogin: row.account_login,
    accountType: row.account_type,
    suspendedAt:
      row.suspended_at == null
        ? null
        : row.suspended_at instanceof Date
          ? row.suspended_at.toISOString()
          : String(row.suspended_at),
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

export async function upsertInstallation(input: {
  accountId: string;
  installationId: number;
  accountLogin?: string | null;
  accountType?: string | null;
}): Promise<GithubInstallation> {
  const result = await pool.query<Row>(
    `INSERT INTO github_installations (
       account_id, installation_id, account_login, account_type
     ) VALUES ($1, $2, $3, $4)
     ON CONFLICT (installation_id) DO UPDATE SET
       account_id = EXCLUDED.account_id,
       account_login = COALESCE(EXCLUDED.account_login, github_installations.account_login),
       account_type = COALESCE(EXCLUDED.account_type, github_installations.account_type),
       suspended_at = NULL,
       updated_at = now()
     RETURNING *`,
    [
      input.accountId,
      input.installationId,
      input.accountLogin ?? null,
      input.accountType ?? null,
    ],
  );
  return map(result.rows[0]!);
}

export async function getInstallationByGithubId(
  installationId: number,
): Promise<GithubInstallation | null> {
  const result = await pool.query<Row>(
    `SELECT * FROM github_installations WHERE installation_id = $1`,
    [installationId],
  );
  const row = result.rows[0];
  return row ? map(row) : null;
}

export async function listInstallations(
  accountId: string,
): Promise<GithubInstallation[]> {
  const result = await pool.query<Row>(
    `SELECT * FROM github_installations WHERE account_id = $1 ORDER BY created_at DESC`,
    [accountId],
  );
  return result.rows.map(map);
}
