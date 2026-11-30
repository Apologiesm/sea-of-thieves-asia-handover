"use client";

import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLockup } from "@/components/layout/BrandLockup";
import { Container } from "@/components/ui/container";
import { NAV_LINKS } from "@/lib/content/site-config";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type NavLink = { href: string; label: string };

type HeaderProfile = {
  display_name: string | null;
  avatar_url: string | null;
  discord_id: string | null;
};

const ROLE_LABELS: Record<string, string> = {
  member: "Pirate",
  moderator: "Partner",
  admin: "Staff",
  owner: "Guardian",
};

const ROLE_ORDER = ["owner", "admin", "moderator", "member"] as const;
const DISCORD_ID = /^\d{17,20}$/;

function hasDiscordIdentity(value: string | null | undefined) {
  return typeof value === "string" && DISCORD_ID.test(value);
}

function metadataText(user: User, key: string) {
  const value = user.user_metadata?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function displayNameFor(user: User, profile: HeaderProfile | null) {
  return (
    profile?.display_name?.trim() ||
    metadataText(user, "user_name") ||
    metadataText(user, "full_name") ||
    metadataText(user, "name") ||
    user.email?.split("@")[0] ||
    "Pirate"
  );
}

function avatarFor(user: User, profile: HeaderProfile | null) {
  return (
    profile?.avatar_url ||
    metadataText(user, "avatar_url") ||
    metadataText(user, "picture") ||
    null
  );
}

function topRole(roles: string[]) {
  return ROLE_ORDER.find((role) => roles.includes(role)) ?? "member";
}

function Avatar({
  src,
  name,
  className,
}: {
  src: string | null;
  name: string;
  className?: string;
}) {
  return (
    <span className={cn("account-avatar", className)}>
      <span aria-hidden="true" className="account-avatar__initial">
        {name.slice(0, 1).toUpperCase()}
      </span>
      {src ? (
        // Discord CDN images are already sized and cached; keep them out of the Next image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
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

function AccountAvatar({
  src,
  name,
  unread,
  className,
}: {
  src: string | null;
  name: string;
  unread: number;
  className?: string;
}) {
  return (
    <span className="account-avatar-wrap">
      <Avatar src={src} name={name} className={className} />
      {unread > 0 ? <span className="account-avatar__dot" aria-hidden="true" /> : null}
    </span>
  );
}

function AccountSheet({
  user,
  profile,
  roles,
  unread,
}: {
  user: User;
  profile: HeaderProfile | null;
  roles: string[];
  unread: number;
}) {
  const name = displayNameFor(user, profile);
  const avatar = avatarFor(user, profile);
  const role = roles.length ? topRole(roles) : null;
  const roleLabel = role ? ROLE_LABELS[role] ?? "Pirate" : "Signed in";

  return (
    <div className="account-menu__sheet">
      <div className="account-menu__identity">
        <Avatar src={avatar} name={name} className="account-avatar--large" />
        <div>
          <p className="account-menu__name">{name}</p>
          <p className="account-menu__meta">
            {roleLabel}
            {hasDiscordIdentity(profile?.discord_id) ? " · Discord connected" : ""}
          </p>
        </div>
      </div>
      <div className="account-menu__links">
        <Link href="/profile" className="account-menu__link">
          View profile
        </Link>
        <Link href="/settings" className="account-menu__link">
          Account settings
        </Link>
        <Link href="/notifications" className="account-menu__link">
          Notifications{unread > 0 ? ` (${unread})` : ""}
        </Link>
        {roles.includes("admin") || roles.includes("owner") ? (
          <Link href="/admin" className="account-menu__link">
            Staff controls
          </Link>
        ) : null}
        <form action="/auth/logout" method="post">
          <button type="submit" className="account-menu__link">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

function AccountMenu({
  user,
  profile,
  roles,
  mobile,
  unread,
}: {
  user: User;
  profile: HeaderProfile | null;
  roles: string[];
  mobile: boolean;
  unread: number;
}) {
  const pathname = usePathname();
  const name = displayNameFor(user, profile);
  const avatar = avatarFor(user, profile);
  const role = roles.length ? topRole(roles) : null;
  const roleLabel = role ? ROLE_LABELS[role] ?? "Pirate" : "Signed in";
  const linkClass = mobile
    ? "account-mobile__link"
    : "account-menu__link";

  if (mobile) {
    return (
      <div className="account-mobile">
        <Link href="/profile" className="account-mobile__identity">
          <Avatar src={avatar} name={name} className="account-avatar--mobile" />
          <span>
            <span className="account-mobile__name">{name}</span>
            <span className="account-mobile__role">
              {roleLabel}
              {hasDiscordIdentity(profile?.discord_id) ? " · Discord" : ""}
            </span>
          </span>
        </Link>
        <div className="account-mobile__links">
          <Link href="/profile" className={linkClass}>
            Profile
          </Link>
          <Link href="/settings" className={linkClass}>
            Settings
          </Link>
          <Link href="/notifications" className={linkClass}>
            Notifications{unread > 0 ? ` (${unread})` : ""}
          </Link>
          {roles.includes("admin") || roles.includes("owner") ? (
            <Link href="/admin" className={linkClass}>
              Staff controls
            </Link>
          ) : null}
          <form action="/auth/logout" method="post">
            <button type="submit" className={linkClass}>
              Sign out
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <details key={pathname} className="account-menu">
      <summary
        className="account-chip"
        aria-label={`Account menu for ${name}${unread > 0 ? `, ${unread} unread notifications` : ""}`}
      >
        <AccountAvatar src={avatar} name={name} unread={unread} />
        <span className="account-chip__text">
          <span className="account-chip__eyebrow">{roleLabel}</span>
          <span className="account-chip__name">{name}</span>
        </span>
        <span aria-hidden="true" className="account-chip__chevron">
          ▾
        </span>
      </summary>
      <AccountSheet user={user} profile={profile} roles={roles} unread={unread} />
    </details>
  );
}

function MobileAccountMenu({
  user,
  profile,
  roles,
  unread,
}: {
  user: User;
  profile: HeaderProfile | null;
  roles: string[];
  unread: number;
}) {
  const pathname = usePathname();
  const name = displayNameFor(user, profile);
  const avatar = avatarFor(user, profile);

  return (
    <details key={pathname} className="account-avatar-menu">
      <summary
        className="account-mobile-chip"
        aria-label={`Account menu for ${name}${unread > 0 ? `, ${unread} unread notifications` : ""}`}
      >
        <AccountAvatar
          src={avatar}
          name={name}
          unread={unread}
          className="account-avatar--mobile"
        />
      </summary>
      <AccountSheet user={user} profile={profile} roles={roles} unread={unread} />
    </details>
  );
}

function AccountLinks({
  user,
  profile,
  roles,
  mobile,
  unread,
}: {
  user: User | null;
  profile: HeaderProfile | null;
  roles: string[];
  mobile: boolean;
  unread: number;
}) {
  const linkClass = mobile
    ? "block min-h-12 px-3 py-3 text-base text-[#e8dfcf] hover:text-[#d7b673]"
    : "inline-flex min-h-10 items-center border border-[#6f5833] px-4 text-[11px] font-medium uppercase tracking-[0.18em] text-[#d7b673] transition-colors hover:border-[#c9a25c] hover:bg-[#c9a25c]/10 hover:text-[#f1dfb7]";
  const signInClass = mobile
    ? linkClass
    : "inline-flex min-h-10 items-center border border-[#d7b274]/55 bg-[#314a44] px-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#f4ecdc] transition-colors hover:border-[#e4c68c] hover:bg-[#3d5b55] hover:text-[#f8f0df]";

  if (!user) {
    return (
      <Link href="/login" className={signInClass}>
        Sign in
      </Link>
    );
  }

  if (mobile) {
    return <AccountMenu user={user} profile={profile} roles={roles} mobile unread={unread} />;
  }

  return (
    <AccountMenu user={user} profile={profile} roles={roles} mobile={false} unread={unread} />
  );
}

export function SiteHeader({ navLinks = NAV_LINKS }: { navLinks?: readonly NavLink[] } = {}) {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<HeaderProfile | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [unread, setUnread] = useState(0);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    const client = supabase;
    let active = true;

    function refreshSession() {
      void client.auth.getUser().then(({ data }) => {
        if (!active) return;
        setUser(data.user ?? null);
        if (!data.user) {
          setProfile(null);
          setRoles([]);
          setUnread(0);
        }
      });
    }

    void refreshSession();
    const { data: auth } = client.auth.onAuthStateChange((_event, session) => {
      setProfile(null);
      setRoles([]);
      setUnread(0);
      setUser(session?.user ?? null);
    });

    // Access tokens can expire while a tab stays open, and a bfcache restore
    // can show a signed-in header after the session is gone. Revalidate when
    // the page becomes visible again rather than trusting the last render.
    function onVisibilityChange() {
      if (document.visibilityState === "visible") void refreshSession();
    }

    window.addEventListener("focus", refreshSession);
    window.addEventListener("pageshow", refreshSession);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      auth.subscription.unsubscribe();
      window.removeEventListener("focus", refreshSession);
      window.removeEventListener("pageshow", refreshSession);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;
    let active = true;

    Promise.all([
      supabase
        .from("profiles")
        .select("display_name,avatar_url,discord_id")
        .eq("id", user.id)
        .maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
    ])
      .then(([profileResult, roleResult]) => {
        if (!active) return;
        const row = profileResult.data as HeaderProfile | null;
        setProfile(row);
        setRoles((roleResult.data ?? []).map((entry) => String(entry.role)));
      })
      .catch(() => {
        if (active) {
          setProfile(null);
          setRoles([]);
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;
    const client = supabase;
    const userId = user.id;
    let active = true;

    function refreshUnread() {
      void client
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null)
        .then(
          ({ count, error }) => {
            if (active && !error) setUnread(count ?? 0);
          },
          () => {
            if (active) setUnread(0);
          },
        );
    }

    void refreshUnread();
    window.addEventListener("notifications:changed", refreshUnread);
    window.addEventListener("focus", refreshUnread);
    window.addEventListener("pageshow", refreshUnread);

    function onVisibilityChange() {
      if (document.visibilityState === "visible") refreshUnread();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      window.removeEventListener("notifications:changed", refreshUnread);
      window.removeEventListener("focus", refreshUnread);
      window.removeEventListener("pageshow", refreshUnread);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [user]);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <header
      className="site-header ds-site-header sticky top-0 z-50"
      onClick={(event) => {
        // The mobile drawer is a full-height overlay. Any link inside the
        // header, including the account sheet, should dismiss it.
        if ((event.target as HTMLElement).closest("a")) setOpen(false);
      }}
    >
      <Container className="max-w-[1440px] px-5 sm:px-8 lg:px-10">
        <div className="flex min-h-[5.15rem] items-center justify-between gap-4 max-md:min-h-[4.4rem]">
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-3 rounded-md py-2"
            onClick={() => setOpen(false)}
          >
            <BrandLockup priority />
          </Link>

          <nav aria-label="Primary" className="hidden flex-1 justify-center md:flex">
            <ul className="flex items-center gap-1 lg:gap-3">
              {navLinks.map((link) => {
                const active =
                  !link.href.includes("#") &&
                  (link.href === "/" ? pathname === "/" : pathname.startsWith(link.href));
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className={cn(
                        "site-header__nav-link relative inline-flex min-h-12 items-center px-3 text-[13px] tracking-[0.015em] text-[#d7d0c2] transition-colors hover:text-[#f5ecdc]",
                        active && "is-active text-[#f5ecdc]",
                      )}
                    >
                      {link.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="hidden shrink-0 items-center md:flex">
            <AccountLinks user={user} profile={profile} roles={roles} mobile={false} unread={unread} />
          </div>

          <div className="flex items-center gap-2 md:hidden">
            {user ? (
              <MobileAccountMenu
                user={user}
                profile={profile}
                roles={roles}
                unread={unread}
              />
            ) : null}
            <button
              ref={toggleRef}
              type="button"
              aria-expanded={open}
              aria-controls="mobile-navigation"
              aria-label={open ? "Close navigation menu" : "Open navigation menu"}
              onClick={() => setOpen((value) => !value)}
              className="inline-flex min-h-11 items-center gap-2 border border-[#38413b] px-4 text-sm font-medium text-[#e8dfcf] md:hidden"
            >
              <span className="flex flex-col gap-1" aria-hidden="true">
                <span className={cn("h-px w-4 bg-current transition-transform", open && "translate-y-[3px] rotate-45")} />
                <span className={cn("h-px w-4 bg-current transition-transform", open && "-translate-y-[3px] -rotate-45")} />
              </span>
              {open ? "Close" : "Menu"}
            </button>
          </div>
        </div>
      </Container>

      <div
        ref={menuRef}
        id="mobile-navigation"
        hidden={!open}
        className="ds-mobile-drawer border-t md:hidden"
      >
        <Container className="max-w-[1440px] px-5 sm:px-8">
          <nav aria-label="Mobile" className="py-3">
            <ul className="flex flex-col">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="block min-h-12 px-3 py-3 text-base text-[#d7d0c2] hover:text-[#f5ecdc]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li className="mt-2 border-t border-[#2a332f] pt-2">
                <AccountLinks user={user} profile={profile} roles={roles} mobile unread={unread} />
              </li>
            </ul>
          </nav>
        </Container>
      </div>
    </header>
  );
}
