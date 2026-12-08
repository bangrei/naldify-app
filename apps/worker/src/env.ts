import { existsSync } from "node:fs";

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function detectDocker(): boolean {
  if (process.env.DOCKER_AVAILABLE === "true") return true;
  if (process.env.DOCKER_AVAILABLE === "false") return false;
  return existsSync("/var/run/docker.sock") || Boolean(process.env.DOCKER_HOST);
}

const dockerAvailable = detectDocker();

/**
 * Build mode:
 * - docker: require Docker (fail if unavailable)
 * - stub: local stub path (no clone/docker; synthetic publish dir)
 * - auto: docker when available, else stub (default)
 */
const buildModeEnv = (process.env.WORKER_BUILD_MODE ?? "auto").toLowerCase();
const buildMode: "docker" | "stub" | "auto" =
  buildModeEnv === "docker" || buildModeEnv === "stub" || buildModeEnv === "auto"
    ? buildModeEnv
    : "auto";

export const env = {
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  workerId: process.env.WORKER_ID ?? `worker-${process.pid}`,
  buildJobsStream: process.env.BUILD_JOBS_STREAM ?? "build.jobs",
  buildJobsGroup: process.env.BUILD_JOBS_GROUP ?? "build-workers",
  pollBlockMs: Number(process.env.WORKER_POLL_BLOCK_MS ?? 5000),
  apiBaseUrl: process.env.API_BASE_URL ?? "http://127.0.0.1:8787",
  workerSharedSecret:
    process.env.WORKER_SHARED_SECRET?.trim() || "dev-worker-secret",
  workDir: process.env.WORKER_WORK_DIR ?? "/tmp/naldify-builds",
  maxBuildMinutes: Number(process.env.MAX_BUILD_MINUTES ?? 10),
  maxArtifactBytes: Number(
    process.env.MAX_ARTIFACT_BYTES ?? 50 * 1024 * 1024,
  ),
  dockerImage: process.env.BUILD_DOCKER_IMAGE ?? "node:20-bookworm",
  dockerCpus: process.env.BUILD_DOCKER_CPUS ?? "2",
  dockerMemory: process.env.BUILD_DOCKER_MEMORY ?? "2g",
  dockerAvailable,
  buildMode,
  /** Effective mode after auto resolution */
  effectiveBuildMode:
    buildMode === "auto"
      ? dockerAvailable
        ? ("docker" as const)
        : ("stub" as const)
      : buildMode,
  githubToken: process.env.GITHUB_TOKEN?.trim() || "",
  cloneDepth: Number(process.env.GIT_CLONE_DEPTH ?? 1),
};
