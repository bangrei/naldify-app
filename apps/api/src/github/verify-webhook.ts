import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../env.js";

export type VerifyResult =
  | { ok: true; mode: "verified" | "stub" }
  | { ok: false; reason: string };

export function verifyGithubSignature(
  rawBody: string,
  signatureHeader: string | undefined,
): VerifyResult {
  if (!env.githubWebhookSecret) {
    if (env.githubStubMode) {
      return { ok: true, mode: "stub" };
    }
    return { ok: false, reason: "webhook_secret_not_configured" };
  }

  if (!signatureHeader?.startsWith("sha256=")) {
    return { ok: false, reason: "missing_signature" };
  }

  const expected = createHmac("sha256", env.githubWebhookSecret)
    .update(rawBody)
    .digest("hex");
  const provided = signatureHeader.slice("sha256=".length);

  try {
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(provided, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, reason: "invalid_signature" };
    }
  } catch {
    return { ok: false, reason: "invalid_signature" };
  }

  return { ok: true, mode: "verified" };
}
