import { NextRequest, NextResponse } from "next/server";
import { getActiveOtpChallenge, verifyOtpCode } from "@/lib/mockStore";
import { checkTwilioVerifyOtp } from "@/lib/smsGateway";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: "BAD_REQUEST", message: "Yanlış JSON.", details: [] }, { status: 400 });
  }

  const phone =
    body && typeof body === "object" && "phone" in body && typeof body.phone === "string"
      ? body.phone.trim()
      : "";
  const code =
    body && typeof body === "object" && "code" in body && typeof body.code === "string"
      ? body.code.trim()
      : "";

  const challenge = getActiveOtpChallenge(phone);
  if (challenge.status !== 200) {
    return NextResponse.json(
      { code: challenge.code, message: challenge.message, details: [] },
      { status: challenge.status },
    );
  }

  let externalVerified = false;
  if (challenge.externalVerify) {
    externalVerified = await checkTwilioVerifyOtp(phone, code);
  }

  const result = verifyOtpCode(phone, code, { externalVerified });
  if (result.status !== 200) {
    return NextResponse.json(
      { code: result.code, message: result.message, details: [] },
      { status: result.status },
    );
  }

  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://");

  const res = NextResponse.json(result.user, { status: 200 });
  res.cookies.set("session", result.sessionToken, {
    httpOnly: true,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
  });
  return res;
}
