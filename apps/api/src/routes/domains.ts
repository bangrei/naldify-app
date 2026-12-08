import { Hono } from "hono";
import { env } from "../env.js";
import { ensureCustomHostname, cloudflareStatus } from "../cloudflare/client.js";
import { createDomain, listDomainsForSite } from "../repos/domains.js";
import { getSiteById } from "../repos/sites.js";
import { productionUrl } from "@naldify/shared";

export const domainsRoutes = new Hono();

domainsRoutes.get("/cloudflare/status", (c) => c.json(cloudflareStatus()));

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
    });
    return c.json(
      {
        domain,
        cloudflare: cf,
        instructions: {
          cname: hostname,
          target: env.cdnCnameTarget,
          note: "Point a CNAME to the CDN target, then wait for TLS/custom hostname to become active.",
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
