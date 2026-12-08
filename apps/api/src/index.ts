import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { env } from "./env.js";
import { deploysRoutes } from "./routes/deploys.js";
import { domainsRoutes } from "./routes/domains.js";
import { githubAppRoutes } from "./routes/github-app.js";
import { healthRoutes } from "./routes/health.js";
import { internalRoutes } from "./routes/internal.js";
import { metricsRoutes } from "./routes/metrics.js";
import { originRoutes } from "./routes/origin.js";
import { sitesRoutes } from "./routes/sites.js";
import { webhookRoutes } from "./routes/webhooks.js";

const app = new Hono();

app.use("*", logger());
app.use(
  "*",
  cors({
    origin: ["http://localhost:3000", "http://127.0.0.1:3000"],
    credentials: true,
  }),
);

app.route("/", healthRoutes);
app.route("/", metricsRoutes);
app.route("/", sitesRoutes);
app.route("/", deploysRoutes);
app.route("/", domainsRoutes);
app.route("/", webhookRoutes);
app.route("/", githubAppRoutes);
app.route("/", internalRoutes);
app.route("/", originRoutes);

app.get("/", (c) =>
  c.json({
    name: "naldify-api",
    version: "0.5.0",
    phase: 5,
    githubStubMode: env.githubStubMode,
    cloudflareStubMode: env.cloudflareStubMode,
    apexDomain: env.apexDomain,
    docs: "Phase 5 dogfood: metrics, functions, CDN stubs, atomic publish",
  }),
);

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error", message: err.message }, 500);
});

app.notFound((c) => c.json({ error: "not_found" }, 404));

serve({ fetch: app.fetch, port: env.port, hostname: env.host }, (info) => {
  console.log(`naldify-api listening on http://${info.address}:${info.port}`);
  console.log(
    `github stub=${env.githubStubMode} cloudflare stub=${env.cloudflareStubMode} functionsDocker=${env.functionsUseDocker}`,
  );
});

export default app;
