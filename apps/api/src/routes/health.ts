import { Hono } from "hono";
import { checkPostgres } from "../db.js";
import { checkRedis } from "../redis.js";

export const healthRoutes = new Hono();

healthRoutes.get("/health", async (c) => {
  const [postgres, redis] = await Promise.all([
    checkPostgres(),
    checkRedis(),
  ]);

  const ok = postgres === "ok" && redis === "ok";
  const body = {
    status: ok ? "ok" : "degraded",
    service: "naldify-api",
    checks: { postgres, redis },
    timestamp: new Date().toISOString(),
  };

  // Liveness always 200 so compose/orchestrators can hit a simple probe;
  // readiness-style detail is in the body.
  return c.json(body, 200);
});

healthRoutes.get("/ready", async (c) => {
  const [postgres, redis] = await Promise.all([
    checkPostgres(),
    checkRedis(),
  ]);
  const ok = postgres === "ok" && redis === "ok";
  return c.json(
    {
      status: ok ? "ready" : "not_ready",
      checks: { postgres, redis },
    },
    ok ? 200 : 503,
  );
});
