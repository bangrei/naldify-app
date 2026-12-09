/**
 * Dry-run Cloudflare credentials: zone read + (optional) purge dry log.
 * Usage: pnpm exec tsx scripts/cloudflare-dry-run.ts
 * Exit 0 in stub mode or when zone probe succeeds; 1 on live auth failure.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

function loadDotEnv() {
  const p = path.resolve(process.cwd(), ".env");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadDotEnv();

const token = process.env.CLOUDFLARE_API_TOKEN?.trim() || "";
const zoneId = process.env.CLOUDFLARE_ZONE_ID?.trim() || "";
const stubForced = ["1", "true", "yes", "on"].includes(
  (process.env.CLOUDFLARE_STUB_MODE ?? "").toLowerCase(),
);

async function main() {
  if (!token || !zoneId || stubForced) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          stub: true,
          message:
            "No live credentials (or CLOUDFLARE_STUB_MODE) — skip Cloudflare API. Local origin still works.",
          requiredEnv: [
            "CLOUDFLARE_API_TOKEN",
            "CLOUDFLARE_ZONE_ID",
            "CLOUDFLARE_ACCOUNT_ID",
          ],
          permissionsHint: [
            "Zone: Zone:Read",
            "SSL and Certificates: Edit",
            "Cache Purge: Purge",
          ],
        },
        null,
        2,
      ),
    );
    return;
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${zoneId}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    },
  );
  const data = (await res.json()) as {
    success: boolean;
    errors?: { message: string }[];
    result?: { id: string; name?: string };
  };

  if (!res.ok || !data.success) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          stub: false,
          message:
            data.errors?.map((e) => e.message).join("; ") ?? res.statusText,
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        stub: false,
        zoneId: data.result?.id ?? zoneId,
        zoneName: data.result?.name ?? null,
        message:
          "Zone readable. Custom hostname create + tag purge will work with SSL Edit + Cache Purge on the token.",
        next: [
          "POST /v1/sites/:id/domains with a hostname",
          "CNAME that hostname to CDN_CNAME_TARGET",
          "POST /v1/domains/:id/refresh until active",
        ],
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
