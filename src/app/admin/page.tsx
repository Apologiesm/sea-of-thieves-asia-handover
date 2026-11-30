import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { requireUser } from "@/lib/m8/auth";
import { ADMIN_PRIVACY_NOTICE, ROLE_LABELS } from "@/lib/content/site-config";

export const metadata: Metadata = { title: "Staff dashboard" };

const SECTIONS = [
  { href: "/admin/master", title: "Master control", description: "Guardian-only access to site layout, feature switches and broad content control." },
  { href: "/admin/announcements", title: "Announcements", description: "Publish, pin, and manage community news." },
  { href: "/admin/events", title: "Event review", description: "Review event submissions before they reach the public calendar." },
  { href: "/admin/gallery", title: "Gallery moderation", description: "Review gallery link submissions before they go live." },
  { href: "/admin/reports", title: "Reports", description: "Review private moderation reports." },
  { href: "/admin/users", title: "Users and roles", description: "Manage Pirate, Partner, Staff and Guardian roles." },
  { href: "/admin/settings", title: "Settings and audit", description: "Privacy controls and sensitive-action audit log." },
  { href: "/admin/control", title: "Guardian control", description: "Guardian-only Discord feed settings and site-wide controls." },
];

export default async function AdminPage() {
  const context = await requireUser();
  const [adminResult, ownerResult] = context
    ? await Promise.all([
        context.supabase.rpc("is_admin"),
        context.supabase.rpc("is_owner_role"),
      ])
    : [null, null];
  const allowed = Boolean(adminResult?.data);
  const owner = allowed && Boolean(ownerResult?.data);
  const sections = owner
    ? SECTIONS
    : SECTIONS.filter((section) => section.href !== "/admin/master" && section.href !== "/admin/control");
  return (
    <>
      <PageHeader eyebrow="Staff area" title="Staff dashboard" description="Protected staff area. Every sensitive action is server-authorized and audit-logged." />
      <Container>
        <div className="py-10 sm:py-14">
          {!allowed ? (
            <Card><p className="text-sm text-content-muted">You do not have Staff access.</p></Card>
          ) : (
            <>
              <p className="mb-8 text-sm text-content-muted">Roles: {Object.values(ROLE_LABELS).join(" · ")}</p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {sections.map((section) => (
                  <Link key={section.href} href={section.href} className="rounded-card border border-border bg-surface p-5 hover:border-brand">
                    <h2 className="text-lg font-semibold text-content">{section.title}</h2>
                    <p className="mt-2 text-sm text-content-muted">{section.description}</p>
                  </Link>
                ))}
              </div>
              <p className="mt-10 text-xs leading-relaxed text-content-muted">{ADMIN_PRIVACY_NOTICE}</p>
            </>
          )}
        </div>
      </Container>
    </>
  );
}
