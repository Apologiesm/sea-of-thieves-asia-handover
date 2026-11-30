import Image from "next/image";
import { LedgerTable } from "@/components/ui/ledger-table";
import { RopeDivider } from "@/components/ui/rope-divider";
import { SealBadge } from "@/components/ui/seal-badge";
import { ParchmentPanel } from "@/components/ui/parchment-panel";
import type { PublicEventRosterEntry } from "@/lib/event/crew";

function Avatar({ entry }: { entry: PublicEventRosterEntry }) {
  if (entry.avatar_url) {
    return (
      <Image
        src={entry.avatar_url}
        alt=""
        width={36}
        height={36}
        unoptimized
        className="h-9 w-9 rounded-full border border-[#a98f67] object-cover"
      />
    );
  }
  return (
    <span className="grid h-9 w-9 place-items-center rounded-full border border-[#a98f67] bg-[#d8c6a5] text-xs font-semibold text-[#5b4a37]">
      {entry.display_name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function RoleSeal({ role }: { role: PublicEventRosterEntry["crew_role"] }) {
  if (role === "captain") return <SealBadge tone="brass">Captain</SealBadge>;
  if (role === "substitute") return <SealBadge tone="sea">Substitute</SealBadge>;
  if (role === "main") return <SealBadge>Main crew</SealBadge>;
  return <span className="text-xs text-content-muted">Crew member</span>;
}

function PirateCard({ entry, showRole }: { entry: PublicEventRosterEntry; showRole: boolean }) {
  return (
    <article className="rounded border border-[#b2976e] bg-[#f3ead8]/55 p-3">
      <div className="flex items-center gap-2.5">
        <Avatar entry={entry} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-content">{entry.display_name}</p>
          <p className="truncate font-mono text-xs text-content-muted">{entry.sot_gamertag}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {showRole ? <RoleSeal role={entry.crew_role} /> : null}
        <SealBadge tone="sea">Registered</SealBadge>
      </div>
    </article>
  );
}

function PirateCells({ entry, showRole }: { entry: PublicEventRosterEntry; showRole: boolean }) {
  return (
    <tr>
      <td>
        <span className="flex min-w-0 items-center gap-2.5">
          <Avatar entry={entry} />
          <span className="min-w-0 truncate font-medium text-content">{entry.display_name}</span>
        </span>
      </td>
      <td className="whitespace-nowrap font-mono text-xs">{entry.sot_gamertag}</td>
      {showRole ? <td className="whitespace-nowrap"><RoleSeal role={entry.crew_role} /></td> : null}
      <td className="whitespace-nowrap"><SealBadge tone="sea">Registered</SealBadge></td>
    </tr>
  );
}

export function PublicEventRoster({ entries }: { entries: PublicEventRosterEntry[] }) {
  const crews = new Map<string, PublicEventRosterEntry[]>();
  const soloEntries: PublicEventRosterEntry[] = [];

  for (const entry of entries) {
    if (entry.crew_name) {
      const members = crews.get(entry.crew_name) ?? [];
      members.push(entry);
      crews.set(entry.crew_name, members);
    } else {
      soloEntries.push(entry);
    }
  }

  return (
    <ParchmentPanel className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-content">Event roster</h2>
        <SealBadge tone="brass">{entries.length} registered</SealBadge>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-content-muted">
        Published rosters show only display names, gamertags, opt-in avatars, and
        crew roles. Contact details and private profile fields are never shown.
      </p>

      {entries.length === 0 ? (
        <p className="mt-5 rounded border border-dashed border-[#a98f67] p-4 text-sm text-content-muted">
          No pirates have registered yet.
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          {[...crews.entries()].map(([crewName, members], index) => (
            <section key={crewName} aria-label={crewName}>
              {index > 0 ? <RopeDivider /> : null}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-content">{crewName}</h3>
                <span className="text-xs text-content-muted">{members.length} pirates</span>
              </div>
              <div className="mt-2 space-y-2 sm:hidden">
                {members.map((entry) => (
                  <PirateCard key={entry.sot_gamertag} entry={entry} showRole />
                ))}
              </div>
              <LedgerTable className="mt-2 hidden rounded border border-[#b2976e] sm:block">
                <thead>
                  <tr><th>Pirate</th><th>Gamertag</th><th>Role</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {members.map((entry) => (
                    <PirateCells key={entry.sot_gamertag} entry={entry} showRole />
                  ))}
                </tbody>
              </LedgerTable>
            </section>
          ))}
          {soloEntries.length > 0 ? (
            <section aria-label="Solo pirates">
              {crews.size > 0 ? <RopeDivider /> : null}
              <h3 className="text-sm font-semibold text-content">Solo pirates</h3>
              <div className="mt-2 space-y-2 sm:hidden">
                {soloEntries.map((entry) => (
                  <PirateCard key={entry.sot_gamertag} entry={entry} showRole={false} />
                ))}
              </div>
              <LedgerTable className="mt-2 hidden rounded border border-[#b2976e] sm:block">
                <thead>
                  <tr><th>Pirate</th><th>Gamertag</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {soloEntries.map((entry) => (
                    <PirateCells key={entry.sot_gamertag} entry={entry} showRole={false} />
                  ))}
                </tbody>
              </LedgerTable>
            </section>
          ) : null}
        </div>
      )}
    </ParchmentPanel>
  );
}
