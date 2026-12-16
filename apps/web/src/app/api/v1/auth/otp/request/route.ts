import { NextRequest, NextResponse } from "next/server";
import { isValidAzPhone } from "@/lib/reservation";
import { dispatchOtpViaSmsGateway } from "@/lib/smsGateway";
import { getOtpResendTtl, saveOtpState } from "@/lib/redisState";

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

  const resendTtl = await getOtpResendTtl(phone);
  if (resendTtl > 0) {
    return NextResponse.json(
      { code: "TOO_MANY_REQUESTS", message: `Yeni kod üçün ${resendTtl} saniyə gözləyin.`, details: [] },
      { status: 429 },
    );
  }

  const dispatch = await dispatchOtpViaSmsGateway(phone);
  if (!dispatch.ok) {
    return NextResponse.json(
      { code: "SMS_DELIVERY_FAILED", message: dispatch.message, details: [] },
      { status: 502 },
    );
  }

  await saveOtpState(
    phone,
    {
      codeHash: dispatch.codeHash,
      externalVerify: dispatch.externalVerify,
      expiresAt: Date.now() + 120_000,
      attempts: 0,
    },
    60,
  );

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
