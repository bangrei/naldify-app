import type { BuildJob, BuildJobStatus } from "@naldify/shared";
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

export async function getBuildJobById(id: string): Promise<BuildJob | null> {
  const result = await pool.query<BuildJobRow>(
    `SELECT * FROM build_jobs WHERE id = $1`,
    [id],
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

export async function updateBuildJob(
  id: string,
  patch: {
    status: BuildJobStatus;
    workerId?: string | null;
    logObjectKey?: string | null;
  },
): Promise<BuildJob | null> {
  const result = await pool.query<BuildJobRow>(
    `UPDATE build_jobs
     SET status = $2::build_job_status,
         worker_id = COALESCE($3, worker_id),
         log_object_key = COALESCE($4, log_object_key),
         claimed_at = CASE
           WHEN $2::text IN ('claimed', 'running') AND claimed_at IS NULL THEN now()
           ELSE claimed_at
         END,
         finished_at = CASE
           WHEN $2::text IN ('succeeded', 'failed', 'cancelled') THEN now()
           ELSE finished_at
         END,
         updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [id, patch.status, patch.workerId ?? null, patch.logObjectKey ?? null],
  );
  const row = result.rows[0];
  return row ? mapBuildJob(row) : null;
}
