import { NextRequest, NextResponse } from "next/server";
import { applyPaymentWebhook, getUserBySession, getUserReservation, WEBHOOK_SECRET } from "@/lib/mockStore";

export async function POST(request: NextRequest) {
  const user = getUserBySession(request.cookies.get("session")?.value);
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    reservationId?: string;
    outcome?: "PAID" | "FAILED";
  } | null;

  const reservationId = body?.reservationId ?? "";
  const outcome = body?.outcome === "PAID" ? "PAID" : "FAILED";

  const owned = getUserReservation(user.id, reservationId);
  if (owned.status !== 200) {
    return NextResponse.json(
      { code: owned.status === 403 ? "FORBIDDEN" : "NOT_FOUND", message: owned.message, details: [] },
      { status: owned.status },
    );
  }

  const res = applyPaymentWebhook(WEBHOOK_SECRET, reservationId, outcome);
  if (res.status !== 204) {
    return NextResponse.json({ code: "ERROR", message: res.message, details: [] }, { status: res.status });
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
