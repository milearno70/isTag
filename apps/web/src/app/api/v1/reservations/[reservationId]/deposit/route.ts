import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { startReservationDeposit } from "@/lib/mockStore";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { getPrismaReservation } from "@/lib/prismaRepository";
import { createHostedCheckoutSession, getPaymentGatewayStatus, resolveSafeAppOrigin } from "@/lib/paymentGateway";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ reservationId: string }> },
) {
  const user = await getRequestAppUser(request);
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
    const gateway = getPaymentGatewayStatus();
    let paymentAttemptId: string | undefined;
    if (gateway.mode === "live" && gateway.provider === "epoint") {
      try {
        const attempt = await prisma.paymentAttempt.create({
          data: {
            id: crypto.randomUUID(),
            bookingId: result.reservation.id,
            provider: "epoint",
            grossAmount: (result.reservation.quote.deposit / 100).toFixed(2),
            currency: "AZN",
            status: "CREATED",
            expiresAt: result.reservation.expiresAt ? new Date(result.reservation.expiresAt) : new Date(Date.now() + 15 * 60_000),
          },
          select: { id: true },
        });
        paymentAttemptId = attempt.id;
      } catch {
        return NextResponse.json({ code: "PAYMENT_ATTEMPT_UNAVAILABLE", message: "Ödəniş sessiyasını bazada qeyd etmək mümkün olmadı.", details: [] }, { status: 503 });
      }
    }
    try {
      const session = await createHostedCheckoutSession({
        reservationId: result.reservation.id,
        amountQepik: result.reservation.quote.deposit,
        venueName: result.reservation.venueName,
        date: result.reservation.date,
        lang: "az",
        origin: resolveSafeAppOrigin(request),
        attemptId: paymentAttemptId,
      });
      if (session.provider === "epoint" && paymentAttemptId) {
        await prisma.paymentAttempt.update({
          where: { id: paymentAttemptId },
          data: { providerTxId: session.providerTransactionId, status: "PENDING" },
        });
      }
      const paymentUrl = session.mode === "sandbox"
        ? `/payment/${encodeURIComponent(reservationId)}`
        : session.redirectUrl;
      return NextResponse.json({ paymentUrl }, { status: 200 });
    } catch (error) {
      if (paymentAttemptId) {
        await prisma.paymentAttempt.update({ where: { id: paymentAttemptId }, data: { status: "FAILED" } }).catch(() => undefined);
      }
      return NextResponse.json({ code: "GATEWAY_ERROR", message: error instanceof Error ? error.message : "Ödəniş şlüzü xətası.", details: [] }, { status: 502 });
    }
  }

  if (getPaymentGatewayStatus().mode === "live") {
    return NextResponse.json({ code: "PERSISTENCE_REQUIRED", message: "Canlı ödəniş üçün PostgreSQL persistence aktiv olmalıdır.", details: [] }, { status: 503 });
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
