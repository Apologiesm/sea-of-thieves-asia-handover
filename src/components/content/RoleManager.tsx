"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ROLE_LABELS } from "@/lib/content/site-config";

type Role = keyof typeof ROLE_LABELS;

type Person = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  sot_gamertag: string | null;
  discord_username: string | null;
  has_discord: boolean;
  roles: string[];
};

type PeopleResponse = {
  people?: Person[];
  viewer?: { id: string; isOwner: boolean };
  error?: string;
};

const ROLE_PRIORITY: Role[] = ["owner", "admin", "moderator", "member"];

function roleOf(person: Person): Role {
  return ROLE_PRIORITY.find((role) => person.roles.includes(role)) ?? "member";
}

function PersonAvatar({ person }: { person: Person }) {
  const name = person.display_name ?? "Unnamed pirate";
  return (
    <span className="role-card__avatar">
      <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      {person.avatar_url ? (
        // Discord CDN images are already sized and cached.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={person.avatar_url}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
    </span>
  );
}

export function RoleManager() {
  const [people, setPeople] = useState<Person[]>([]);
  const [viewerIsOwner, setViewerIsOwner] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const text = query.trim();
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      setSearching(true);
      setError(null);
      const path = "/api/admin/people?q=" + encodeURIComponent(text);
      void fetch(path, { signal: controller.signal })
        .then(async (response) => {
          const result = (await response.json()) as PeopleResponse;
          if (!response.ok) {
            setError(result.error ?? "Could not load pirate profiles.");
            setPeople([]);
            setSearched(true);
            return;
          }
          setPeople(result.people ?? []);
          setViewerIsOwner(Boolean(result.viewer?.isOwner));
          setMeId(result.viewer?.id ?? null);
          setSearched(true);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setError("Could not load pirate profiles. Check your connection and try again.");
            setPeople([]);
            setSearched(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearching(false);
            setLoading(false);
          }
        });
    }, text ? 180 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function change(userId: string, role: Role) {
    if (busyId) return;
    setError(null);
    setBusyId(userId);
    try {
      const response = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Could not change this role.");
        return;
      }
      setPeople((current) =>
        current.map((person) =>
          person.id === userId ? { ...person, roles: [role] } : person,
        ),
      );
    } catch {
      setError("Could not change this role. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, person: Person) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = String(form.get("role") ?? "");
    if (!ROLE_PRIORITY.includes(value as Role)) return;
    void change(person.id, value as Role);
  }

  if (loading) {
    return <p className="role-manager__empty">Loading the crew list…</p>;
  }

  return (
    <div className="role-manager">
      <div className="role-manager__toolbar">
        <div>
          <p className="paper-eyebrow">CREW ROLES</p>
          <p className="role-manager__intro">
            Browse the first 50 Pirates by display name, or type to search by display
            name, Discord username, or Sea of Thieves gamertag. Guardians can also paste
            an exact Discord ID; it is never displayed. Email addresses and Discord emails
            are never shown here.
          </p>
        </div>
        <label className="role-manager__search">
          <span>Find a Pirate</span>
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setError(null);
            }}
            placeholder="Click to browse, or type a name, username or gamertag"
            autoComplete="off"
            spellCheck={false}
            aria-controls="role-people-list"
            aria-autocomplete="list"
          />
        </label>
      </div>

      {error ? (
        <p role="alert" className="role-manager__alert">
          {error}
        </p>
      ) : null}

      {searching && people.length === 0 ? (
        <p className="role-manager__empty" aria-live="polite">Searching…</p>
      ) : people.length === 0 && searched ? (
        <p className="role-manager__empty">
          No Pirate matches that display name, Discord username, gamertag, or Discord ID.
        </p>
      ) : people.length === 0 ? (
        <p className="role-manager__empty" aria-live="polite">Loading Pirates…</p>
      ) : (
        <div id="role-people-list" className="role-manager__list" aria-live="polite">
          {people.map((person) => {
            const currentRole = roleOf(person);
            const name = person.display_name ?? "Unnamed pirate";
            const isOwnerAccount = person.roles.includes("owner");
            const locked = isOwnerAccount && !viewerIsOwner;
            const busy = busyId === person.id;

            return (
              <article className="role-card" key={person.id}>
                <div className="role-card__identity">
                  <PersonAvatar person={person} />
                  <div className="role-card__copy">
                    <p className="role-card__name">
                      {name}
                      {person.id === meId ? <span className="role-card__you">You</span> : null}
                    </p>
                    <p className="role-card__meta">
                      {person.has_discord ? "Discord linked" : "Community account"}
                      {person.discord_username ? " · @" + person.discord_username : ""}
                    </p>
                    {person.sot_gamertag ? (
                      <p className="role-card__meta">{person.sot_gamertag}</p>
                    ) : null}
                  </div>
                </div>

                <div className="role-card__current">
                  <span className={`role-badge role-badge--${currentRole}`}>
                    {ROLE_LABELS[currentRole]}
                  </span>
                </div>

                <form className="role-card__form" onSubmit={(event) => submit(event, person)}>
                  <label>
                    <span>Assign role</span>
                    <select
                      key={`${person.id}-${currentRole}`}
                      name="role"
                      defaultValue={currentRole}
                      disabled={busy || locked}
                    >
                      {ROLE_PRIORITY.map((role) => (
                        <option
                          key={role}
                          value={role}
                          disabled={role === "owner" && !viewerIsOwner}
                        >
                          {ROLE_LABELS[role]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" disabled={busy || locked}>
                    {busy ? "Saving…" : "Save role"}
                  </button>
                </form>

                {locked ? (
                  <p className="role-card__lock">
                    Only a Guardian can change a Guardian account.
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
