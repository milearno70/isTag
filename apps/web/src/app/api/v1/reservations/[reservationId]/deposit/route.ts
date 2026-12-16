import { getUserBySessionAsync } from "@/lib/authSession";
import { NextRequest, NextResponse } from "next/server";
import { startReservationDeposit } from "@/lib/mockStore";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getPrismaReservation } from "@/lib/prismaRepository";
import { createHostedCheckoutSession, resolveSafeAppOrigin } from "@/lib/paymentGateway";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ reservationId: string }> },
) {
  const user = await getUserBySessionAsync(request.cookies.get("session")?.value);
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
  }

  const { reservationId } = await params;
  if (isPrismaPersistenceEnabled()) {
    const result = await getPrismaReservation(user, reservationId);
    if (result.status !== 200) {
      return NextResponse.json(
        { code: result.status === 403 ? "FORBIDDEN" : "NOT_FOUND", message: result.message, details: [] },
        { status: result.status },
      );
    }
    if (result.reservation.status === "EXPIRED" || (result.reservation.status === "HELD" && result.reservation.expiresAt && Date.parse(result.reservation.expiresAt) <= Date.now())) {
      return NextResponse.json({ code: "HOLD_EXPIRED", message: "15 dəqiqəlik hold müddəti bitib.", details: [] }, { status: 410 });
    }
    if (result.reservation.status !== "HELD") {
      return NextResponse.json({ code: "CONFLICT", message: "Yalnız HELD statuslu bron ödənilə bilər.", details: [] }, { status: 409 });
    }
    try {
      const session = await createHostedCheckoutSession({
        reservationId: result.reservation.id,
        amountQepik: result.reservation.quote.deposit,
        venueName: result.reservation.venueName,
        date: result.reservation.date,
        lang: "az",
        origin: resolveSafeAppOrigin(request),
      });
      const paymentUrl = session.mode === "sandbox"
        ? `/payment/${encodeURIComponent(reservationId)}`
        : session.redirectUrl;
      return NextResponse.json({ paymentUrl }, { status: 200 });
    } catch (error) {
      return NextResponse.json({ code: "GATEWAY_ERROR", message: error instanceof Error ? error.message : "Ödəniş şlüzü xətası.", details: [] }, { status: 502 });
    }
  }

  const result = startReservationDeposit(user.id, reservationId);
  if (result.status !== 200) {
    return NextResponse.json(
      {
        code:
          result.status === 410
            ? "HOLD_EXPIRED"
            : result.status === 403
              ? "FORBIDDEN"
              : result.status === 404
                ? "NOT_FOUND"
                : "CONFLICT",
        message: result.message,
        details: [],
      },
      { status: result.status },
    );
  }

  return NextResponse.json({ paymentUrl: result.paymentUrl }, { status: 200 });
}
