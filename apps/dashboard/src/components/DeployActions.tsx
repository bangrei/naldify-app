"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function TriggerDeployButton({ siteId }: { siteId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/proxy/sites/${siteId}/deploys`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { error?: string; deploy?: { id: string } };
      if (!res.ok) {
        setError(data.error ?? `HTTP ${res.status}`);
        return;
      }
      router.refresh();
      if (data.deploy?.id) {
        router.push(`/sites/${siteId}?deploy=${data.deploy.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className="btn btn-primary"
        disabled={pending}
        onClick={() => void onClick()}
      >
        {pending ? "Deploying…" : "Trigger deploy"}
      </button>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}

export function RollbackButton({
  deployId,
  disabled,
}: {
  deployId: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/proxy/deploys/${deployId}/activate`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `HTTP ${res.status}`);
        return;
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <span>
      <button
        type="button"
        className="btn"
        disabled={disabled || pending}
        onClick={() => void onClick()}
      >
        {pending ? "…" : "Rollback / activate"}
      </button>
      {error ? <span className="error"> {error}</span> : null}
    </span>
  );
}
