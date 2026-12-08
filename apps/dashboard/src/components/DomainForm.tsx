"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DomainForm({ siteId }: { siteId: string }) {
  const router = useRouter();
  const [hostname, setHostname] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/proxy/sites/${siteId}/domains`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hostname }),
      });
      const data = (await res.json()) as {
        error?: string;
        instructions?: { target?: string; cname?: string; note?: string };
      };
      if (!res.ok) {
        setError(data.error ?? `HTTP ${res.status}`);
        return;
      }
      const note = data.instructions?.note
        ? `${data.instructions.note} CNAME ${data.instructions.cname} → ${data.instructions.target}`
        : "Domain attached";
      setMessage(note);
      setHostname("");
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
        Hostname
        <input
          value={hostname}
          onChange={(e) => setHostname(e.target.value)}
          placeholder="www.example.com"
          required
        />
      </label>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Attaching…" : "Attach domain"}
      </button>
      {error ? <p className="error">{error}</p> : null}
      {message ? <p className="meta">{message}</p> : null}
    </form>
  );
}
