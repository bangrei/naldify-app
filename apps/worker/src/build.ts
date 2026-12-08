import { spawn } from "node:child_process";
import { mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { parse } from "smol-toml";
import {
  assertNaldifyToml,
  type NaldifyToml,
} from "@naldify/shared";
import { env } from "./env.js";

export interface BuildResult {
  /** Absolute path to files to upload */
  publishDir: string;
  /** Relative publish path recorded on the deploy */
  publishRelative: string;
  /** Absolute path to functions dir (if present) */
  functionsDir: string | null;
  buildMode: "docker" | "local-stub" | "static";
  command: string;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export async function readNaldifyToml(
  repoDir: string,
): Promise<NaldifyToml | null> {
  const candidates = ["naldify.toml", "netlify.toml"];
  for (const name of candidates) {
    const full = path.join(repoDir, name);
    if (!(await fileExists(full))) continue;
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(full, "utf8");
    const parsed = parse(raw);
    if (name === "naldify.toml") {
      assertNaldifyToml(parsed);
      return parsed;
    }
    // Thin netlify-compat: map [build] only
    const build = (parsed as { build?: Record<string, unknown> }).build;
    if (!build) continue;
    const mapped = {
      build: {
        command: String(build.command ?? "npm run build"),
        publish: String(build.publish ?? "dist"),
        functions:
          typeof build.functions === "string" ? build.functions : undefined,
      },
    };
    assertNaldifyToml(mapped);
    return mapped;
  }
  return null;
}

export async function createStubSite(workDir: string): Promise<string> {
  const repoDir = path.join(workDir, "repo");
  await mkdir(path.join(repoDir, "dist"), { recursive: true });
  await mkdir(path.join(repoDir, "functions"), { recursive: true });
  await writeFile(
    path.join(repoDir, "naldify.toml"),
    `[build]\ncommand = "echo stub"\npublish = "dist"\nfunctions = "functions"\n`,
  );
  await writeFile(
    path.join(repoDir, "dist", "index.html"),
    `<!doctype html><html><head><meta charset="utf-8"><title>Naldify stub</title></head>
<body><h1>Naldify local-stub build</h1><p>Generated ${new Date().toISOString()}</p></body></html>\n`,
  );
  await writeFile(
    path.join(repoDir, "functions", "hello.js"),
    `export default async function handler(req) {
  return {
    statusCode: 200,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ok: true, message: "hello from naldify", method: req.method }),
  };
}
`,
  );
  return repoDir;
}

function runCommand(
  command: string,
  args: string[],
  opts: { cwd?: string; timeoutMs: number; onLog: (line: string) => void },
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: opts.cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`timeout after ${opts.timeoutMs}ms`));
    }, opts.timeoutMs);

    const handle = (buf: Buffer) => {
      for (const line of buf.toString("utf8").split(/\r?\n/)) {
        if (line) opts.onLog(line);
      }
    };
    child.stdout?.on("data", handle);
    child.stderr?.on("data", handle);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });
  });
}

export async function runDockerBuild(
  repoDir: string,
  config: NaldifyToml,
  onLog: (line: string) => void,
): Promise<BuildResult> {
  const timeoutMs = env.maxBuildMinutes * 60_000;
  onLog(
    `docker build image=${env.dockerImage} cpus=${env.dockerCpus} memory=${env.dockerMemory}`,
  );
  const code = await runCommand(
    "docker",
    [
      "run",
      "--rm",
      `--cpus=${env.dockerCpus}`,
      `--memory=${env.dockerMemory}`,
      "-v",
      `${repoDir}:/src`,
      "-w",
      "/src",
      env.dockerImage,
      "bash",
      "-lc",
      config.build.command,
    ],
    { timeoutMs, onLog },
  );
  if (code !== 0) {
    throw new Error(`docker_build_failed exit=${code}`);
  }
  const publishDir = path.join(repoDir, config.build.publish);
  if (!(await fileExists(publishDir))) {
    throw new Error(`publish_dir_missing: ${config.build.publish}`);
  }
  return {
    publishDir,
    publishRelative: config.build.publish,
    functionsDir: await resolveFunctionsDir(repoDir, config.build.functions),
    buildMode: "docker",
    command: config.build.command,
  };
}

export async function runLocalStubBuild(
  repoDir: string,
  onLog: (line: string) => void,
): Promise<BuildResult> {
  onLog(
    "WORKER_BUILD_MODE=stub (or auto without Docker): using local stub publish dir",
  );
  const config = (await readNaldifyToml(repoDir)) ?? {
    build: { command: "echo stub", publish: "dist" },
  };
  const publishDir = path.join(repoDir, config.build.publish);
  if (!(await fileExists(publishDir))) {
    await mkdir(publishDir, { recursive: true });
    await writeFile(
      path.join(publishDir, "index.html"),
      `<!doctype html><html><body><h1>Naldify stub</h1></body></html>\n`,
    );
  }
  onLog(`publish dir ready: ${config.build.publish}`);
  return {
    publishDir,
    publishRelative: config.build.publish,
    functionsDir: await resolveFunctionsDir(repoDir, config.build.functions),
    buildMode: "local-stub",
    command: config.build.command,
  };
}

async function resolveFunctionsDir(
  repoDir: string,
  configured?: string,
): Promise<string | null> {
  const candidates = [configured, "functions"].filter(Boolean) as string[];
  for (const rel of candidates) {
    const abs = path.join(repoDir, rel);
    if (await fileExists(abs)) return abs;
  }
  return null;
}

export async function runStaticOrBuild(
  repoDir: string,
  onLog: (line: string) => void,
): Promise<BuildResult> {
  const config = await readNaldifyToml(repoDir);
  if (!config) {
    onLog("no naldify.toml — treating repo root as static publish");
    return {
      publishDir: repoDir,
      publishRelative: ".",
      functionsDir: await resolveFunctionsDir(repoDir),
      buildMode: "static",
      command: "(static)",
    };
  }

  if (env.effectiveBuildMode === "stub") {
    return runLocalStubBuild(repoDir, onLog);
  }

  if (!env.dockerAvailable) {
    throw new Error(
      "docker_unavailable: set WORKER_BUILD_MODE=stub for local stub path",
    );
  }
  return runDockerBuild(repoDir, config, onLog);
}
