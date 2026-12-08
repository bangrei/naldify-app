import { Redis } from "ioredis";
import type { BuildJobMessage } from "@naldify/shared";
import { env } from "./env.js";
import { runBuildJob } from "./pipeline.js";

const redis = new Redis(env.redisUrl, {
  maxRetriesPerRequest: null,
});

redis.on("error", (err: Error) => {
  console.error("redis error", err.message);
});

async function ensureGroup(): Promise<void> {
  try {
    await redis.xgroup(
      "CREATE",
      env.buildJobsStream,
      env.buildJobsGroup,
      "0",
      "MKSTREAM",
    );
    console.log(
      `created consumer group ${env.buildJobsGroup} on ${env.buildJobsStream}`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes("BUSYGROUP")) throw err;
  }
}

function fieldsToJob(fields: string[]): BuildJobMessage {
  const map = new Map<string, string>();
  for (let i = 0; i < fields.length; i += 2) {
    map.set(fields[i]!, fields[i + 1] ?? "");
  }
  return {
    jobId: map.get("jobId") ?? "",
    deployId: map.get("deployId") ?? "",
    siteId: map.get("siteId") ?? "",
    repoFullName: map.get("repoFullName") || null,
    commitSha: map.get("commitSha") || null,
    branch: map.get("branch") || null,
    enqueuedAt: map.get("enqueuedAt") ?? new Date().toISOString(),
  };
}

let active = 0;
const maxSlots = Number(process.env.WORKER_SLOTS ?? 1);

async function claimOnce(): Promise<boolean> {
  if (active >= maxSlots) return false;

  const result = (await redis.xreadgroup(
    "GROUP",
    env.buildJobsGroup,
    env.workerId,
    "COUNT",
    1,
    "BLOCK",
    env.pollBlockMs,
    "STREAMS",
    env.buildJobsStream,
    ">",
  )) as [string, [string, string[]][]][] | null;

  if (!result || result.length === 0) return false;

  for (const [, messages] of result) {
    for (const [messageId, fields] of messages) {
      const job = fieldsToJob(fields);
      active += 1;
      try {
        await runBuildJob(job, env.workerId);
        await redis.xack(env.buildJobsStream, env.buildJobsGroup, messageId);
        console.log(`[${env.workerId}] acked ${messageId}`);
      } catch (err) {
        console.error(`[${env.workerId}] job failed`, err);
        // Leave pending for idle reclaim; still ACK after terminal report to avoid poison loops in MVP
        await redis.xack(env.buildJobsStream, env.buildJobsGroup, messageId);
      } finally {
        active -= 1;
      }
    }
  }
  return true;
}

async function main(): Promise<void> {
  console.log(
    `naldify-worker ${env.workerId} starting; stream=${env.buildJobsStream} group=${env.buildJobsGroup}`,
  );
  console.log(
    `buildMode=${env.buildMode} effective=${env.effectiveBuildMode} dockerAvailable=${env.dockerAvailable}`,
  );
  await ensureGroup();

  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      await claimOnce();
    } catch (err) {
      console.error("poll error", err);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
