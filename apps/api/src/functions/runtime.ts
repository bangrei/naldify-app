import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { createArtifactStoreFromEnv, deployObjectKey } from "@naldify/storage";
import { env } from "../env.js";
import { recordFunctionInvoke } from "../observability/metrics.js";

export interface FunctionInvokeResult {
  status: number;
  headers: Record<string, string>;
  body: string;
  coldStart: boolean;
  durationMs: number;
  stubContainer: boolean;
}

/** Per-site concurrency gate. */
const siteInflight = new Map<string, number>();
const warmed = new Set<string>();

function acquireSlot(siteId: string): boolean {
  const n = siteInflight.get(siteId) ?? 0;
  if (n >= env.functionsMaxConcurrency) return false;
  siteInflight.set(siteId, n + 1);
  return true;
}

function releaseSlot(siteId: string): void {
  const n = siteInflight.get(siteId) ?? 1;
  siteInflight.set(siteId, Math.max(0, n - 1));
}

/**
 * Invoke a packaged function from object storage.
 * Local/dev: Node child process with wall-clock timeout (no Docker required).
 * When FUNCTIONS_USE_DOCKER=true and Docker is available, runs in a cgroup-limited container.
 */
export async function invokeFunction(input: {
  siteId: string;
  deployId: string;
  name: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}): Promise<FunctionInvokeResult> {
  if (!acquireSlot(input.siteId)) {
    return {
      status: 429,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ error: "function_concurrency_limit" }),
      coldStart: false,
      durationMs: 0,
      stubContainer: true,
    };
  }

  const warmKey = `${input.deployId}:${input.name}`;
  const coldStart = !warmed.has(warmKey);
  const started = Date.now();
  // Per-invocation directory avoids concurrent rm races on shared _runner.mjs.
  const workDir = path.join(
    env.functionsWorkDir,
    input.deployId,
    input.name,
    `inv-${randomUUID()}`,
  );

  try {
    const store = createArtifactStoreFromEnv();
    const keyCandidates = [
      deployObjectKey(input.siteId, input.deployId, `functions/${input.name}.js`),
      deployObjectKey(input.siteId, input.deployId, `functions/${input.name}.mjs`),
      deployObjectKey(
        input.siteId,
        input.deployId,
        `files/functions/${input.name}.js`,
      ),
    ];

    let source: Buffer | null = null;
    let sourceKey = "";
    for (const key of keyCandidates) {
      const obj = await store.getObject(key);
      if (obj) {
        source = obj.body;
        sourceKey = key;
        break;
      }
    }
    if (!source) {
      const durationMs = Date.now() - started;
      recordFunctionInvoke({ ok: false, durationMs });
      return {
        status: 404,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ error: "function_not_found", name: input.name }),
        coldStart,
        durationMs,
        stubContainer: true,
      };
    }

    await mkdir(workDir, { recursive: true });
    const fnPath = path.join(workDir, `${input.name}.mjs`);
    await writeFile(fnPath, source);

    const runnerPath = path.join(workDir, "_runner.mjs");
    await writeFile(runnerPath, RUNNER_SOURCE);

    const payload = JSON.stringify({
      modulePath: fnPath,
      method: input.method,
      url: input.url,
      headers: input.headers,
      body: input.body,
    });

    const result = env.functionsUseDocker
      ? await runInDocker(runnerPath, workDir, payload)
      : await runInNodeChild(runnerPath, payload);

    warmed.add(warmKey);
    const durationMs = Date.now() - started;
    const timeout = result.status === 504;
    const ok = result.status < 400;
    recordFunctionInvoke({ ok, timeout, durationMs });
    return {
      ...result,
      coldStart,
      durationMs,
      stubContainer: !env.functionsUseDocker,
      headers: {
        ...result.headers,
        "x-naldify-function": input.name,
        "x-naldify-cold-start": coldStart ? "1" : "0",
        "x-naldify-function-source": sourceKey,
        "cache-control": "private, no-store",
      },
    };
  } catch (err) {
    const durationMs = Date.now() - started;
    recordFunctionInvoke({ ok: false, durationMs });
    throw err;
  } finally {
    releaseSlot(input.siteId);
    void rm(workDir, { recursive: true, force: true });
  }
}

