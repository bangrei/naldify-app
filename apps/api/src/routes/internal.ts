import { Hono } from "hono";
import type { WorkerJobReport } from "@naldify/shared";
import { env } from "../env.js";
import { createInstallationToken } from "../github/client.js";
import { applyWorkerReport } from "../services/worker-report.js";
import { appendLog } from "../logs/buffer.js";

export const internalRoutes = new Hono();

function authorizeWorker(c: { req: { header: (n: string) => string | undefined } }): boolean {
  const header = c.req.header("x-naldify-worker-secret");
  return Boolean(header && header === env.workerSharedSecret);
}

/** Worker status callback — updates build_jobs + deploys, optional activate + GC. */
internalRoutes.post("/v1/internal/jobs/:id/status", async (c) => {
  if (!authorizeWorker(c)) {
    return c.json({ error: "unauthorized" }, 401);
  }

  const jobId = c.req.param("id");
  const body = (await c.req.json().catch(() => null)) as WorkerJobReport | null;
  if (!body || body.jobId !== jobId) {
    return c.json({ error: "invalid_body" }, 400);
  }

  const result = await applyWorkerReport(body);
  if (!result.ok) {
    return c.json({ error: result.error }, 404);
  }
  return c.json(result);
});

/** Append a log line (worker → SSE buffer + optional fan-out later). */
internalRoutes.post("/v1/internal/deploys/:id/logs", async (c) => {
  if (!authorizeWorker(c)) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const body = (await c.req.json().catch(() => ({}))) as { line?: string };
  if (!body.line) return c.json({ error: "missing_line" }, 400);
  appendLog(c.req.param("id"), body.line);
  return c.json({ ok: true });
});

/**
 * Mint a GitHub App installation token for private-repo clones.
 * Workers call this instead of holding a long-lived PAT.
 */
internalRoutes.post("/v1/internal/github/installation-token", async (c) => {
  if (!authorizeWorker(c)) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    installationId?: number;
  };
  const installationId = Number(body.installationId ?? 0);
  if (!Number.isFinite(installationId) || installationId <= 0) {
    return c.json({ error: "missing_installation_id" }, 400);
  }
  try {
    const token = await createInstallationToken(installationId);
    return c.json(token);
  } catch (err) {
    return c.json(
      {
        error: "installation_token_failed",
        message: err instanceof Error ? err.message : String(err),
      },
      502,
    );
  }
});
