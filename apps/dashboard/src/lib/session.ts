import { cookies } from "next/headers";
import { dashEnv } from "./env";
import { signPayload, verifySignedToken } from "./session-crypto";

export interface SessionUser {
  login: string;
  name: string;
  avatarUrl?: string;
  mode: "oauth" | "stub";
}

export async function encodeSession(user: SessionUser): Promise<string> {
  const body = Buffer.from(JSON.stringify(user), "utf8").toString("base64url");
  const sig = await signPayload(body);
  return `${body}.${sig}`;
}

export async function decodeSession(
  token: string | undefined,
): Promise<SessionUser | null> {
  const body = await verifySignedToken(token);
  if (!body) return null;
  try {
    return JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as SessionUser;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  return decodeSession(jar.get(dashEnv.cookieName)?.value);
}

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) {
    throw new Error("unauthorized");
  }
  return session;
}

export function sessionCookieOptions(maxAge = 60 * 60 * 24 * 7) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge,
  };
}
