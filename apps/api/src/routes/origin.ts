import { Hono, type Context } from "hono";
import {
  FUNCTIONS_ROUTE_PREFIX,
  parseNaldifyHost,
} from "@naldify/shared";
import {
  createArtifactStoreFromEnv,
  deployObjectKey,
} from "@naldify/storage";
import { env } from "../env.js";
import { invokeFunction } from "../functions/runtime.js";
import { pool } from "../db.js";
import { getDomainByHostname } from "../repos/domains.js";
import { mapDeploy, mapSite, type DeployRow, type SiteRow } from "../mappers.js";

export const originRoutes = new Hono();

/**
 * Origin serve:
 * - /origin/by-slug/:slug/...
 * - /origin/by-deploy/:deployId/...
 * - /origin/host/...  (uses Host header → production / deploy / custom domain)
 * Functions: any of the above with path /.naldify/functions/:name
 */
originRoutes.get("/origin/by-slug/:slug", (c) =>
  dispatch(c, { kind: "slug", slug: c.req.param("slug") }, ""),
);
originRoutes.all("/origin/by-slug/:slug/*", async (c) => {
  const slug = c.req.param("slug");
  const prefix = `/origin/by-slug/${slug}/`;
  const rest = c.req.path.startsWith(prefix)
    ? c.req.path.slice(prefix.length)
    : "";
  return dispatch(c, { kind: "slug", slug }, rest);
});

originRoutes.get("/origin/by-deploy/:deployId", (c) =>
  dispatch(c, { kind: "deploy", deployId: c.req.param("deployId") }, ""),
);
originRoutes.all("/origin/by-deploy/:deployId/*", async (c) => {
  const deployId = c.req.param("deployId");
  const prefix = `/origin/by-deploy/${deployId}/`;
  const rest = c.req.path.startsWith(prefix)
    ? c.req.path.slice(prefix.length)
    : "";
  return dispatch(c, { kind: "deploy", deployId }, rest);
});

originRoutes.all("/origin/host", (c) => dispatch(c, { kind: "host" }, ""));
originRoutes.all("/origin/host/*", async (c) => {
  const rest = c.req.path.replace(/^\/origin\/host\/?/, "");
  return dispatch(c, { kind: "host" }, rest);
});

type Target =
  | { kind: "slug"; slug: string }
  | { kind: "deploy"; deployId: string }
  | { kind: "host" };

async function dispatch(c: Context, target: Target, relativePath: string) {
  const resolved = await resolveDeploy(c, target);
  if ("error" in resolved) {
    return c.json(
      { error: resolved.error },
      resolved.status as 400 | 403 | 404 | 410,
    );
  }

  const pathPart = decodeURIComponent(relativePath.replace(/^\/+/, ""));

  if (
    pathPart === FUNCTIONS_ROUTE_PREFIX.slice(1) ||
    pathPart.startsWith(FUNCTIONS_ROUTE_PREFIX.slice(1) + "/")
  ) {
    // path like ".naldify/functions/hello"
    const name = pathPart
      .slice(FUNCTIONS_ROUTE_PREFIX.slice(1).length)
      .replace(/^\/+/, "")
      .split("/")[0];
    if (!name) {
      return c.json({ error: "missing_function_name" }, 400);
    }
    return handleFunction(c, resolved.siteId, resolved.deployId, name);
  }

  // Also accept /.naldify/functions when path was passed with leading form via host
  if (pathPart.startsWith(".naldify/functions/")) {
    const name = pathPart.slice(".naldify/functions/".length).split("/")[0];
    if (!name) return c.json({ error: "missing_function_name" }, 400);
    return handleFunction(c, resolved.siteId, resolved.deployId, name);
  }

  return serveStatic(c, resolved.siteId, resolved.deployId, pathPart);
}

async function resolveDeploy(
  c: Context,
  target: Target,
): Promise<
  | { siteId: string; deployId: string; siteSlug: string }
  | { error: string; status: number }
