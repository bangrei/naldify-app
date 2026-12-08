export const env = {
  port: Number(process.env.API_PORT ?? 8787),
  host: process.env.API_HOST ?? "0.0.0.0",
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgres://naldify:naldify@localhost:5432/naldify",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  buildJobsStream: process.env.BUILD_JOBS_STREAM ?? "build.jobs",
  buildJobsGroup: process.env.BUILD_JOBS_GROUP ?? "build-workers",
};
