import { Hono } from "hono";
import type { Deploy, Site } from "@naldify/shared";
import { enqueueBuildJob } from "../queue.js";

/** In-memory stubs until Postgres-backed CRUD lands. */
const stubSites: Site[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    accountId: "00000000-0000-4000-8000-000000000001",
    name: "Demo Site",
    slug: "demo",
    repoFullName: "bangrei/naldify-demo",
    defaultBranch: "main",
    githubInstallationId: null,
    currentDeployId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

const stubDeploys = new Map<string, Deploy[]>();

export const sitesRoutes = new Hono();

sitesRoutes.get("/v1/sites", (c) => {
  return c.json({ sites: stubSites });
});

sitesRoutes.get("/v1/sites/:id", (c) => {
  const site = stubSites.find((s) => s.id === c.req.param("id"));
  if (!site) return c.json({ error: "site_not_found" }, 404);
  return c.json({ site });
});

sitesRoutes.post("/v1/sites", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    name?: string;
    slug?: string;
    repoFullName?: string;
  };
  const now = new Date().toISOString();
  const site: Site = {
    id: crypto.randomUUID(),
    accountId: "00000000-0000-4000-8000-000000000001",
    name: body.name ?? "Untitled",
    slug: body.slug ?? `site-${Date.now()}`,
    repoFullName: body.repoFullName ?? null,
    defaultBranch: "main",
    githubInstallationId: null,
    currentDeployId: null,
    createdAt: now,
    updatedAt: now,
  };
  stubSites.push(site);
  return c.json({ site }, 201);
});

sitesRoutes.get("/v1/sites/:id/deploys", (c) => {
  const site = stubSites.find((s) => s.id === c.req.param("id"));
  if (!site) return c.json({ error: "site_not_found" }, 404);
  return c.json({ deploys: stubDeploys.get(site.id) ?? [] });
});

sitesRoutes.post("/v1/sites/:id/deploys", async (c) => {
  const site = stubSites.find((s) => s.id === c.req.param("id"));
  if (!site) return c.json({ error: "site_not_found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as {
    commitSha?: string;
    branch?: string;
  };

  const now = new Date().toISOString();
  const deploy: Deploy = {
    id: crypto.randomUUID(),
    siteId: site.id,
    commitSha: body.commitSha ?? "0000000",
    branch: body.branch ?? site.defaultBranch,
    status: "queued",
    publishPath: null,
    isCurrent: false,
    previewPr: null,
    artifactKey: null,
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
    finishedAt: null,
  };

  const list = stubDeploys.get(site.id) ?? [];
  list.unshift(deploy);
  stubDeploys.set(site.id, list);

  const jobId = crypto.randomUUID();
  let streamMessageId: string | null = null;
  let enqueueError: string | null = null;

  try {
    streamMessageId = await enqueueBuildJob({
      jobId,
      deployId: deploy.id,
      siteId: site.id,
      repoFullName: site.repoFullName,
      commitSha: deploy.commitSha,
      branch: deploy.branch,
      enqueuedAt: now,
    });
  } catch (err) {
    enqueueError = err instanceof Error ? err.message : String(err);
  }

  return c.json(
    {
      deploy,
      job: {
        id: jobId,
        streamMessageId,
        enqueueError,
      },
    },
    201,
  );
});

sitesRoutes.post("/v1/deploys/:id/activate", (c) => {
  // Stub: find deploy across sites and flip is_current flags in memory.
  const deployId = c.req.param("id");
  for (const [siteId, deploys] of stubDeploys) {
    const target = deploys.find((d) => d.id === deployId);
    if (!target) continue;
    for (const d of deploys) {
      d.isCurrent = d.id === deployId;
      d.updatedAt = new Date().toISOString();
    }
    const site = stubSites.find((s) => s.id === siteId);
    if (site) {
      site.currentDeployId = deployId;
      site.updatedAt = new Date().toISOString();
    }
    return c.json({ deploy: target, activated: true });
  }
  return c.json({ error: "deploy_not_found" }, 404);
});