> {
  if (target.kind === "deploy") {
    const deployResult = await pool.query<DeployRow>(
      `SELECT * FROM deploys WHERE id = $1`,
      [target.deployId],
    );
    const row = deployResult.rows[0];
    if (!row) return { error: "deploy_not_found", status: 404 };
    const deploy = mapDeploy(row);
    if (deploy.status === "purged") return { error: "deploy_purged", status: 410 };
    const siteResult = await pool.query<SiteRow>(
      `SELECT * FROM sites WHERE id = $1`,
      [deploy.siteId],
    );
    const site = siteResult.rows[0] ? mapSite(siteResult.rows[0]) : null;
    return {
      siteId: deploy.siteId,
      deployId: deploy.id,
      siteSlug: site?.slug ?? "unknown",
    };
  }

  if (target.kind === "slug") {
    const siteResult = await pool.query<SiteRow>(
      `SELECT * FROM sites WHERE slug = $1`,
      [target.slug],
    );
    const row = siteResult.rows[0];
    if (!row) return { error: "site_not_found", status: 404 };
    const site = mapSite(row);
    if (!site.currentDeployId) return { error: "no_current_deploy", status: 404 };
    return {
      siteId: site.id,
      deployId: site.currentDeployId,
      siteSlug: site.slug,
    };
  }

  // Host-based
  const host = (c.req.header("x-forwarded-host") ?? c.req.header("host") ?? "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  if (!host) return { error: "missing_host", status: 400 };

  const parsed = parseNaldifyHost(host, env.apexDomain);
  if (parsed?.kind === "production") {
    return resolveDeploy(c, { kind: "slug", slug: parsed.siteSlug });
  }
  if (parsed?.kind === "deploy") {
    return resolveDeploy(c, { kind: "deploy", deployId: parsed.deployId });
  }

  const domain = await getDomainByHostname(host.split(":")[0] ?? host);
  if (!domain) return { error: "unknown_host", status: 404 };
  if (domain.status !== "active" && domain.status !== "pending") {
    // Allow pending in stub/local so MinIO origin still works without Cloudflare TLS
    if (!env.cloudflareStubMode) {
      return { error: "domain_not_active", status: 403 };
    }
  }
  const siteResult = await pool.query<SiteRow>(
    `SELECT * FROM sites WHERE id = $1`,
    [domain.siteId],
  );
  const site = siteResult.rows[0] ? mapSite(siteResult.rows[0]) : null;
  if (!site?.currentDeployId) return { error: "no_current_deploy", status: 404 };
  return {
    siteId: site.id,
    deployId: site.currentDeployId,
    siteSlug: site.slug,
  };
}

async function handleFunction(
  c: Context,
  siteId: string,
  deployId: string,
  name: string,
) {
  const body =
    c.req.method === "GET" || c.req.method === "HEAD"
      ? ""
      : await c.req.text();
  const reqHeaders: Record<string, string> = {};
  c.req.raw.headers.forEach((v, k) => {
    reqHeaders[k] = v;
  });

  const result = await invokeFunction({
    siteId,
    deployId,
    name,
    method: c.req.method,
    url: c.req.url,
    headers: reqHeaders,
    body,
  });

  const resHeaders: Record<string, string> = {
    ...result.headers,
    "x-naldify-deploy-id": deployId,
    "cache-control": "private, no-store",
    "surrogate-control": "no-store",
  };
  return new Response(result.body, {
    status: result.status,
    headers: resHeaders,
  });
}

async function serveStatic(
  c: Context,
  siteId: string,
  deployId: string,
  relativePath: string,
) {
  let filePath = relativePath;
  if (!filePath || filePath.endsWith("/")) {
    filePath = `${filePath}index.html`.replace(/^\/+/, "");
  }

  const store = createArtifactStoreFromEnv();
  const key = deployObjectKey(siteId, deployId, `files/${filePath}`);
  const obj = await store.getObject(key);
  if (!obj) {
    return c.json({ error: "not_found", path: filePath }, 404);
  }

  const isHtml = (obj.contentType ?? "").includes("text/html");
  return c.body(new Uint8Array(obj.body), 200, {
    "content-type": obj.contentType ?? "application/octet-stream",
    // Aggressive cache for static; HTML shorter; CDN uses surrogate keys for purge
    "cache-control": isHtml
      ? "public, max-age=60, must-revalidate"
      : "public, max-age=31536000, immutable",
    "surrogate-key": `site:${siteId} deploy:${deployId}`,
    "surrogate-control": "max-age=86400",
    "x-naldify-deploy-id": deployId,
  });
}
