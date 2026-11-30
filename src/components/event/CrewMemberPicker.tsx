"use client";

import { useEffect, useState } from "react";
import type { CrewCandidate } from "@/lib/event/crew";

type Props = {
  eventId: string;
  disabled?: boolean;
  onSelect: (candidate: CrewCandidate) => Promise<boolean>;
};

export function CrewMemberPicker({ eventId, disabled = false, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState(false);
  const [results, setResults] = useState<CrewCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const showSearching = searching && !disabled;

  useEffect(() => {
    if (!opened || disabled) return;

    const text = query.trim();
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setSearching(true);
      setError(null);
      try {
        const response = await fetch(
          `/api/events/${eventId}/crew-candidates?q=${encodeURIComponent(text)}`,
          { signal: controller.signal },
        );
        const payload = (await response.json()) as { candidates?: CrewCandidate[]; error?: string };
        if (!response.ok) {
          setError(payload.error ?? "Could not search for members.");
          setResults([]);
        } else {
          setResults(payload.candidates ?? []);
        }
        setSearched(true);
      } catch {
        if (!controller.signal.aborted) setError("Could not search for members.");
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, text ? 180 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [eventId, opened, disabled, query]);

  async function choose(candidate: CrewCandidate) {
    setAddingId(candidate.user_id);
    setError(null);
    const added = await onSelect(candidate);
    setAddingId(null);
    if (added) {
      setQuery("");
      setResults((current) => current.filter((item) => item.user_id !== candidate.user_id));
      setSearched(true);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-border bg-canvas p-4">
      <label className="block text-sm font-medium text-content">
        Find a Pirate by name or gamertag
        <input
          value={query}
          onFocus={() => setOpened(true)}
          onChange={(event) => {
            setOpened(true);
            setQuery(event.target.value);
            setError(null);
          }}
          placeholder="Click to browse, or type a display name or gamertag"
          maxLength={64}
          autoComplete="off"
          spellCheck={false}
          aria-controls="crew-candidate-results"
          aria-autocomplete="list"
          disabled={disabled}
          className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm text-content outline-none focus:border-brand disabled:opacity-60"
        />
      </label>
      <p className="mt-1 text-[11px] leading-relaxed text-content-muted">
        Click the field to browse up to 50 available Pirates, or type to narrow by display name or Sea of Thieves gamertag. Only Pirates with a gamertag who are not already registered or in a crew are shown. Email addresses, Discord IDs, and private profile fields are never exposed.
      </p>
      <div aria-live="polite">
        {showSearching ? <p className="mt-2 text-xs text-content-muted">Searching…</p> : null}
        {error ? <p className="mt-2 text-xs text-red-300">{error}</p> : null}
        {!showSearching && opened && searched && results.length === 0 && !error ? (
          <p className="mt-2 text-xs text-content-muted">
            {query.trim()
              ? "No Pirate matched that display name or gamertag."
              : "No available Pirates with a gamertag were found."}
          </p>
        ) : null}
      </div>
      {results.length > 0 ? (
        <ul id="crew-candidate-results" className="mt-3 space-y-2">
          {results.map((candidate) => (
            <li key={candidate.user_id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2">
              <span className="flex min-w-0 items-center gap-2">
                {candidate.avatar_url ? (
                  <img src={candidate.avatar_url} alt="" className="h-8 w-8 rounded-full border border-border object-cover" />
                ) : (
                  <span className="grid h-8 w-8 place-items-center rounded-full border border-border bg-surface-raised text-xs text-content-muted">
                    {candidate.display_name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm text-content">{candidate.display_name}</span>
                  {candidate.sot_gamertag ? (
                    <span className="block truncate text-xs text-content-muted">{candidate.sot_gamertag}</span>
                  ) : null}
                </span>
              </span>
              <button
                type="button"
                disabled={disabled || addingId !== null}
                onClick={() => void choose(candidate)}
                className="min-h-9 shrink-0 rounded-lg border border-border px-3 text-xs font-semibold text-content hover:border-brand disabled:opacity-50"
              >
                {addingId === candidate.user_id ? "Adding…" : "Add"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
