import type { BuildJob } from "@naldify/shared";
import type pg from "pg";
import { pool } from "../db.js";
import { mapBuildJob, type BuildJobRow } from "../mappers.js";

export async function createBuildJob(
  input: { deployId: string; siteId: string },
  client: pg.Pool | pg.PoolClient = pool,
): Promise<BuildJob> {
  const result = await client.query<BuildJobRow>(
    `INSERT INTO build_jobs (deploy_id, site_id, status)
     VALUES ($1, $2, 'pending')
     RETURNING *`,
    [input.deployId, input.siteId],
  );
  return mapBuildJob(result.rows[0]!);
}

export async function setBuildJobStreamMessage(
  jobId: string,
  streamMessageId: string,
): Promise<BuildJob | null> {
  const result = await pool.query<BuildJobRow>(
    `UPDATE build_jobs
     SET stream_message_id = $2, updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [jobId, streamMessageId],
  );
  const row = result.rows[0];
  return row ? mapBuildJob(row) : null;
}

export async function getBuildJobByDeploy(
  deployId: string,
): Promise<BuildJob | null> {
  const result = await pool.query<BuildJobRow>(
    `SELECT * FROM build_jobs WHERE deploy_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [deployId],
  );
  const row = result.rows[0];
  return row ? mapBuildJob(row) : null;
}
