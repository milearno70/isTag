import { NextRequest, NextResponse } from "next/server";
import { isValidAzPhone, isValidOtpCode } from "@/lib/reservation";
import { checkTwilioVerifyOtp } from "@/lib/smsGateway";
import { getOrCreateUserByPhone } from "@/lib/mockStore";
import { getUserBySessionAsync } from "@/lib/authSession";
import {
  deleteOtpState,
  getOtpState,
  incrementOtpAttempts,
  saveSession,
} from "@/lib/redisState";
import { verifyHashedOtp } from "@/lib/smsGateway";
import crypto from "node:crypto";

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

  if (!isValidAzPhone(phone) || !isValidOtpCode(code)) {
    return NextResponse.json(
      { code: "INVALID_INPUT", message: "Telefon və ya 6 rəqəmli kod formatı yanlışdır.", details: [] },
      { status: 400 },
    );
  }

  const challenge = await getOtpState(phone);
  if (!challenge) {
    return NextResponse.json(
      { code: "OTP_NOT_FOUND", message: "Bu nömrə üçün aktiv OTP sorğusu yoxdur. Yenidən kod göndərin.", details: [] },
      { status: 400 },
    );
  }
  if (challenge.expiresAt <= Date.now()) {
    await deleteOtpState(phone);
    return NextResponse.json(
      { code: "OTP_EXPIRED", message: "Kodun vaxtı bitib. Zəhmət olmasa yeni kod göndərin.", details: [] },
      { status: 400 },
    );
  }
  if (challenge.attempts >= 5) {
    return NextResponse.json(
      { code: "TOO_MANY_ATTEMPTS", message: "Çox sayda yanlış cəhd. Yeni kod istəyin.", details: [] },
      { status: 429 },
    );
  }

  const externalVerified = challenge.externalVerify
    ? await checkTwilioVerifyOtp(phone, code)
    : undefined;
  const matched = challenge.externalVerify
    ? Boolean(externalVerified)
    : Boolean(challenge.codeHash && verifyHashedOtp(phone, code, challenge.codeHash));

  if (!matched) {
    const attempts = await incrementOtpAttempts(phone);
    return NextResponse.json(
      { code: "INVALID_OTP", message: `Kod yanlışdır (${Math.max(0, 5 - attempts)} cəhd qalıb).`, details: [] },
      { status: 400 },
    );
  }

  await deleteOtpState(phone);
  const user = getOrCreateUserByPhone(phone);
  const sessionToken = crypto.randomUUID();
  await saveSession(sessionToken, user);
  const authenticatedUser = await getUserBySessionAsync(sessionToken);

  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" || request.url.startsWith("https://");
  const res = NextResponse.json(authenticatedUser ?? user, { status: 200 });
  res.cookies.set("session", sessionToken, {
    httpOnly: true,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
  });
  return res;
}
