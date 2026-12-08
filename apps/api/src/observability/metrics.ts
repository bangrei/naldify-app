import { pool } from "../db.js";
import { env } from "../env.js";
import { ensureRedis } from "../redis.js";

/** In-process counters for the Phase 5 observability baseline. */
const counters = {
  functionInvokes: 0,
  functionErrors: 0,
  functionTimeouts: 0,
  functionDurationMsTotal: 0,
  customHostnameAttempts: 0,
  customHostnameFailures: 0,
  purgeAttempts: 0,
  purgeFailures: 0,
  rateLimitedDeploys: 0,
};

export function recordFunctionInvoke(input: {
  ok: boolean;
  timeout?: boolean;
  durationMs: number;
}): void {
  counters.functionInvokes += 1;
  counters.functionDurationMsTotal += Math.max(0, input.durationMs);
  if (!input.ok) counters.functionErrors += 1;
  if (input.timeout) counters.functionTimeouts += 1;
}

export function recordCustomHostname(ok: boolean): void {
  counters.customHostnameAttempts += 1;
  if (!ok) counters.customHostnameFailures += 1;
}

export function recordPurge(ok: boolean): void {
  counters.purgeAttempts += 1;
  if (!ok) counters.purgeFailures += 1;
}

export function recordRateLimitedDeploy(): void {
  counters.rateLimitedDeploys += 1;
}

export async function collectMetrics() {
  const deployStats = await pool.query<{
    ready: string;
    failed: string;
    building: string;
    avg_ready_ms: string | null;
    p95_ready_ms: string | null;
  }>(`
    WITH ready_latencies AS (
      SELECT EXTRACT(EPOCH FROM (finished_at - created_at)) * 1000 AS ms
      FROM deploys
      WHERE status = 'ready' AND finished_at IS NOT NULL
    )
    SELECT
      (SELECT COUNT(*)::text FROM deploys WHERE status = 'ready') AS ready,
      (SELECT COUNT(*)::text FROM deploys WHERE status = 'failed') AS failed,
      (
        SELECT COUNT(*)::text FROM deploys
        WHERE status IN ('queued', 'building', 'uploading')
      ) AS building,
      (SELECT ROUND(AVG(ms))::text FROM ready_latencies) AS avg_ready_ms,
      (
        SELECT ROUND(
          (PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY ms))::numeric
        )::text
        FROM ready_latencies
      ) AS p95_ready_ms
  `);

  const domainStats = await pool.query<{
    pending: string;
    active: string;
    failed: string;
  }>(`
    SELECT
      COUNT(*) FILTER (WHERE status = 'pending')::text AS pending,
      COUNT(*) FILTER (WHERE status = 'active')::text AS active,
      COUNT(*) FILTER (WHERE status = 'failed')::text AS failed
    FROM domains
  `);

  let queueDepth = 0;
  let queuePending = 0;
  try {
    const redis = await ensureRedis();
    queueDepth = await redis.xlen(env.buildJobsStream);
    const groups = (await redis.xinfo("GROUPS", env.buildJobsStream)) as
      | unknown[]
      | null;
    // XINFO GROUPS returns [[name, ..., pending, N, ...], ...]
    if (Array.isArray(groups)) {
      for (const g of groups) {
        if (!Array.isArray(g)) continue;
        for (let i = 0; i < g.length - 1; i++) {
          if (g[i] === "pending" && typeof g[i + 1] === "number") {
            queuePending += g[i + 1] as number;
          }
        }
      }
    }
  } catch {
    queueDepth = -1;
    queuePending = -1;
  }

  const row = deployStats.rows[0];
  const ready = Number(row?.ready ?? 0);
  const failed = Number(row?.failed ?? 0);
  const terminal = ready + failed;
  const buildSuccessRate = terminal === 0 ? null : ready / terminal;

  const fnInvokes = counters.functionInvokes;
  const avgFunctionMs =
    fnInvokes === 0
      ? null
      : Math.round(counters.functionDurationMsTotal / fnInvokes);

  return {
    timestamp: new Date().toISOString(),
    deploys: {
      ready,
      failed,
      inFlight: Number(row?.building ?? 0),
      avgReadyLatencyMs: row?.avg_ready_ms ? Number(row.avg_ready_ms) : null,
      p95ReadyLatencyMs: row?.p95_ready_ms ? Number(row.p95_ready_ms) : null,
      buildSuccessRate,
      rateLimited: counters.rateLimitedDeploys,
    },
    queue: {
      stream: env.buildJobsStream,
      depth: queueDepth,
      pending: queuePending,
    },
    functions: {
      invokes: fnInvokes,
      errors: counters.functionErrors,
      timeouts: counters.functionTimeouts,
      avgDurationMs: avgFunctionMs,
      maxConcurrency: env.functionsMaxConcurrency,
      timeoutMs: env.functionsTimeoutMs,
    },
    domains: {
      pending: Number(domainStats.rows[0]?.pending ?? 0),
      active: Number(domainStats.rows[0]?.active ?? 0),
      failed: Number(domainStats.rows[0]?.failed ?? 0),
      customHostnameAttempts: counters.customHostnameAttempts,
      customHostnameFailures: counters.customHostnameFailures,
    },
    cdn: {
      // Hit ratio needs Cloudflare GraphQL/analytics; local/stub baseline is N/A.
      hitRatio: null as number | null,
      hitRatioNote:
        "CDN hit ratio requires Cloudflare analytics; not available in local stub",
      purgeAttempts: counters.purgeAttempts,
      purgeFailures: counters.purgeFailures,
      stubMode: env.cloudflareStubMode,
    },
    caps: {
      buildsPerSitePerMinute: env.buildsPerSitePerMinute,
      retainDeploys: env.retainDeploys,
      functionsMaxConcurrency: env.functionsMaxConcurrency,
      functionsTimeoutMs: env.functionsTimeoutMs,
    },
  };
}
