import { rm } from "node:fs/promises";
import path from "node:path";
import type { BuildJobMessage, DeployManifest } from "@naldify/shared";
import {
  createArtifactStoreFromEnv,
  deployLogsKey,
  deployManifestKey,
  deployPrefix,
} from "@naldify/storage";
import { appendRemoteLog, reportJob } from "./api-client.js";
import { prepareWorkspace } from "./clone.js";
import { runStaticOrBuild } from "./build.js";
import { env } from "./env.js";

export async function runBuildJob(
  job: BuildJobMessage,
  workerId: string,
): Promise<void> {
  const logLines: string[] = [];
  const onLog = (line: string) => {
    const stamped = `[${new Date().toISOString()}] ${line}`;
    logLines.push(stamped);
    console.log(`[${workerId}] ${line}`);
    void appendRemoteLog(job.deployId, line);
  };

  onLog(
    `claim job=${job.jobId} deploy=${job.deployId} mode=${env.effectiveBuildMode}`,
  );

  await reportJob({
    jobId: job.jobId,
    deployId: job.deployId,
    siteId: job.siteId,
    workerId,
    status: "claimed",
    deployStatus: "queued",
  });

  await reportJob({
    jobId: job.jobId,
    deployId: job.deployId,
    siteId: job.siteId,
    workerId,
    status: "running",
    deployStatus: "building",
  });

  const workRoot = path.join(env.workDir, job.deployId);
  const store = createArtifactStoreFromEnv();

  try {
    await store.ensureBucket();
    const repoDir = await prepareWorkspace(job, workRoot, onLog);
    const built = await runStaticOrBuild(repoDir, onLog);

    await reportJob({
      jobId: job.jobId,
      deployId: job.deployId,
      siteId: job.siteId,
      workerId,
      status: "running",
      deployStatus: "uploading",
    });

    onLog(`upload publish dir → ${deployPrefix(job.siteId, job.deployId)}`);
    const uploaded = await store.uploadPublishDir(
      job.siteId,
      job.deployId,
      built.publishDir,
      env.maxArtifactBytes,
    );

    const functionFiles: string[] = [];
    if (built.functionsDir) {
      onLog(`upload functions dir ${built.functionsDir}`);
      const { readdir, readFile } = await import("node:fs/promises");
      const { deployObjectKey } = await import("@naldify/storage");
      const entries = await readdir(built.functionsDir);
      for (const name of entries) {
        if (!name.endsWith(".js") && !name.endsWith(".mjs")) continue;
        const body = await readFile(path.join(built.functionsDir, name));
        await store.putBytes(
          deployObjectKey(job.siteId, job.deployId, `functions/${name}`),
          body,
          "application/javascript",
        );
        functionFiles.push(name);
      }
      onLog(`functions uploaded: ${functionFiles.join(", ") || "(none)"}`);
    }

    const manifest: DeployManifest = {
      siteId: job.siteId,
      deployId: job.deployId,
      publishPath: built.publishRelative,
      files: uploaded.files,
      bytes: uploaded.bytes,
      builtAt: new Date().toISOString(),
      buildMode: built.buildMode,
    };
    await store.putBytes(
      deployManifestKey(job.siteId, job.deployId),
      JSON.stringify(manifest, null, 2),
      "application/json",
    );

    const logKey = deployLogsKey(job.siteId, job.deployId);
    await store.putBytes(logKey, logLines.join("\n") + "\n", "text/plain");

    const artifactKey = deployPrefix(job.siteId, job.deployId);
    onLog(`upload complete files=${uploaded.files.length} bytes=${uploaded.bytes}`);

    await reportJob({
      jobId: job.jobId,
      deployId: job.deployId,
      siteId: job.siteId,
      workerId,
      status: "succeeded",
      deployStatus: "ready",
      artifactKey,
      logObjectKey: logKey,
      publishPath: built.publishRelative,
      activateOnReady: true,
      files: uploaded.files,
      bytes: uploaded.bytes,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onLog(`FAILED: ${message}`);
    try {
      await store.ensureBucket();
      await store.putBytes(
        deployLogsKey(job.siteId, job.deployId),
        logLines.join("\n") + "\n",
        "text/plain",
      );
    } catch {
      /* ignore */
    }
    await reportJob({
      jobId: job.jobId,
      deployId: job.deployId,
      siteId: job.siteId,
      workerId,
      status: "failed",
      deployStatus: "failed",
      errorMessage: message,
      logObjectKey: deployLogsKey(job.siteId, job.deployId),
      activateOnReady: false,
    });
    throw err;
  } finally {
    await rm(workRoot, { recursive: true, force: true }).catch(() => undefined);
  }
}