function runInNodeChild(
  runnerPath: string,
  payload: string,
): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [runnerPath], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, NODE_OPTIONS: "" },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({
        status: 504,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ error: "function_timeout" }),
      });
    }, env.functionsTimeoutMs);

    child.stdout.on("data", (b) => {
      stdout += b.toString("utf8");
    });
    child.stderr.on("data", (b) => {
      stderr += b.toString("utf8");
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 && !stdout.trim()) {
        resolve({
          status: 500,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            error: "function_crash",
            detail: stderr.slice(0, 2000),
          }),
        });
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim()) as {
          status?: number;
          headers?: Record<string, string>;
          body?: string;
        };
        resolve({
          status: parsed.status ?? 200,
          headers: parsed.headers ?? { "content-type": "application/json" },
          body: parsed.body ?? "",
        });
      } catch {
        resolve({
          status: 500,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            error: "invalid_function_response",
            stdout: stdout.slice(0, 500),
            stderr: stderr.slice(0, 500),
          }),
        });
      }
    });
    child.stdin.write(payload);
    child.stdin.end();
  });
}

async function runInDocker(
  runnerPath: string,
  workDir: string,
  payload: string,
): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  // Documented production path: cgroup-limited Node container.
  return new Promise((resolve) => {
    const child = spawn(
      "docker",
      [
        "run",
        "--rm",
        "-i",
        `--memory=${env.functionsDockerMemory}`,
        `--cpus=${env.functionsDockerCpus}`,
        "-v",
        `${workDir}:/fn:ro`,
        "-w",
        "/fn",
        env.functionsDockerImage,
        "node",
        path.basename(runnerPath),
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({
        status: 504,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ error: "function_timeout" }),
      });
    }, env.functionsTimeoutMs);

    child.stdout.on("data", (b) => {
      stdout += b.toString("utf8");
    });
    child.stderr.on("data", (b) => {
      stderr += b.toString("utf8");
    });
    child.on("error", () => {
      clearTimeout(timer);
      // Fall back message if docker missing
      resolve({
        status: 500,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          error: "docker_unavailable",
          hint: "Set FUNCTIONS_USE_DOCKER=false for local Node child runtime",
          detail: stderr.slice(0, 500),
        }),
      });
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (signal === "SIGKILL" || code === 137) {
        resolve({
          status: 500,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ error: "function_oom_or_killed" }),
        });
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim()) as {
          status?: number;
          headers?: Record<string, string>;
          body?: string;
        };
        resolve({
          status: parsed.status ?? 200,
          headers: parsed.headers ?? {},
          body: parsed.body ?? "",
        });
      } catch {
        resolve({
          status: 500,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            error: "invalid_function_response",
            detail: stderr.slice(0, 500),
          }),
        });
      }
    });
    child.stdin.write(payload);
    child.stdin.end();
  });
}

/** Function contract: default export async (req) => Response | { statusCode, headers, body } */
const RUNNER_SOURCE = `
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const raw = readFileSync(0, 'utf8');
const msg = JSON.parse(raw);
const mod = await import(pathToFileURL(msg.modulePath).href);
const handler = mod.default ?? mod.handler ?? mod;

const req = {
  method: msg.method,
  url: msg.url,
  headers: msg.headers,
  body: msg.body,
};

let out;
if (typeof handler !== 'function') {
  out = { status: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ error: 'invalid_handler' }) };
} else {
  const result = await handler(req);
  if (result && typeof result === 'object' && typeof result.text === 'function') {
    const body = await result.text();
    const headers = {};
    if (result.headers && typeof result.headers.forEach === 'function') {
      result.headers.forEach((v, k) => { headers[k] = v; });
    }
    out = { status: result.status ?? 200, headers, body };
  } else if (result && typeof result === 'object') {
    out = {
      status: result.statusCode ?? result.status ?? 200,
      headers: result.headers ?? { 'content-type': 'application/json' },
      body: typeof result.body === 'string' ? result.body : JSON.stringify(result.body ?? result),
    };
  } else {
    out = { status: 200, headers: { 'content-type': 'text/plain' }, body: String(result ?? '') };
  }
}
process.stdout.write(JSON.stringify(out));
`;
