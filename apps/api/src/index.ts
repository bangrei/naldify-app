import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { env } from "./env.js";
import { healthRoutes } from "./routes/health.js";
import { sitesRoutes } from "./routes/sites.js";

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
app.route("/", sitesRoutes);

app.get("/", (c) =>
  c.json({
    name: "naldify-api",
    version: "0.0.1",
    docs: "See README — stubs for sites/deploys + Redis Streams enqueue",
  }),
);

app.notFound((c) => c.json({ error: "not_found" }, 404));

serve({ fetch: app.fetch, port: env.port, hostname: env.host }, (info) => {
  console.log(`naldify-api listening on http://${info.address}:${info.port}`);
});

export default app;
