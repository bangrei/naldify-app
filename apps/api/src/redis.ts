import { Redis } from "ioredis";
import { env } from "./env.js";

export const redis = new Redis(env.redisUrl, {
  maxRetriesPerRequest: 1,
  enableReadyCheck: true,
  lazyConnect: true,
  retryStrategy: () => null,
});

// Avoid unhandled error spam when Redis is down (compose not running).
redis.on("error", () => {
  /* checked via checkRedis / ensureRedis */
});

let connectPromise: Promise<void> | null = null;

export async function ensureRedis(): Promise<Redis> {
  if (redis.status === "ready") return redis;
  if (!connectPromise) {
    connectPromise = redis.connect().catch((err: unknown) => {
      connectPromise = null;
      throw err;
    });
  }
  await connectPromise;
  return redis;
}

export async function checkRedis(): Promise<"ok" | "error"> {
  try {
    const client = await ensureRedis();
    const pong = await client.ping();
    return pong === "PONG" ? "ok" : "error";
  } catch {
    return "error";
  }
}
