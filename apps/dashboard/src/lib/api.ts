import type { Site } from "@naldify/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";

export async function fetchSites(): Promise<{
  sites: Site[];
  error?: string;
}> {
  try {
    const res = await fetch(`${API_URL}/v1/sites`, {
      next: { revalidate: 0 },
      cache: "no-store",
    });
    if (!res.ok) {
      return { sites: [], error: `API ${res.status}` };
    }
    const data = (await res.json()) as { sites: Site[] };
    return { sites: data.sites ?? [] };
  } catch (err) {
    return {
      sites: [],
      error: err instanceof Error ? err.message : "failed to reach API",
    };
  }
}
