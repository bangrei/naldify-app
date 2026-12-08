export const env = {
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  workerId: process.env.WORKER_ID ?? `worker-${process.pid}`,
  buildJobsStream: process.env.BUILD_JOBS_STREAM ?? "build.jobs",
  buildJobsGroup: process.env.BUILD_JOBS_GROUP ?? "build-workers",
  pollBlockMs: Number(process.env.WORKER_POLL_BLOCK_MS ?? 5000),
};
