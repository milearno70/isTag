import { NextRequest, NextResponse } from "next/server";
import { isValidAzPhone, isValidOtpCode } from "@/lib/reservation";
import { checkTwilioVerifyOtp } from "@/lib/smsGateway";
import { getOrCreateUserByPhone } from "@/lib/mockStore";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getUserBySessionAsync } from "@/lib/authSession";
import {
  consumeOtpState,
  consumeRateLimit,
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

  const clientIp = request.headers.get("cf-connecting-ip")?.trim() || "unknown";
  const ipKey = crypto.createHash("sha256").update(clientIp).digest("hex");
  const phoneKey = crypto.createHash("sha256").update(phone).digest("hex");
  let allowed: boolean;
  try {
    const [ipAllowed, phoneAllowed] = await Promise.all([
      consumeRateLimit(`otp:verify:ip:${ipKey}`, 30, 15 * 60),
      consumeRateLimit(`otp:verify:phone:${phoneKey}`, 15, 60 * 60),
    ]);
    allowed = ipAllowed && phoneAllowed;
  } catch {
    return NextResponse.json({ code: "AUTH_STORAGE_UNAVAILABLE", message: "Təsdiq xidməti hazırda əlçatan deyil.", details: [] }, { status: 503 });
  }
  if (!allowed) {
    return NextResponse.json({ code: "TOO_MANY_ATTEMPTS", message: "OTP yoxlama limitinə çatmısınız. Bir az sonra yenidən cəhd edin.", details: [] }, { status: 429 });
  }

  let challenge: Awaited<ReturnType<typeof getOtpState>>;
  try {
    challenge = await getOtpState(phone);
  } catch {
    return NextResponse.json({ code: "AUTH_STORAGE_UNAVAILABLE", message: "Təsdiq xidməti hazırda əlçatan deyil.", details: [] }, { status: 503 });
  }
  if (!challenge) {
    return NextResponse.json(
      { code: "OTP_NOT_FOUND", message: "Bu nömrə üçün aktiv OTP sorğusu yoxdur. Yenidən kod göndərin.", details: [] },
      { status: 400 },
    );
  }
  if (challenge.expiresAt <= Date.now()) {
    try {
      await consumeOtpState(phone);
    } catch {
      return NextResponse.json({ code: "AUTH_STORAGE_UNAVAILABLE", message: "Təsdiq xidməti hazırda əlçatan deyil.", details: [] }, { status: 503 });
    }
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

  let attempts: number;
  try {
    attempts = await incrementOtpAttempts(phone);
  } catch {
    return NextResponse.json({ code: "AUTH_STORAGE_UNAVAILABLE", message: "Təsdiq xidməti hazırda əlçatan deyil.", details: [] }, { status: 503 });
  }
  if (attempts === 0) {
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
    return NextResponse.json(
      { code: "INVALID_OTP", message: `Kod yanlışdır (${Math.max(0, 5 - attempts)} cəhd qalıb).`, details: [] },
      { status: 400 },
    );
  }

  const sessionToken = crypto.randomUUID();
  const persistenceEnabled = isPrismaPersistenceEnabled();
  const user = persistenceEnabled
    ? { id: crypto.randomUUID(), phone, name: `Host ${phone.slice(-4)}`, role: "CUSTOMER" as const }
    : getOrCreateUserByPhone(phone);
  let authenticatedUser: Awaited<ReturnType<typeof getUserBySessionAsync>>;
  try {
    const consumed = await consumeOtpState(phone);
    if (!consumed) {
      return NextResponse.json({ code: "OTP_ALREADY_USED", message: "Təsdiq kodu artıq istifadə olunub.", details: [] }, { status: 409 });
    }
    await saveSession(sessionToken, user);
    authenticatedUser = await getUserBySessionAsync(sessionToken);
  } catch {
    return NextResponse.json({ code: "AUTH_STORAGE_UNAVAILABLE", message: "Sessiya yaradıla bilmədi. Yenidən cəhd edin.", details: [] }, { status: 503 });
  }

  if (!authenticatedUser) {
    return NextResponse.json({ code: "AUTH_STORAGE_UNAVAILABLE", message: "Sessiya təsdiqlənə bilmədi.", details: [] }, { status: 503 });
  }

  // Never derive cookie security attributes from untrusted forwarded headers.
  const secureCookie = process.env.NODE_ENV === "production";
  const res = NextResponse.json(authenticatedUser, { status: 200 });
  res.cookies.set("session", sessionToken, {
    httpOnly: true,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
    sameSite: "lax",
    secure: secureCookie,
  });
  return res;
}
