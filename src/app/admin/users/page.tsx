import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { RoleManager } from "@/components/content/RoleManager";
import { requireAdmin } from "@/lib/m8/auth";

export const metadata: Metadata = { title: "Users and roles" };

export default async function AdminUsersPage() {
  const allowed = Boolean(await requireAdmin());
  return (
    <>
      <PageHeader eyebrow="Staff area" title="Users and roles" description="Role changes are server-authorized and audit-logged. Discord profiles help you identify each account. Only a Guardian can grant the Guardian role." />
      <Container><div className="py-10 sm:py-14">{allowed ? <RoleManager /> : <Card><p className="text-sm text-content-muted">Staff access required.</p></Card>}</div></Container>
    </>
  );
}
