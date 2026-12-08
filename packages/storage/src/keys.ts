/** Artifact layout: sites/{siteId}/deploys/{deployId}/... */

export function deployPrefix(siteId: string, deployId: string): string {
  return `sites/${siteId}/deploys/${deployId}/`;
}

export function deployObjectKey(
  siteId: string,
  deployId: string,
  relativePath: string,
): string {
  const clean = relativePath.replace(/^\/+/, "");
  return `${deployPrefix(siteId, deployId)}${clean}`;
}

export function deployLogsKey(siteId: string, deployId: string): string {
  return deployObjectKey(siteId, deployId, "logs.txt");
}

export function deployManifestKey(siteId: string, deployId: string): string {
  return deployObjectKey(siteId, deployId, "manifest.json");
}
