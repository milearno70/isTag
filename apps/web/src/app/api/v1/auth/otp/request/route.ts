import { NextRequest, NextResponse } from "next/server";
import { checkOtpRequestAllowed, requestOtpCode } from "@/lib/mockStore";
import { dispatchOtpViaSmsGateway } from "@/lib/smsGateway";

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

  const allowed = checkOtpRequestAllowed(phone);
  if (!allowed.ok) {
    return NextResponse.json(
      { code: allowed.code, message: allowed.message, details: [] },
      { status: allowed.status },
    );
  }

  const dispatch = await dispatchOtpViaSmsGateway(phone);
  if (!dispatch.ok) {
    return NextResponse.json(
      { code: "SMS_DELIVERY_FAILED", message: dispatch.message, details: [] },
      { status: 502 },
    );
  }

  const result = requestOtpCode(phone, {
    customCodeHash: dispatch.codeHash,
    externalVerify: dispatch.externalVerify,
  });

  if (result.status !== 202) {
    return NextResponse.json(
      { code: result.code, message: result.message, details: [] },
      { status: result.status },
    );
  }

  return NextResponse.json(
    {
      resendAfterSeconds: result.resendAfterSeconds,
      mode: dispatch.mode,
      provider: dispatch.provider,
      smsSent: dispatch.mode === "live",
    },
    { status: 202 },
  );
}
