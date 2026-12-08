import { NextRequest, NextResponse } from "next/server";
import { dashEnv } from "@/lib/env";

export async function POST(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", req.url));
  res.cookies.set(dashEnv.cookieName, "", { path: "/", maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  return POST(req);
}
