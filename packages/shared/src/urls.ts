export interface SiteUrlConfig {
  /** e.g. naldify.app */
  apexDomain: string;
  /** https */
  scheme: string;
}

export const DEFAULT_SITE_URL_CONFIG: SiteUrlConfig = {
  apexDomain: "naldify.app",
  scheme: "https",
};

/** Production: https://{slug}.naldify.app */
export function productionUrl(
  siteSlug: string,
  config: SiteUrlConfig = DEFAULT_SITE_URL_CONFIG,
): string {
  return `${config.scheme}://${siteSlug}.${config.apexDomain}`;
}

/** Deploy preview: https://{deployId}--{slug}.naldify.app */
export function deployUrl(
  deployId: string,
  siteSlug: string,
  config: SiteUrlConfig = DEFAULT_SITE_URL_CONFIG,
): string {
  return `${config.scheme}://${deployId}--${siteSlug}.${config.apexDomain}`;
}

export function parseNaldifyHost(
  host: string,
  apexDomain: string = DEFAULT_SITE_URL_CONFIG.apexDomain,
):
  | { kind: "production"; siteSlug: string }
  | { kind: "deploy"; deployId: string; siteSlug: string }
  | null {
  const h = host.split(":")[0]?.toLowerCase() ?? "";
  const suffix = `.${apexDomain.toLowerCase()}`;
  if (!h.endsWith(suffix) && h !== apexDomain.toLowerCase()) return null;
  const sub = h.slice(0, h.length - suffix.length);
  if (!sub || sub.includes(".")) return null;
  const parts = sub.split("--");
  if (parts.length === 2 && parts[0] && parts[1]) {
    return { kind: "deploy", deployId: parts[0], siteSlug: parts[1] };
  }
  return { kind: "production", siteSlug: sub };
}
