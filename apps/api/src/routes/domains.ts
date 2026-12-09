import { Hono } from "hono";
import { productionUrl } from "@naldify/shared";
import { env } from "../env.js";
import {
  ensureCustomHostname,
  cloudflareStatus,
  refreshCustomHostname,
  probeCloudflare,
} from "../cloudflare/client.js";
import {
  createDomain,
  getDomainById,
  listDomainsForSite,
  updateDomain,
} from "../repos/domains.js";
import { getSiteById } from "../repos/sites.js";

export const domainsRoutes = new Hono();

domainsRoutes.get("/cloudflare/status", (c) => c.json(cloudflareStatus()));

domainsRoutes.get("/cloudflare/probe", async (c) => {
  const probe = await probeCloudflare();
  return c.json({ ...cloudflareStatus(), probe });
});

domainsRoutes.get("/v1/sites/:id/domains", async (c) => {
  const site = await getSiteById(c.req.param("id"));
  if (!site) return c.json({ error: "site_not_found" }, 404);
  const domains = await listDomainsForSite(site.id);
  return c.json({
    domains,
    cnameTarget: env.cdnCnameTarget,
    productionUrl: productionUrl(site.slug, {
      apexDomain: env.apexDomain,
      scheme: env.urlScheme,
    }),
  });
});

domainsRoutes.post("/v1/sites/:id/domains", async (c) => {
  const site = await getSiteById(c.req.param("id"));
  if (!site) return c.json({ error: "site_not_found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as { hostname?: string };
  const hostname = body.hostname?.trim().toLowerCase();
  if (!hostname || !hostname.includes(".")) {
    return c.json({ error: "invalid_hostname" }, 400);
  }

  try {
    const cf = await ensureCustomHostname(hostname);
    const domain = await createDomain({
      siteId: site.id,
      hostname,
      status: cf.status === "active" ? "active" : "pending",
      cloudflareHostnameId: cf.cloudflareId,
      sslStatus: cf.sslStatus,
    });
    return c.json(
      {
        domain,
        cloudflare: cf,
        instructions: {
          cname: hostname,
          target: env.cdnCnameTarget,
          note: "Point a CNAME to the CDN target, then wait for TLS/custom hostname to become active. Call POST /v1/domains/:id/refresh to sync status.",
        },
      },
      201,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("unique") || message.includes("duplicate")) {
      return c.json({ error: "hostname_taken", message }, 409);
    }
    throw err;
  }
});

/** Sync custom hostname + TLS status from Cloudflare into local domains row. */
domainsRoutes.post("/v1/domains/:id/refresh", async (c) => {
  const domain = await getDomainById(c.req.param("id"));
  if (!domain) return c.json({ error: "domain_not_found" }, 404);

  const cf = await refreshCustomHostname({
    hostname: domain.hostname,
    cloudflareId: domain.cloudflareHostnameId,
  });

  const updated =
    (await updateDomain(domain.id, {
      status: cf.status === "active" ? "active" : cf.status === "failed" ? "failed" : "pending",
      cloudflareHostnameId: cf.cloudflareId,
      sslStatus: cf.sslStatus,
    })) ?? domain;

  return c.json({ domain: updated, cloudflare: cf });
});
