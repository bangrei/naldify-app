import { NextRequest, NextResponse } from "next/server";
import { createSite, fetchSites } from "@/lib/api";
import { getSession } from "@/lib/session";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const result = await fetchSites();
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 502 });
  }
  return NextResponse.json({ sites: result.sites });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    slug?: string;
    repoFullName?: string;
    defaultBranch?: string;
  };
  if (!body.name?.trim() || !body.slug?.trim()) {
    return NextResponse.json({ error: "name_and_slug_required" }, { status: 400 });
  }
  const result = await createSite({
    name: body.name.trim(),
    slug: body.slug.trim(),
    repoFullName: body.repoFullName?.trim() || undefined,
    defaultBranch: body.defaultBranch?.trim() || "main",
  });
  if (result.error || !result.site) {
    return NextResponse.json({ error: result.error ?? "create_failed" }, { status: 400 });
  }
  return NextResponse.json({ site: result.site }, { status: 201 });
}
