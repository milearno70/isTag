import { NextRequest, NextResponse } from "next/server";
import { requestOtpCode } from "@/lib/mockStore";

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

  const result = requestOtpCode(phone);
  if (result.status !== 202) {
    return NextResponse.json(
      { code: result.code, message: result.message, details: [] },
      { status: result.status },
    );
  }

  return NextResponse.json({ resendAfterSeconds: result.resendAfterSeconds }, { status: 202 });
}
