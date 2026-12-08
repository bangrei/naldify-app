import { Hono } from "hono";
import { verifyGithubSignature } from "../github/verify-webhook.js";
import {
  handleInstallationEvent,
  handlePullRequestEvent,
  handlePushEvent,
} from "../github/webhook-handlers.js";
import { RateLimitError } from "../services/create-deploy.js";

export const webhookRoutes = new Hono();

webhookRoutes.post("/webhooks/github", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-hub-signature-256");
  const event = c.req.header("x-github-event") ?? "";
  const delivery = c.req.header("x-github-delivery") ?? "";

  const verified = verifyGithubSignature(rawBody, signature);
  if (!verified.ok) {
    return c.json({ error: "unauthorized", reason: verified.reason }, 401);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  try {
    let result: { handled: boolean; reason?: string; deployId?: string } = {
      handled: false,
      reason: "unhandled_event",
    };

    if (event === "push") {
      result = await handlePushEvent(
        payload as Parameters<typeof handlePushEvent>[0],
      );
    } else if (event === "pull_request") {
      result = await handlePullRequestEvent(
        payload as Parameters<typeof handlePullRequestEvent>[0],
      );
    } else if (event === "installation" || event === "installation_repositories") {
      result = await handleInstallationEvent(
        payload as Parameters<typeof handleInstallationEvent>[0],
      );
    } else if (event === "ping") {
      result = { handled: true, reason: "pong" };
    }

    return c.json({
      ok: true,
      event,
      delivery,
      verifyMode: verified.mode,
      ...result,
    });
  } catch (err) {
    if (err instanceof RateLimitError) {
      return c.json({ error: "rate_limited", message: err.message }, 429);
    }
    console.error("webhook handler error", err);
    return c.json(
      {
        error: "handler_failed",
        message: err instanceof Error ? err.message : String(err),
      },
      500,
    );
  }
});
