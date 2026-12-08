import { NextRequest, NextResponse } from "next/server";
import { createDeploy } from "@/lib/api";
import { getSession } from "@/lib/session";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as {
    commitSha?: string;
    branch?: string;
  };
  const result = await createDeploy(id, {
    commitSha: body.commitSha || `manual-${Date.now().toString(36)}`,
    branch: body.branch || "main",
  });
  if (result.error || !result.deploy) {
    return NextResponse.json({ error: result.error ?? "deploy_failed" }, { status: 400 });
  }
  return NextResponse.json(
    { deploy: result.deploy, job: result.job },
    { status: 201 },
  );
}
