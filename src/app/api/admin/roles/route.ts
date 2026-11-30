import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/m8/auth";

export const dynamic = "force-dynamic";

const roleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["owner", "admin", "moderator", "member"]),
});

export async function POST(request: Request) {
  const context = await requireAdmin();
  if (!context) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
  const parsed = roleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const { error } = await context.supabase.rpc("admin_set_role", {
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role,
  });
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("cannot remove the last owner")) {
      return NextResponse.json({ error: "At least one Guardian must keep the Guardian role." }, { status: 400 });
    }
    if (message.includes("cannot modify an owner")) {
      return NextResponse.json({ error: "Only a Guardian can change a Guardian account." }, { status: 403 });
    }
    if (message.includes("insufficient role")) {
      return NextResponse.json({ error: "You do not have permission to grant that role." }, { status: 403 });
    }
    return NextResponse.json({ error: "Role could not be changed. Try again." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}