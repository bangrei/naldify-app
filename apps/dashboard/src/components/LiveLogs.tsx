"use client";

import { useEffect, useState } from "react";

export function LiveLogs({
  deployId,
  apiBase,
}: {
  deployId: string;
  apiBase: string;
}) {
  const [lines, setLines] = useState<string[]>([]);
  const [status, setStatus] = useState("connecting");

  useEffect(() => {
    setLines([]);
    setStatus("connecting");
    const url = `${apiBase}/v1/deploys/${deployId}/logs`;
    const es = new EventSource(url);

    es.addEventListener("log", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          ts?: string;
          line?: string;
        };
        setLines((prev) => [
          ...prev,
          `${data.ts ?? ""} ${data.line ?? ""}`.trim(),
        ]);
      } catch {
        setLines((prev) => [...prev, (ev as MessageEvent).data]);
      }
    });
    es.addEventListener("status", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          status?: string;
        };
        setStatus(data.status ?? "streaming");
      } catch {
        setStatus("streaming");
      }
    });
    es.addEventListener("end", () => {
      setStatus("ended");
      es.close();
    });
    es.onerror = () => {
      setStatus("error / disconnected");
      es.close();
    };
    es.onopen = () => setStatus("live");

    return () => es.close();
  }, [deployId, apiBase]);

  return (
    <div className="log-panel">
      <div className="log-meta">
        Logs for <code>{deployId}</code> · {status}
      </div>
      <pre className="log-body">
        {lines.length ? lines.join("\n") : "Waiting for log events…"}
      </pre>
    </div>
  );
}
