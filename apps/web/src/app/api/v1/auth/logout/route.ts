import { NextRequest, NextResponse } from "next/server";
import { destroySession } from "@/lib/mockStore";

export async function POST(request: NextRequest) {
  const token = request.cookies.get("session")?.value;
  destroySession(token);

  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://");

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set("session", "", {
    httpOnly: true,
    path: "/",
    maxAge: 0,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
  });
  return res;
}
