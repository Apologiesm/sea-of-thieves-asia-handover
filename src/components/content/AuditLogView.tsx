"use client";

import { useEffect, useState } from "react";
import type { AuditRecord } from "@/lib/m8/types";

function diffValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function AuditDiff({ before, after }: Pick<AuditRecord, "before" | "after">) {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();
  if (keys.length === 0) return null;

  return (
    <dl className="mt-2 grid gap-1 border-t border-border pt-2">
      {keys.map((key) => (
        <div key={key} className="flex flex-wrap gap-x-2">
          <dt className="font-medium text-content">{key}</dt>
          <dd className="min-w-0 break-words">
            <span className="text-content-muted">{diffValue(before?.[key])}</span>
            <span aria-hidden="true"> → </span>
            <span className="text-content">{diffValue(after?.[key])}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AuditLogView() {
  const [entries, setEntries] = useState<AuditRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/audit")
      .then(async (response) => {
        const result = (await response.json()) as { entries?: AuditRecord[]; error?: string };
        if (!active) return;
        if (!response.ok) setError(result.error ?? "Could not load audit log.");
        else setEntries(result.entries ?? []);
      })
      .catch(() => setError("Could not load audit log."));
    return () => { active = false; };
  }, []);

  if (error) return <p role="alert" className="text-sm text-red-300">{error}</p>;
  if (entries.length === 0) return <p className="text-sm text-content-muted">No sensitive actions recorded yet.</p>;

  return (
    <div className="grid gap-2">
      {entries.map((entry) => (
        <div key={entry.id} className="rounded-lg border border-border bg-surface p-3 text-xs text-content-muted">
          <span className="font-semibold text-content">{entry.action}</span> · {entry.target_type} · {entry.target_ref ?? entry.target_id} · {new Date(entry.created_at).toLocaleString()}
          <AuditDiff before={entry.before} after={entry.after} />
        </div>
      ))}
    </div>
  );
}
