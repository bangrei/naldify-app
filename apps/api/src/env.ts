function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

const githubAppId = process.env.GITHUB_APP_ID?.trim() || "";
const githubPrivateKey = (process.env.GITHUB_APP_PRIVATE_KEY ?? "")
  .replace(/\\n/g, "\n")
  .trim();
const githubWebhookSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim() || "";
const githubAppSlug = process.env.GITHUB_APP_SLUG?.trim() || "";

/** Live GitHub App mode requires App ID + private key. */
export const githubLive =
  githubAppId.length > 0 && githubPrivateKey.length > 0;

const cloudflareApiToken = process.env.CLOUDFLARE_API_TOKEN?.trim() || "";
const cloudflareZoneId = process.env.CLOUDFLARE_ZONE_ID?.trim() || "";

export const env = {
  port: Number(process.env.API_PORT ?? 8787),
  host: process.env.API_HOST ?? "0.0.0.0",
  publicBaseUrl:
    process.env.PUBLIC_BASE_URL ??
    `http://localhost:${process.env.API_PORT ?? 8787}`,
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgres://naldify:naldify@localhost:5432/naldify",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  buildJobsStream: process.env.BUILD_JOBS_STREAM ?? "build.jobs",
  buildJobsGroup: process.env.BUILD_JOBS_GROUP ?? "build-workers",
  defaultAccountId:
    process.env.DEFAULT_ACCOUNT_ID ??
    "00000000-0000-4000-8000-000000000001",
  buildsPerSitePerMinute: Number(process.env.BUILDS_PER_SITE_PER_MINUTE ?? 10),
  retainDeploys: Number(process.env.RETAIN_DEPLOYS ?? 10),
  workerSharedSecret:
    process.env.WORKER_SHARED_SECRET?.trim() || "dev-worker-secret",
  autoActivateProduction: bool(process.env.AUTO_ACTIVATE_PRODUCTION, true),

  // Default *.naldify.app URLs (configurable)
  apexDomain: process.env.NALDIFY_APEX_DOMAIN?.trim() || "naldify.app",
  urlScheme: process.env.NALDIFY_URL_SCHEME?.trim() || "https",
  cdnCnameTarget:
    process.env.CDN_CNAME_TARGET?.trim() || "cdn.naldify.app",
  deployUrlTemplate:
    process.env.DEPLOY_URL_TEMPLATE ??
    "https://{id}--{slug}.naldify.app",

  // Cloudflare
  cloudflareApiToken,
  cloudflareZoneId,
  cloudflareAccountId: process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || "",
  cloudflareStubMode: bool(
    process.env.CLOUDFLARE_STUB_MODE,
    !(cloudflareApiToken && cloudflareZoneId),
  ),

  // Functions runtime
  functionsTimeoutMs: Number(process.env.FUNCTIONS_TIMEOUT_MS ?? 10_000),
  functionsMaxConcurrency: Number(process.env.FUNCTIONS_MAX_CONCURRENCY ?? 10),
  functionsWorkDir:
    process.env.FUNCTIONS_WORK_DIR ?? "/tmp/naldify-functions",
  functionsUseDocker: bool(process.env.FUNCTIONS_USE_DOCKER, false),
  functionsDockerImage:
    process.env.FUNCTIONS_DOCKER_IMAGE ?? "node:20-bookworm",
  functionsDockerMemory: process.env.FUNCTIONS_DOCKER_MEMORY ?? "256m",
  functionsDockerCpus: process.env.FUNCTIONS_DOCKER_CPUS ?? "0.5",

  // GitHub App
  githubAppId,
  githubPrivateKey,
  githubWebhookSecret,
  githubAppSlug,
  githubClientId: process.env.GITHUB_CLIENT_ID?.trim() || "",
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET?.trim() || "",
  githubStubMode: bool(process.env.GITHUB_STUB_MODE, !githubLive),
  githubLive,
};
