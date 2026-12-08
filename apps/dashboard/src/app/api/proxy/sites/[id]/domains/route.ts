import { NextRequest, NextResponse } from "next/server";
import { attachDomain } from "@/lib/api";
import { getSession } from "@/lib/session";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { hostname?: string };
  if (!body.hostname?.trim()) {
    return NextResponse.json({ error: "hostname_required" }, { status: 400 });
  }
  const result = await attachDomain(id, body.hostname.trim());
  if (result.error || !result.domain) {
    return NextResponse.json({ error: result.error ?? "attach_failed" }, { status: 400 });
  }
  return NextResponse.json(
    { domain: result.domain, instructions: result.instructions },
    { status: 201 },
  );
}
