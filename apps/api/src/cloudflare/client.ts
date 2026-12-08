import { env } from "../env.js";
import {
  recordCustomHostname,
  recordPurge,
} from "../observability/metrics.js";

export interface CustomHostnameResult {
  stub: boolean;
  hostname: string;
  status: "pending" | "active" | "failed";
  cloudflareId: string | null;
  sslStatus: string | null;
  message?: string;
}

export interface PurgeResult {
  stub: boolean;
  tags: string[];
  success: boolean;
  message?: string;
}

function cfConfigured(): boolean {
  return Boolean(
    env.cloudflareApiToken &&
      env.cloudflareZoneId &&
      !env.cloudflareStubMode,
  );
}

async function cfFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${env.cloudflareApiToken}`);
  headers.set("Content-Type", "application/json");
  return fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers,
  });
}

/** Create/ensure Cloudflare custom hostname + managed TLS (or stub). */
export async function ensureCustomHostname(
  hostname: string,
): Promise<CustomHostnameResult> {
  if (!cfConfigured()) {
    console.log("[cloudflare-stub] ensureCustomHostname", hostname);
    recordCustomHostname(true);
    return {
      stub: true,
      hostname,
      status: "pending",
      cloudflareId: `stub-${hostname}`,
      sslStatus: "pending_validation",
      message:
        "CLOUDFLARE_API_TOKEN / CLOUDFLARE_ZONE_ID missing or CLOUDFLARE_STUB_MODE=true — hostname recorded locally only",
    };
  }

  const res = await cfFetch(
    `/zones/${env.cloudflareZoneId}/custom_hostnames`,
    {
      method: "POST",
      body: JSON.stringify({
        hostname,
        ssl: { method: "http", type: "dv" },
      }),
    },
  );
  const data = (await res.json()) as {
    success: boolean;
    errors?: { message: string }[];
    result?: {
      id: string;
      status: string;
      ssl?: { status?: string };
    };
  };

  if (!res.ok || !data.success) {
    const msg = data.errors?.map((e) => e.message).join("; ") ?? res.statusText;
    // Idempotent: already exists
    if (msg.toLowerCase().includes("already exists") || res.status === 409) {
      recordCustomHostname(true);
      return {
        stub: false,
        hostname,
        status: "pending",
        cloudflareId: null,
        sslStatus: null,
        message: msg,
      };
    }
    recordCustomHostname(false);
    return {
      stub: false,
      hostname,
      status: "failed",
      cloudflareId: null,
      sslStatus: null,
      message: msg,
    };
  }

  recordCustomHostname(true);
  return {
    stub: false,
    hostname,
    status: data.result?.status === "active" ? "active" : "pending",
    cloudflareId: data.result?.id ?? null,
    sslStatus: data.result?.ssl?.status ?? null,
  };
}

/** Purge CDN by surrogate/cache tags: site:{id}, deploy:{id}. */
export async function purgeByTags(tags: string[]): Promise<PurgeResult> {
  if (!tags.length) {
    return { stub: true, tags, success: true, message: "no tags" };
  }

  if (!cfConfigured()) {
    console.log("[cloudflare-stub] purgeByTags", tags);
    recordPurge(true);
    return {
      stub: true,
      tags,
      success: true,
      message: "stub purge — set Cloudflare credentials for live Cache Purge API",
    };
  }

  const res = await cfFetch(`/zones/${env.cloudflareZoneId}/purge_cache`, {
    method: "POST",
    body: JSON.stringify({ tags }),
  });
  const data = (await res.json()) as {
    success: boolean;
    errors?: { message: string }[];
  };
  if (!res.ok || !data.success) {
    recordPurge(false);
    return {
      stub: false,
      tags,
      success: false,
      message: data.errors?.map((e) => e.message).join("; ") ?? res.statusText,
    };
  }
  recordPurge(true);
  return { stub: false, tags, success: true };
}

export function cloudflareStatus() {
  return {
    stubMode: env.cloudflareStubMode || !cfConfigured(),
    liveCredentials: Boolean(env.cloudflareApiToken && env.cloudflareZoneId),
    zoneIdConfigured: Boolean(env.cloudflareZoneId),
    requiredEnv: [
      "CLOUDFLARE_API_TOKEN",
      "CLOUDFLARE_ZONE_ID",
      "CLOUDFLARE_ACCOUNT_ID",
    ],
  };
}
