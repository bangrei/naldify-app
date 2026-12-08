import { Hono } from "hono";
import { collectMetrics } from "../observability/metrics.js";

export const metricsRoutes = new Hono();

/** Phase 5 observability baseline — JSON snapshot for dogfood / ops. */
metricsRoutes.get("/v1/metrics", async (c) => {
  const metrics = await collectMetrics();
  return c.json(metrics);
});

/** Prometheus-ish plaintext for scrapers that expect /metrics. */
metricsRoutes.get("/metrics", async (c) => {
  const m = await collectMetrics();
  const lines = [
    `# HELP naldify_deploys_ready Ready deploys`,
    `# TYPE naldify_deploys_ready gauge`,
    `naldify_deploys_ready ${m.deploys.ready}`,
    `# HELP naldify_deploys_failed Failed deploys`,
    `# TYPE naldify_deploys_failed gauge`,
    `naldify_deploys_failed ${m.deploys.failed}`,
    `# HELP naldify_queue_depth Redis stream length`,
    `# TYPE naldify_queue_depth gauge`,
    `naldify_queue_depth ${m.queue.depth}`,
    `# HELP naldify_function_invokes_total Function invocations`,
    `# TYPE naldify_function_invokes_total counter`,
    `naldify_function_invokes_total ${m.functions.invokes}`,
    `# HELP naldify_function_errors_total Function errors`,
    `# TYPE naldify_function_errors_total counter`,
    `naldify_function_errors_total ${m.functions.errors}`,
    `# HELP naldify_custom_hostname_failures_total Custom hostname failures`,
    `# TYPE naldify_custom_hostname_failures_total counter`,
    `naldify_custom_hostname_failures_total ${m.domains.customHostnameFailures}`,
  ];
  if (m.deploys.buildSuccessRate !== null) {
    lines.push(
      `# HELP naldify_build_success_rate Ready / (ready+failed)`,
      `# TYPE naldify_build_success_rate gauge`,
      `naldify_build_success_rate ${m.deploys.buildSuccessRate}`,
    );
  }
  if (m.deploys.avgReadyLatencyMs !== null) {
    lines.push(
      `# HELP naldify_deploy_ready_latency_ms Average ready latency`,
      `# TYPE naldify_deploy_ready_latency_ms gauge`,
      `naldify_deploy_ready_latency_ms ${m.deploys.avgReadyLatencyMs}`,
    );
  }
  return c.text(lines.join("\n") + "\n", 200, {
    "content-type": "text/plain; version=0.0.4",
  });
});
