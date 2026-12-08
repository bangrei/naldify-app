import { NextResponse, type NextRequest } from "next/server";
import { verifySignedToken } from "@/lib/session-crypto";

const COOKIE = "naldify_session";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isProtected =
    pathname.startsWith("/sites") || pathname.startsWith("/api/proxy");
  if (!isProtected) return NextResponse.next();

  const body = await verifySignedToken(req.cookies.get(COOKIE)?.value);
  if (body) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const login = new URL("/login", req.url);
  login.searchParams.set("next", pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/sites/:path*", "/api/proxy/:path*"],
};
