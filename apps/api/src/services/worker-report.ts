import type { WorkerJobReport } from "@naldify/shared";
import { purgeByTags } from "../cloudflare/client.js";
import { appendLog } from "../logs/buffer.js";
import { env } from "../env.js";
import { updateBuildJob, getBuildJobById } from "../repos/build-jobs.js";
import { getDeployById, updateDeployStatus } from "../repos/deploys.js";
import { activateDeploy } from "../repos/deploys.js";
import { getSiteById } from "../repos/sites.js";
import { gcOldDeploys } from "./gc.js";
import { finalizeGithubDeployStatus } from "./github-status.js";

export async function applyWorkerReport(report: WorkerJobReport) {
  const job = await getBuildJobById(report.jobId);
  if (!job) {
    return { ok: false as const, error: "job_not_found" };
  }
  if (job.deployId !== report.deployId || job.siteId !== report.siteId) {
    return { ok: false as const, error: "job_mismatch" };
  }

  const updatedJob = await updateBuildJob(report.jobId, {
    status: report.status,
    workerId: report.workerId,
    logObjectKey: report.logObjectKey ?? null,
  });

  const deployStatus =
    report.deployStatus ??
    (report.status === "succeeded"
      ? "ready"
      : report.status === "failed"
        ? "failed"
        : report.status === "running"
          ? "building"
          : report.status === "claimed"
            ? "queued"
            : undefined);

  let deploy = await getDeployById(report.deployId);
  if (!deploy) {
    return { ok: false as const, error: "deploy_not_found" };
  }

  if (deployStatus) {
    deploy =
      (await updateDeployStatus(report.deployId, deployStatus, {
        errorMessage: report.errorMessage ?? null,
        finishedAt:
          deployStatus === "ready" || deployStatus === "failed",
        artifactKey: report.artifactKey ?? null,
        publishPath: report.publishPath ?? null,
      })) ?? deploy;
  }

  if (report.errorMessage) {
    appendLog(report.deployId, `error: ${report.errorMessage}`);
  }
  if (report.status === "succeeded") {
    appendLog(
      report.deployId,
      `build succeeded files=${report.files?.length ?? 0} bytes=${report.bytes ?? 0}`,
    );
  }

  let activated = false;
  let gc: { purged: string[]; deletedObjects: number } | null = null;

  const shouldActivate =
    report.activateOnReady !== false &&
    env.autoActivateProduction &&
    report.status === "succeeded" &&
    deployStatus === "ready" &&
    deploy.previewPr == null;

  let purge = null as Awaited<ReturnType<typeof purgeByTags>> | null;

  if (shouldActivate) {
    deploy = (await activateDeploy(report.deployId)) ?? deploy;
    activated = true;
    appendLog(report.deployId, "activated as production current");
    purge = await purgeByTags([
      `site:${report.siteId}`,
      `deploy:${report.deployId}`,
    ]);
    appendLog(
      report.deployId,
      `cdn purge tags site:${report.siteId} deploy:${report.deployId} stub=${purge.stub}`,
    );
    gc = await gcOldDeploys(report.siteId);
    if (gc.purged.length) {
      appendLog(
        report.deployId,
        `gc purged ${gc.purged.length} old deploys (${gc.deletedObjects} objects)`,
      );
    }
  }

  const terminal =
    report.status === "succeeded" || report.status === "failed";
  if (terminal) {
    const site = await getSiteById(report.siteId);
    if (site) {
      await finalizeGithubDeployStatus({
        site,
        deploy,
        success: report.status === "succeeded",
        errorMessage: report.errorMessage,
      });
      // refresh deploy after github meta writes
      deploy = (await getDeployById(report.deployId)) ?? deploy;
    }
  }

  return {
    ok: true as const,
    job: updatedJob,
    deploy,
    activated,
    gc,
    purge,
  };
}
