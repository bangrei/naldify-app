import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import type { BuildJobMessage } from "@naldify/shared";
import { fetchInstallationToken } from "./api-client.js";
import { env } from "./env.js";
import { createStubSite } from "./build.js";

function run(
  command: string,
  args: string[],
  onLog: (line: string) => void,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const handle = (buf: Buffer) => {
      for (const line of buf.toString("utf8").split(/\r?\n/)) {
        if (line) onLog(line);
      }
    };
    child.stdout?.on("data", handle);
    child.stderr?.on("data", handle);
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function resolveCloneToken(
  job: BuildJobMessage,
  onLog: (line: string) => void,
): Promise<string | null> {
  if (env.githubToken) {
    onLog("using GITHUB_TOKEN for clone auth");
    return env.githubToken;
  }
  if (job.githubInstallationId) {
    onLog(
      `requesting installation token for installation ${job.githubInstallationId}`,
    );
    const minted = await fetchInstallationToken(job.githubInstallationId);
    if (minted && !minted.stub && minted.token) {
      onLog("using GitHub App installation token for clone auth");
      return minted.token;
    }
    if (minted?.stub) {
      onLog("installation token stub — clone will use unauthenticated HTTPS");
    }
  }
  return null;
}

/**
 * Clone repo at commit, or create a local stub fixture when stub mode / no repo.
 */
export async function prepareWorkspace(
  job: BuildJobMessage,
  workRoot: string,
  onLog: (line: string) => void,
): Promise<string> {
  await rm(workRoot, { recursive: true, force: true });
  await mkdir(workRoot, { recursive: true });

  if (env.effectiveBuildMode === "stub" || !job.repoFullName) {
    onLog(
      job.repoFullName
        ? `stub mode: skipping clone of ${job.repoFullName}`
        : "no repoFullName — creating stub site",
    );
    return createStubSite(workRoot);
  }

  const repoDir = path.join(workRoot, "repo");
  const token = await resolveCloneToken(job, onLog);
  const auth = token
    ? `https://x-access-token:${token}@github.com/${job.repoFullName}.git`
    : `https://github.com/${job.repoFullName}.git`;

  onLog(`git clone --depth ${env.cloneDepth} ${job.repoFullName}`);
  const cloneCode = await run(
    "git",
    [
      "clone",
      "--depth",
      String(env.cloneDepth),
      ...(job.branch ? ["--branch", job.branch] : []),
      auth,
      repoDir,
    ],
    onLog,
  );
  if (cloneCode !== 0) {
    throw new Error(`git_clone_failed exit=${cloneCode}`);
  }

  if (job.commitSha && job.commitSha !== "0000000") {
    onLog(`git checkout ${job.commitSha}`);
    const co = await run("git", ["-C", repoDir, "checkout", job.commitSha], onLog);
    if (co !== 0) {
      // shallow clone may miss SHA — try fetch
      onLog("checkout failed on shallow clone; fetching SHA");
      await run(
        "git",
        ["-C", repoDir, "fetch", "--depth", "1", "origin", job.commitSha],
        onLog,
      );
      const co2 = await run(
        "git",
        ["-C", repoDir, "checkout", job.commitSha],
        onLog,
      );
      if (co2 !== 0) throw new Error(`git_checkout_failed ${job.commitSha}`);
    }
  }

  return repoDir;
}
