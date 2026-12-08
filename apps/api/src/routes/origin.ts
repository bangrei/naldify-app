import { Hono, type Context } from "hono";
import {
  createArtifactStoreFromEnv,
  deployObjectKey,
} from "@naldify/storage";
import { pool } from "../db.js";
import { mapDeploy, mapSite, type DeployRow, type SiteRow } from "../mappers.js";

export const originRoutes = new Hono();

/**
 * Minimal origin for atomic publish verification:
 * - GET /origin/by-slug/:slug/... → site.current_deploy_id
 * - GET /origin/by-deploy/:deployId/... → immutable deploy tree
 */
originRoutes.get("/origin/by-slug/:slug", (c) => serveBySlug(c, "index.html"));
originRoutes.get("/origin/by-slug/:slug/*", (c) => {
  const slug = c.req.param("slug");
  const prefix = `/origin/by-slug/${slug}/`;
  const rest = c.req.path.startsWith(prefix)
    ? c.req.path.slice(prefix.length)
    : "index.html";
  return serveBySlug(c, rest || "index.html");
});

originRoutes.get("/origin/by-deploy/:deployId", (c) =>
  serveByDeploy(c, c.req.param("deployId"), "index.html"),
);
originRoutes.get("/origin/by-deploy/:deployId/*", (c) => {
  const deployId = c.req.param("deployId");
  const prefix = `/origin/by-deploy/${deployId}/`;
  const rest = c.req.path.startsWith(prefix)
    ? c.req.path.slice(prefix.length)
    : "index.html";
  return serveByDeploy(c, deployId, rest || "index.html");
});

async function serveBySlug(c: Context, relativePath: string) {
  const slug = c.req.param("slug");
  const siteResult = await pool.query<SiteRow>(
    `SELECT * FROM sites WHERE slug = $1`,
    [slug],
  );
  const row = siteResult.rows[0];
  if (!row) return c.json({ error: "site_not_found" }, 404);
  const site = mapSite(row);
  if (!site.currentDeployId) {
    return c.json({ error: "no_current_deploy" }, 404);
  }
  return serveByDeploy(c, site.currentDeployId, relativePath);
}

async function serveByDeploy(
  c: Context,
  deployId: string,
  relativePath: string,
) {
  const deployResult = await pool.query<DeployRow>(
    `SELECT * FROM deploys WHERE id = $1`,
    [deployId],
  );
  const row = deployResult.rows[0];
  if (!row) return c.json({ error: "deploy_not_found" }, 404);
  const deploy = mapDeploy(row);
  if (deploy.status === "purged") {
    return c.json({ error: "deploy_purged" }, 410);
  }

  let filePath = relativePath.replace(/^\/+/, "");
  if (!filePath || filePath.endsWith("/")) {
    filePath = `${filePath}index.html`.replace(/^\/+/, "");
  }

  const store = createArtifactStoreFromEnv();
  const key = deployObjectKey(deploy.siteId, deploy.id, `files/${filePath}`);
  const obj = await store.getObject(key);
  if (!obj) {
    return c.json({ error: "not_found", path: filePath }, 404);
  }
  return c.body(new Uint8Array(obj.body), 200, {
    "content-type": obj.contentType ?? "application/octet-stream",
    "cache-control": "public, max-age=60",
    "x-naldify-deploy-id": deploy.id,
  });
}
