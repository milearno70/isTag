import { NextRequest, NextResponse } from "next/server";
import { applyPaymentWebhook } from "@/lib/mockStore";

export async function POST(request: NextRequest) {
  const sig = request.headers.get("X-Signature");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: "BAD_REQUEST", message: "Yanlış JSON.", details: [] }, { status: 400 });
  }

  const reservationId =
    body && typeof body === "object" && "reservationId" in body && typeof body.reservationId === "string"
      ? body.reservationId
      : "";
  const outcome =
    body && typeof body === "object" && "outcome" in body && body.outcome === "PAID" ? "PAID" : "FAILED";

  if (!reservationId) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "reservationId tələb olunur.", details: [] },
      { status: 400 },
    );
  }

  const result = applyPaymentWebhook(sig, reservationId, outcome);
  if (result.status !== 204) {
    return NextResponse.json(
      { code: result.status === 401 ? "UNAUTHORIZED" : "NOT_FOUND", message: result.message, details: [] },
      { status: result.status },
    );
  }

  return new NextResponse(null, { status: 204 });
}
