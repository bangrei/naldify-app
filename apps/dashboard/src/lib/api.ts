import type { Deploy, Domain, Site, BuildJob } from "@naldify/shared";
import { dashEnv } from "./env";

const API_URL = dashEnv.apiUrl;

async function api<T>(
  path: string,
  init?: RequestInit,
): Promise<{ data?: T; error?: string; status: number }> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    if (!res.ok) {
      const err =
        typeof json === "object" && json && "error" in json
          ? String((json as { error: string }).error)
          : `API ${res.status}`;
      return { error: err, status: res.status };
    }
    return { data: json as T, status: res.status };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "failed to reach API",
      status: 0,
    };
  }
}

export async function fetchSites(): Promise<{
  sites: Site[];
  error?: string;
}> {
  const res = await api<{ sites: Site[] }>("/v1/sites");
  return { sites: res.data?.sites ?? [], error: res.error };
}

export async function fetchSite(id: string): Promise<{
  site?: Site;
  error?: string;
}> {
  const res = await api<{ site: Site }>(`/v1/sites/${id}`);
  return { site: res.data?.site, error: res.error };
}

export async function createSite(input: {
  name: string;
  slug: string;
  repoFullName?: string;
  defaultBranch?: string;
}): Promise<{ site?: Site; error?: string }> {
  const res = await api<{ site: Site }>("/v1/sites", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return { site: res.data?.site, error: res.error };
}

export async function fetchDeploys(siteId: string): Promise<{
  deploys: Deploy[];
  error?: string;
}> {
  const res = await api<{ deploys: Deploy[] }>(`/v1/sites/${siteId}/deploys`);
  return { deploys: res.data?.deploys ?? [], error: res.error };
}

export async function createDeploy(
  siteId: string,
  input: { commitSha?: string; branch?: string },
): Promise<{
  deploy?: Deploy;
  job?: { id: string; status?: string; streamMessageId?: string | null };
  error?: string;
}> {
  const res = await api<{
    deploy: Deploy;
    job: { id: string; status?: string; streamMessageId?: string | null };
  }>(`/v1/sites/${siteId}/deploys`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return {
    deploy: res.data?.deploy,
    job: res.data?.job,
    error: res.error,
  };
}

export async function activateDeploy(deployId: string): Promise<{
  deploy?: Deploy;
  error?: string;
}> {
  const res = await api<{ deploy: Deploy }>(
    `/v1/deploys/${deployId}/activate`,
    { method: "POST" },
  );
  return { deploy: res.data?.deploy, error: res.error };
}

export async function fetchDeploy(deployId: string): Promise<{
  deploy?: Deploy;
  job?: BuildJob | null;
  error?: string;
}> {
  const res = await api<{ deploy: Deploy; job: BuildJob | null }>(
    `/v1/deploys/${deployId}`,
  );
  return {
    deploy: res.data?.deploy,
    job: res.data?.job,
    error: res.error,
  };
}

export async function fetchDomains(siteId: string): Promise<{
  domains: Domain[];
  cnameTarget?: string;
  productionUrl?: string;
  error?: string;
}> {
  const res = await api<{
    domains: Domain[];
    cnameTarget?: string;
    productionUrl?: string;
  }>(`/v1/sites/${siteId}/domains`);
  return {
    domains: res.data?.domains ?? [],
    cnameTarget: res.data?.cnameTarget,
    productionUrl: res.data?.productionUrl,
    error: res.error,
  };
}

export async function attachDomain(
  siteId: string,
  hostname: string,
): Promise<{ domain?: Domain; error?: string; instructions?: unknown }> {
  const res = await api<{
    domain: Domain;
    instructions?: unknown;
  }>(`/v1/sites/${siteId}/domains`, {
    method: "POST",
    body: JSON.stringify({ hostname }),
  });
  return {
    domain: res.data?.domain,
    instructions: res.data?.instructions,
    error: res.error,
  };
}

export function apiBaseUrl(): string {
  return API_URL;
}

export function deployLogsUrl(deployId: string): string {
  return `${API_URL}/v1/deploys/${deployId}/logs`;
}

export function originUrl(slug: string): string {
  return `${API_URL}/origin/by-slug/${slug}`;
}
