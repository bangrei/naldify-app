"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function CreateSiteForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [repo, setRepo] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/proxy/sites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          slug,
          repoFullName: repo || undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        site?: { id: string };
      };
      if (!res.ok || !data.site) {
        setError(data.error ?? `HTTP ${res.status}`);
        return;
      }
      router.push(`/sites/${data.site.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="stack-form" onSubmit={(e) => void onSubmit(e)}>
      <label>
        Name
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slug) {
              setSlug(
                e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-")
                  .replace(/^-|-$/g, ""),
              );
            }
          }}
          required
        />
      </label>
      <label>
        Slug
        <input
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          pattern="[a-z0-9-]+"
          required
        />
      </label>
      <label>
        GitHub repo (owner/name)
        <input
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="bangrei/naldify-demo"
        />
      </label>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Create site"}
      </button>
      {error ? <p className="error">{error}</p> : null}
    </form>
  );
}
