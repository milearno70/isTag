import { destroySessionAsync } from "@/lib/authSession";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const token = request.cookies.get("session")?.value;
  await destroySessionAsync(token);

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set("session", "", {
    httpOnly: true,
    path: "/",
    maxAge: 0,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
