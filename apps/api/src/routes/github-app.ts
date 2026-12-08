import { Hono } from "hono";
import { env } from "../env.js";
import { githubAppInstallUrl } from "../github/client.js";
import {
  listInstallations,
  upsertInstallation,
} from "../repos/installations.js";

export const githubAppRoutes = new Hono();

githubAppRoutes.get("/github/app/status", (c) => {
  return c.json({
    stubMode: env.githubStubMode,
    liveCredentials: env.githubLive,
    appSlugConfigured: Boolean(env.githubAppSlug),
    webhookSecretConfigured: Boolean(env.githubWebhookSecret),
    requiredEnv: [
      "GITHUB_APP_ID",
      "GITHUB_APP_PRIVATE_KEY",
      "GITHUB_WEBHOOK_SECRET",
      "GITHUB_APP_SLUG",
      "GITHUB_CLIENT_ID",
      "GITHUB_CLIENT_SECRET",
    ],
  });
});

/** Start GitHub App install — redirects when slug is set, else stub JSON/HTML. */
githubAppRoutes.get("/github/app/install", (c) => {
  const state = c.req.query("state") ?? env.defaultAccountId;
  const url = githubAppInstallUrl(state);

  if (url) {
    return c.redirect(url, 302);
  }

  if (c.req.query("format") === "json" || env.githubStubMode) {
    return c.json({
      stub: true,
      message:
        "Set GITHUB_APP_SLUG to enable redirect to GitHub App install. In stub mode, POST /github/app/callback with installation_id.",
      callback: `${env.publicBaseUrl}/github/app/callback`,
      example: {
        installation_id: 12345678,
        setup_action: "install",
        state,
      },
    });
  }

  return c.html(`<!doctype html>
<html><body style="font-family:system-ui;padding:2rem">
  <h1>GitHub App install</h1>
  <p>Configure <code>GITHUB_APP_SLUG</code> to redirect to the real install URL.</p>
  <p>Stub callback: <code>POST /github/app/callback</code> with <code>installation_id</code>.</p>
</body></html>`);
});

/**
 * Install callback — GitHub redirects here with installation_id.
 * Also accepts POST JSON for local/stub flows without a live App.
 */
githubAppRoutes.get("/github/app/callback", async (c) => {
  const installationId = Number(c.req.query("installation_id"));
  const setupAction = c.req.query("setup_action") ?? "install";
  const state = c.req.query("state") ?? env.defaultAccountId;

  if (!Number.isFinite(installationId) || installationId <= 0) {
    return c.json({ error: "missing_installation_id" }, 400);
  }

  const installation = await upsertInstallation({
    accountId: state,
    installationId,
    accountLogin: env.githubStubMode ? "stub-user" : null,
    accountType: env.githubStubMode ? "User" : null,
  });

  return c.json({
    ok: true,
    setupAction,
    stubMode: env.githubStubMode,
    installation,
  });
});

githubAppRoutes.post("/github/app/callback", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    installation_id?: number;
    installationId?: number;
    account_login?: string;
    account_type?: string;
    accountId?: string;
  };
  const installationId = Number(
    body.installation_id ?? body.installationId ?? 0,
  );
  if (!Number.isFinite(installationId) || installationId <= 0) {
    return c.json({ error: "missing_installation_id" }, 400);
  }

  const installation = await upsertInstallation({
    accountId: body.accountId ?? env.defaultAccountId,
    installationId,
    accountLogin: body.account_login ?? (env.githubStubMode ? "stub-user" : null),
    accountType: body.account_type ?? (env.githubStubMode ? "User" : null),
  });

  return c.json({ ok: true, stubMode: env.githubStubMode, installation }, 201);
});

githubAppRoutes.get("/v1/github/installations", async (c) => {
  const accountId = c.req.query("accountId") ?? env.defaultAccountId;
  const installations = await listInstallations(accountId);
  return c.json({ installations, stubMode: env.githubStubMode });
});
