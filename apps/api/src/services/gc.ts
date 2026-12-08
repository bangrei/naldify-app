import { createArtifactStoreFromEnv } from "@naldify/storage";
import { pool } from "../db.js";
import { env } from "../env.js";
import { mapDeploy, type DeployRow } from "../mappers.js";
import { markDeployPurged } from "../repos/deploys.js";

/**
 * Retain last N successful production deploys (including current).
 * Older ready production deploys: delete object prefix + mark purged.
 * Preview deploys are not GC'd here.
 */
export async function gcOldDeploys(
  siteId: string,
  retain = env.retainDeploys,
): Promise<{ purged: string[]; deletedObjects: number }> {
  const keep = Math.max(1, retain);
  const result = await pool.query<DeployRow>(
    `SELECT * FROM deploys
     WHERE site_id = $1
       AND status = 'ready'
       AND preview_pr IS NULL
     ORDER BY
       CASE WHEN is_current THEN 0 ELSE 1 END,
       finished_at DESC NULLS LAST,
       created_at DESC`,
    [siteId],
  );
  const deploys = result.rows.map(mapDeploy);
  const toPurge = deploys.slice(keep).filter((d) => !d.isCurrent);

  const store = createArtifactStoreFromEnv();
  const purged: string[] = [];
  let deletedObjects = 0;

  for (const deploy of toPurge) {
    try {
      deletedObjects += await store.deleteDeploy(siteId, deploy.id);
    } catch (err) {
      console.error("gc delete objects failed", deploy.id, err);
    }
    await markDeployPurged(deploy.id);
    purged.push(deploy.id);
  }

  return { purged, deletedObjects };
}
