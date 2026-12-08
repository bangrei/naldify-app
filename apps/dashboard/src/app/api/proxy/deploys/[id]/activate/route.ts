import { NextResponse } from "next/server";
import { activateDeploy } from "@/lib/api";
import { getSession } from "@/lib/session";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const result = await activateDeploy(id);
  if (result.error || !result.deploy) {
    return NextResponse.json({ error: result.error ?? "activate_failed" }, { status: 400 });
  }
  return NextResponse.json({ deploy: result.deploy, activated: true });
}
