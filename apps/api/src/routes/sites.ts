import { Hono } from "hono";
import { env } from "../env.js";
import {
  createSite,
  getSiteById,
  listSites,
} from "../repos/sites.js";
import { listDeploysForSite } from "../repos/deploys.js";
import {
  createDeployAndEnqueue,
  RateLimitError,
} from "../services/create-deploy.js";

export const sitesRoutes = new Hono();

sitesRoutes.get("/v1/sites", async (c) => {
  const sites = await listSites();
  return c.json({ sites });
});

sitesRoutes.get("/v1/sites/:id", async (c) => {
  const site = await getSiteById(c.req.param("id"));
  if (!site) return c.json({ error: "site_not_found" }, 404);
  return c.json({ site });
});

sitesRoutes.post("/v1/sites", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    slug?: string;
    repoFullName?: string;
    defaultBranch?: string;
    githubInstallationId?: number;
    accountId?: string;
  };

  const name = body.name?.trim() || "Untitled";
  const slug =
    body.slug?.trim() ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") ||
    `site-${Date.now()}`;

  try {
    const site = await createSite({
      accountId: body.accountId ?? env.defaultAccountId,
      name,
      slug,
      repoFullName: body.repoFullName ?? null,
      defaultBranch: body.defaultBranch ?? "main",
      githubInstallationId: body.githubInstallationId ?? null,
    });
    return c.json({ site }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("unique") || message.includes("duplicate")) {
      return c.json({ error: "site_conflict", message }, 409);
    }
    throw err;
  }
});

sitesRoutes.get("/v1/sites/:id/deploys", async (c) => {
  const site = await getSiteById(c.req.param("id"));
  if (!site) return c.json({ error: "site_not_found" }, 404);
  const deploys = await listDeploysForSite(site.id);
  return c.json({ deploys });
});

sitesRoutes.post("/v1/sites/:id/deploys", async (c) => {
  const site = await getSiteById(c.req.param("id"));
  if (!site) return c.json({ error: "site_not_found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    commitSha?: string;
    branch?: string;
    previewPr?: number;
  };

  try {
    const result = await createDeployAndEnqueue({
      site,
      commitSha: body.commitSha ?? null,
      branch: body.branch ?? site.defaultBranch,
      previewPr: body.previewPr ?? null,
    });
    return c.json(
      {
        deploy: result.deploy,
        job: {
          id: result.job.id,
          status: result.job.status,
          streamMessageId: result.streamMessageId,
          enqueueError: result.enqueueError,
        },
      },
      201,
    );
  } catch (err) {
    if (err instanceof RateLimitError) {
      return c.json({ error: "rate_limited", message: err.message }, 429);
    }
    throw err;
  }
});
