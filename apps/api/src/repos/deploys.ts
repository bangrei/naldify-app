import type { Deploy, DeployStatus } from "@naldify/shared";
import type pg from "pg";
import { pool } from "../db.js";
import { mapDeploy, type DeployRow } from "../mappers.js";

export async function listDeploysForSite(siteId: string): Promise<Deploy[]> {
  const result = await pool.query<DeployRow>(
    `SELECT * FROM deploys WHERE site_id = $1 ORDER BY created_at DESC`,
    [siteId],
  );
  return result.rows.map(mapDeploy);
}

export async function getDeployById(id: string): Promise<Deploy | null> {
  const result = await pool.query<DeployRow>(
    `SELECT * FROM deploys WHERE id = $1`,
    [id],
  );
  const row = result.rows[0];
  return row ? mapDeploy(row) : null;
}

export async function createDeploy(
  input: {
    siteId: string;
    commitSha?: string | null;
    branch?: string | null;
    previewPr?: number | null;
    status?: DeployStatus;
  },
  client: pg.Pool | pg.PoolClient = pool,
): Promise<Deploy> {
  const result = await client.query<DeployRow>(
    `INSERT INTO deploys (
       site_id, commit_sha, branch, status, preview_pr
     ) VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [
      input.siteId,
      input.commitSha ?? null,
      input.branch ?? null,
      input.status ?? "queued",
      input.previewPr ?? null,
    ],
  );
  return mapDeploy(result.rows[0]!);
}

export async function updateDeployStatus(
  id: string,
  status: DeployStatus,
  extra: {
    errorMessage?: string | null;
    finishedAt?: boolean;
    artifactKey?: string | null;
    publishPath?: string | null;
  } = {},
): Promise<Deploy | null> {
  const result = await pool.query<DeployRow>(
    `UPDATE deploys
     SET status = $2,
         error_message = COALESCE($3, error_message),
         artifact_key = COALESCE($5, artifact_key),
         publish_path = COALESCE($6, publish_path),
         finished_at = CASE WHEN $4 THEN now() ELSE finished_at END,
         updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      status,
      extra.errorMessage ?? null,
      extra.finishedAt ?? false,
      extra.artifactKey ?? null,
      extra.publishPath ?? null,
    ],
  );
  const row = result.rows[0];
  return row ? mapDeploy(row) : null;
}

export async function updateDeployGithubMeta(
  id: string,
  meta: {
    githubCheckRunId?: string | number | null;
    githubPrCommentId?: string | number | null;
  },
): Promise<Deploy | null> {
  const result = await pool.query<DeployRow>(
    `UPDATE deploys
     SET github_check_run_id = COALESCE($2, github_check_run_id),
         github_pr_comment_id = COALESCE($3, github_pr_comment_id),
         updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      meta.githubCheckRunId != null ? String(meta.githubCheckRunId) : null,
      meta.githubPrCommentId != null ? String(meta.githubPrCommentId) : null,
    ],
  );
  const row = result.rows[0];
  return row ? mapDeploy(row) : null;
}

export async function markDeployPurged(id: string): Promise<Deploy | null> {
  const result = await pool.query<DeployRow>(
    `UPDATE deploys
     SET status = 'purged', updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [id],
  );
  const row = result.rows[0];
  return row ? mapDeploy(row) : null;
}

/** Atomic pointer switch: clear previous current, set this deploy + site.current_deploy_id + production alias. */
export async function activateDeploy(deployId: string): Promise<Deploy | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const deployResult = await client.query<DeployRow>(
      `SELECT * FROM deploys WHERE id = $1 FOR UPDATE`,
      [deployId],
    );
    const deploy = deployResult.rows[0];
    if (!deploy) {
      await client.query("ROLLBACK");
      return null;
    }

    await client.query(
      `UPDATE deploys
       SET is_current = FALSE, updated_at = now()
       WHERE site_id = $1 AND is_current = TRUE`,
      [deploy.site_id],
    );

    const updated = await client.query<DeployRow>(
      `UPDATE deploys
       SET is_current = TRUE, status = CASE
         WHEN status IN ('ready', 'queued', 'building', 'uploading') THEN status
         ELSE status
       END,
       updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [deployId],
    );

    await client.query(
      `UPDATE sites
       SET current_deploy_id = $2, updated_at = now()
       WHERE id = $1`,
      [deploy.site_id, deployId],
    );

    await client.query(
      `INSERT INTO deploy_aliases (site_id, kind, name, deploy_id)
       VALUES ($1, 'production', 'production', $2)
       ON CONFLICT (site_id, kind, name)
       DO UPDATE SET deploy_id = EXCLUDED.deploy_id, updated_at = now()`,
      [deploy.site_id, deployId],
    );

    await client.query("COMMIT");
    return mapDeploy(updated.rows[0]!);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function countRecentDeploys(
  siteId: string,
  withinMs: number,
): Promise<number> {
  const result = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM deploys
     WHERE site_id = $1 AND created_at > now() - ($2::text || ' milliseconds')::interval`,
    [siteId, String(withinMs)],
  );
  return Number(result.rows[0]?.count ?? 0);
}
