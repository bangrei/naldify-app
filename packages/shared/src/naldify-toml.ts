/**
 * Native naldify.toml schema (MVP).
 * Unknown keys should be rejected at parse time.
 */
export interface NaldifyToml {
  build: NaldifyBuildConfig;
}

export interface NaldifyBuildConfig {
  /** Shell command to build the site (e.g. `npm run build`). */
  command: string;
  /** Directory to publish after a successful build. */
  publish: string;
  /** Optional directory of Node HTTP functions. */
  functions?: string;
}

export const NALDIFY_TOML_KNOWN_TOP_LEVEL = ["build"] as const;
export const NALDIFY_TOML_KNOWN_BUILD_KEYS = [
  "command",
  "publish",
  "functions",
] as const;

export function assertNaldifyToml(value: unknown): asserts value is NaldifyToml {
  if (!value || typeof value !== "object") {
    throw new Error("naldify.toml must be a table");
  }
  const root = value as Record<string, unknown>;
  for (const key of Object.keys(root)) {
    if (!(NALDIFY_TOML_KNOWN_TOP_LEVEL as readonly string[]).includes(key)) {
      throw new Error(`unknown top-level key in naldify.toml: ${key}`);
    }
  }
  if (!root.build || typeof root.build !== "object") {
    throw new Error("naldify.toml requires [build]");
  }
  const build = root.build as Record<string, unknown>;
  for (const key of Object.keys(build)) {
    if (!(NALDIFY_TOML_KNOWN_BUILD_KEYS as readonly string[]).includes(key)) {
      throw new Error(`unknown [build] key in naldify.toml: ${key}`);
    }
  }
  if (typeof build.command !== "string" || build.command.trim() === "") {
    throw new Error("[build].command must be a non-empty string");
  }
  if (typeof build.publish !== "string" || build.publish.trim() === "") {
    throw new Error("[build].publish must be a non-empty string");
  }
  if (
    build.functions !== undefined &&
    (typeof build.functions !== "string" || build.functions.trim() === "")
  ) {
    throw new Error("[build].functions must be a non-empty string when set");
  }
}

/** Minimal example used in docs / fixtures. */
export const SAMPLE_NALDIFY_TOML = `[build]
command = "npm run build"
publish = "dist"
functions = "functions"
`;
