import { NextRequest, NextResponse } from "next/server";
import { isValidAzPhone } from "@/lib/reservation";
import { dispatchOtpViaSmsGateway } from "@/lib/smsGateway";
import { claimOtpResend, consumeRateLimit, saveOtpState } from "@/lib/redisState";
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
  if (!isValidAzPhone(phone)) {
    return NextResponse.json(
      { code: "INVALID_PHONE", message: "Telefon nömrəsi +994XXXXXXXXX formatında olmalıdır.", details: [] },
      { status: 400 },
    );
  }

  const clientIp = request.headers.get("cf-connecting-ip")?.trim() || "unknown";
  const ipKey = crypto.createHash("sha256").update(clientIp).digest("hex");
  const phoneKey = crypto.createHash("sha256").update(phone).digest("hex");
  let allowed: boolean;
  try {
    const [ipAllowed, phoneAllowed] = await Promise.all([
      consumeRateLimit(`otp:request:ip:${ipKey}`, 20, 15 * 60),
      consumeRateLimit(`otp:request:phone:${phoneKey}`, 5, 60 * 60),
    ]);
    allowed = ipAllowed && phoneAllowed;
  } catch {
    return NextResponse.json(
      { code: "AUTH_STORAGE_UNAVAILABLE", message: "Təsdiq xidməti hazırda əlçatan deyil.", details: [] },
      { status: 503 },
    );
  }
  if (!allowed) {
    return NextResponse.json(
      { code: "TOO_MANY_REQUESTS", message: "OTP sorğuları üçün limitə çatmısınız. Bir az sonra yenidən cəhd edin.", details: [] },
      { status: 429 },
    );
  }

  let resendTtl: number;
  try {
    resendTtl = await claimOtpResend(phone, 60);
  } catch {
    return NextResponse.json(
      { code: "AUTH_STORAGE_UNAVAILABLE", message: "Təsdiq xidməti hazırda əlçatan deyil.", details: [] },
      { status: 503 },
    );
  }
  if (resendTtl > 0) {
    return NextResponse.json(
      { code: "TOO_MANY_REQUESTS", message: `Yeni kod üçün ${resendTtl} saniyə gözləyin.`, details: [] },
      { status: 429 },
    );
  }

  let dispatch: Awaited<ReturnType<typeof dispatchOtpViaSmsGateway>>;
  try {
    dispatch = await dispatchOtpViaSmsGateway(phone);
  } catch {
    return NextResponse.json(
      { code: "SMS_PROVIDER_NOT_CONFIGURED", message: "SMS təsdiq xidməti düzgün konfiqurasiya edilməyib.", details: [] },
      { status: 503 },
    );
  }
  if (!dispatch.ok) {
    return NextResponse.json(
      { code: "SMS_DELIVERY_FAILED", message: dispatch.message, details: [] },
      { status: 502 },
    );
  }

  try {
    await saveOtpState(
      phone,
      {
        codeHash: dispatch.codeHash,
        externalVerify: dispatch.externalVerify,
        expiresAt: Date.now() + 5 * 60_000,
        attempts: 0,
      },
      60,
    );
  } catch {
    return NextResponse.json(
      { code: "AUTH_STORAGE_UNAVAILABLE", message: "Təsdiq kodu saxlanıla bilmədi. Yenidən cəhd edin.", details: [] },
      { status: 503 },
    );
  }

  return NextResponse.json(
    {
      resendAfterSeconds: 60,
      mode: dispatch.mode,
      provider: dispatch.provider,
      smsSent: dispatch.mode === "live",
    },
    { status: 202 },
  );
}
