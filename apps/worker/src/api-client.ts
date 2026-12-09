import type { WorkerJobReport } from "@naldify/shared";
import { env } from "./env.js";

async function workerFetch(
  path: string,
  init: RequestInit,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("x-naldify-worker-secret", env.workerSharedSecret);
  if (!headers.has("content-type") && init.body) {
    headers.set("content-type", "application/json");
  }
  return fetch(`${env.apiBaseUrl}${path}`, { ...init, headers });
}

export async function reportJob(report: WorkerJobReport): Promise<void> {
  const res = await workerFetch(`/v1/internal/jobs/${report.jobId}/status`, {
    method: "POST",
    body: JSON.stringify(report),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`report_failed: ${res.status} ${text}`);
  }
}

export async function appendRemoteLog(
  deployId: string,
  line: string,
): Promise<void> {
  try {
    await workerFetch(`/v1/internal/deploys/${deployId}/logs`, {
      method: "POST",
      body: JSON.stringify({ line }),
    });
  } catch (err) {
    console.warn("appendRemoteLog failed", err);
  }
}

/** Ask the API to mint a short-lived GitHub App installation token. */
export async function fetchInstallationToken(
  installationId: number,
): Promise<{ token: string; stub: boolean } | null> {
  try {
    const res = await workerFetch(`/v1/internal/github/installation-token`, {
      method: "POST",
      body: JSON.stringify({ installationId }),
    });
    if (!res.ok) {
      const text = await res.text();
      console.warn("installation token failed", res.status, text);
      return null;
    }
    const data = (await res.json()) as { token: string; stub?: boolean };
    if (!data.token || data.token === "stub-installation-token") {
      return { token: data.token, stub: true };
    }
    return { token: data.token, stub: Boolean(data.stub) };
  } catch (err) {
    console.warn("fetchInstallationToken failed", err);
    return null;
  }
}
