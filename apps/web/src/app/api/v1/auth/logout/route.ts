import { destroySessionAsync } from "@/lib/authSession";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const token = request.cookies.get("session")?.value;
  await destroySessionAsync(token);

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
