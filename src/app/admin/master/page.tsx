import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { PageHeader } from "@/components/layout/page-header";
import { MasterControl } from "@/components/admin/MasterControl";
import { requireOwner } from "@/lib/m8/auth";
import { getLayoutConfig } from "@/lib/site/layout";

export const metadata: Metadata = { title: "Master control" };
export const dynamic = "force-dynamic";

export default async function MasterControlPage() {
  const allowed = Boolean(await requireOwner());
  const layout = allowed ? await getLayoutConfig() : null;

  return (
    <>
      <PageHeader
        eyebrow="Staff area"
        title="Master control"
        description="Guardian-only workspace for site layout, feature switches and broad content control."
      />
      <Container>
        <div className="py-10 sm:py-14">
          {allowed && layout ? (
            <MasterControl initialLayout={layout} />
          ) : (
            <Card><p className="text-sm text-content-muted">Guardian access required. Staff can continue using their assigned moderation and publishing tools from the staff dashboard.</p></Card>
          )}
        </div>
      </Container>
    </>
  );
}
