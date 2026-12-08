import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { deployUrl, productionUrl } from "@naldify/shared";
import { purgeByTags } from "../cloudflare/client.js";
import { env } from "../env.js";
import { getLogs } from "../logs/buffer.js";
import { getBuildJobByDeploy } from "../repos/build-jobs.js";
import { activateDeploy, getDeployById } from "../repos/deploys.js";
import { getSiteById } from "../repos/sites.js";
import { gcOldDeploys } from "../services/gc.js";

export const deploysRoutes = new Hono();

deploysRoutes.get("/v1/deploys/:id", async (c) => {
  const deploy = await getDeployById(c.req.param("id"));
  if (!deploy) return c.json({ error: "deploy_not_found" }, 404);
  const job = await getBuildJobByDeploy(deploy.id);
  return c.json({ deploy, job });
});

/** Instant rollback / promote: pointer switch only; never mutates blobs. */
deploysRoutes.post("/v1/deploys/:id/activate", async (c) => {
  const deploy = await activateDeploy(c.req.param("id"));
  if (!deploy) return c.json({ error: "deploy_not_found" }, 404);
  const site = await getSiteById(deploy.siteId);
  const purge = await purgeByTags([
    `site:${deploy.siteId}`,
    `deploy:${deploy.id}`,
  ]);
  const gc = await gcOldDeploys(deploy.siteId);
  const urlConfig = { apexDomain: env.apexDomain, scheme: env.urlScheme };
  return c.json({
    deploy,
    activated: true,
    gc,
    purge,
    urls: site
      ? {
          production: productionUrl(site.slug, urlConfig),
          deploy: deployUrl(deploy.id, site.slug, urlConfig),
        }
      : null,
  });
});

/** SSE log tail stub — streams in-memory buffer, then heartbeats. */
deploysRoutes.get("/v1/deploys/:id/logs", async (c) => {
  const deployId = c.req.param("id");
  const deploy = await getDeployById(deployId);
  if (!deploy) return c.json({ error: "deploy_not_found" }, 404);

  return streamSSE(c, async (stream) => {
    let sent = 0;
    const flush = async () => {
      const lines = getLogs(deployId);
      for (; sent < lines.length; sent++) {
        const entry = lines[sent]!;
        await stream.writeSSE({
          event: "log",
          data: JSON.stringify(entry),
          id: String(sent),
        });
      }
    };

    await flush();
    await stream.writeSSE({
      event: "status",
      data: JSON.stringify({ deployId, status: deploy.status }),
    });

    // Poll buffer for a short window (stub). Real impl: Redis pub/sub / object store tail.
    const started = Date.now();
    while (Date.now() - started < 30_000) {
      await flush();
      await stream.writeSSE({
        event: "ping",
        data: JSON.stringify({ t: new Date().toISOString() }),
      });
      await stream.sleep(1000);
    }

    await stream.writeSSE({
      event: "end",
      data: JSON.stringify({ reason: "timeout" }),
    });
  });
});
