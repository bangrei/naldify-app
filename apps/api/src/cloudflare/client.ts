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

function mapCfStatus(
  status: string | undefined,
  sslStatus: string | undefined,
): "pending" | "active" | "failed" {
  if (status === "active" && sslStatus === "active") return "active";
  if (status === "moved" || status === "deleted") return "failed";
  if (
    sslStatus === "expired" ||
    sslStatus === "initializing_timed_out" ||
    sslStatus === "validation_timed_out"
  ) {
    return "failed";
  }
  return "pending";
}

interface CfHostnamePayload {
  success: boolean;
  errors?: { message: string; code?: number }[];
  result?: {
    id: string;
    hostname?: string;
    status: string;
    ssl?: { status?: string };
  };
  result_info?: { count?: number };
}

async function findCustomHostnameByName(
  hostname: string,
): Promise<CustomHostnameResult | null> {
  const res = await cfFetch(
    `/zones/${env.cloudflareZoneId}/custom_hostnames?hostname=${encodeURIComponent(hostname)}`,
  );
  const data = (await res.json()) as {
    success: boolean;
    result?: {
      id: string;
      hostname?: string;
      status: string;
      ssl?: { status?: string };
    }[];
  };
  const row = data.result?.[0];
  if (!res.ok || !data.success || !row) return null;
  return {
    stub: false,
    hostname,
    status: mapCfStatus(row.status, row.ssl?.status),
    cloudflareId: row.id,
    sslStatus: row.ssl?.status ?? null,
    message: "existing custom hostname",
  };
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
  const data = (await res.json()) as CfHostnamePayload;

  if (!res.ok || !data.success) {
    const msg = data.errors?.map((e) => e.message).join("; ") ?? res.statusText;
    // Idempotent: already exists → look up existing record
    if (
      msg.toLowerCase().includes("already exists") ||
      res.status === 409 ||
      data.errors?.some((e) => e.code === 1406)
    ) {
      const existing = await findCustomHostnameByName(hostname);
      if (existing) {
        recordCustomHostname(true);
        return existing;
      }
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
    status: mapCfStatus(data.result?.status, data.result?.ssl?.status),
    cloudflareId: data.result?.id ?? null,
    sslStatus: data.result?.ssl?.status ?? null,
  };
}

/** Refresh TLS / custom hostname status from Cloudflare (or stub). */
export async function refreshCustomHostname(input: {
  hostname: string;
  cloudflareId?: string | null;
}): Promise<CustomHostnameResult> {
  if (!cfConfigured()) {
    console.log("[cloudflare-stub] refreshCustomHostname", input.hostname);
    return {
      stub: true,
      hostname: input.hostname,
      status: "pending",
      cloudflareId: input.cloudflareId ?? `stub-${input.hostname}`,
      sslStatus: "pending_validation",
      message: "stub refresh — set Cloudflare credentials for live TLS status",
    };
  }

  if (input.cloudflareId && !input.cloudflareId.startsWith("stub-")) {
    const res = await cfFetch(
      `/zones/${env.cloudflareZoneId}/custom_hostnames/${input.cloudflareId}`,
    );
    const data = (await res.json()) as CfHostnamePayload;
    if (res.ok && data.success && data.result) {
      return {
        stub: false,
        hostname: input.hostname,
        status: mapCfStatus(data.result.status, data.result.ssl?.status),
        cloudflareId: data.result.id,
        sslStatus: data.result.ssl?.status ?? null,
      };
    }
  }

  const found = await findCustomHostnameByName(input.hostname);
  if (found) return found;

  return {
    stub: false,
    hostname: input.hostname,
    status: "failed",
    cloudflareId: input.cloudflareId ?? null,
    sslStatus: null,
    message: "custom hostname not found in Cloudflare zone",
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

/** Dry-run / connectivity probe used by scripts and status endpoints. */
export async function probeCloudflare(): Promise<{
  stub: boolean;
  ok: boolean;
  zoneId: string | null;
  message: string;
  permissionsHint: string[];
}> {
  if (!cfConfigured()) {
    return {
      stub: true,
      ok: true,
      zoneId: env.cloudflareZoneId || null,
      message: "stub mode — no live Cloudflare call",
      permissionsHint: [
        "Zone: Zone:Read",
        "SSL and Certificates: Edit (custom hostnames)",
        "Cache Purge: Purge",
      ],
    };
  }

  const res = await cfFetch(`/zones/${env.cloudflareZoneId}`);
  const data = (await res.json()) as {
    success: boolean;
    errors?: { message: string }[];
    result?: { id: string; name?: string };
  };
  if (!res.ok || !data.success) {
    return {
      stub: false,
      ok: false,
      zoneId: env.cloudflareZoneId,
      message: data.errors?.map((e) => e.message).join("; ") ?? res.statusText,
      permissionsHint: [
        "Zone: Zone:Read",
        "SSL and Certificates: Edit (custom hostnames)",
        "Cache Purge: Purge",
      ],
    };
  }
  return {
    stub: false,
    ok: true,
    zoneId: data.result?.id ?? env.cloudflareZoneId,
    message: `zone ok${data.result?.name ? `: ${data.result.name}` : ""}`,
    permissionsHint: [
      "Zone: Zone:Read",
      "SSL and Certificates: Edit (custom hostnames)",
      "Cache Purge: Purge",
    ],
  };
}

export function cloudflareStatus() {
  return {
    stubMode: env.cloudflareStubMode || !cfConfigured(),
    liveCredentials: Boolean(env.cloudflareApiToken && env.cloudflareZoneId),
    zoneIdConfigured: Boolean(env.cloudflareZoneId),
    accountIdConfigured: Boolean(env.cloudflareAccountId),
    cnameTarget: env.cdnCnameTarget,
    apexDomain: env.apexDomain,
    requiredEnv: [
      "CLOUDFLARE_API_TOKEN",
      "CLOUDFLARE_ZONE_ID",
      "CLOUDFLARE_ACCOUNT_ID",
    ],
  };
}
