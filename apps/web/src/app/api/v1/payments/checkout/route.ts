import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { getPrismaReservation } from "@/lib/prismaRepository";
import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getFirestoreReservationAsCaller, verifyFirebaseBearerToken } from "@/lib/firebaseServerAuth";
import { getUserReservation } from "@/lib/mockStore";
import { createHostedCheckoutSession, getPaymentGatewayStatus, resolveSafeAppOrigin } from "@/lib/paymentGateway";
import { getRemainingSeconds } from "@/lib/reservation";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    reservationId?: string;
    lang?: "az" | "en" | "ru";
  } | null;

  const reservationId = typeof body?.reservationId === "string" ? body.reservationId.trim() : "";
  const lang = body?.lang === "en" || body?.lang === "ru" ? body.lang : "az";
  if (!reservationId) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "reservationId tələb olunur.", details: [] },
      { status: 400 },
    );
  }

  let authoritativeReservation: {
    id: string;
    venueName: string;
    date: string;
    deposit: number;
    status: string;
    expiresAt?: string;
  } | null = null;

  // 1. Authenticate via Firebase ID token (Firestore reservations) or OTP session cookie (mockStore reservations)
  const fbCaller = isPrismaPersistenceEnabled() ? null : await verifyFirebaseBearerToken(request.headers.get("authorization"));
  if (fbCaller) {
    const fsReservation = await getFirestoreReservationAsCaller(fbCaller.idToken, reservationId);
    if (fsReservation && fsReservation.ownerId === fbCaller.uid) {
      authoritativeReservation = {
        id: fsReservation.id,
        venueName: fsReservation.venueName,
        date: fsReservation.date,
        deposit: fsReservation.deposit,
        status: fsReservation.status,
        expiresAt: fsReservation.expiresAt,
      };
    }
  }

  if (!authoritativeReservation) {
    const user = await getRequestAppUser(request);
    if (!user) {
      return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
    }
    const owned = isPrismaPersistenceEnabled()
      ? await getPrismaReservation(user, reservationId)
      : getUserReservation(user.id, reservationId);
    if (owned.status !== 200) {
      return NextResponse.json(
        { code: owned.status === 403 ? "FORBIDDEN" : "NOT_FOUND", message: owned.message, details: [] },
        { status: owned.status },
      );
    }
    authoritativeReservation = {
      id: owned.reservation.id,
      venueName: owned.reservation.venueName,
      date: owned.reservation.date,
      deposit: owned.reservation.quote.deposit,
      status: owned.reservation.status,
      expiresAt: owned.reservation.expiresAt,
    };
  }

  if (
    authoritativeReservation.status === "EXPIRED" ||
    (authoritativeReservation.status === "HELD" &&
      authoritativeReservation.expiresAt &&
      getRemainingSeconds(authoritativeReservation.expiresAt) <= 0)
  ) {
    return NextResponse.json(
      { code: "HOLD_EXPIRED", message: "15 dəqiqəlik hold müddəti bitib.", details: [] },
      { status: 410 },
    );
  }

  if (authoritativeReservation.status !== "HELD") {
    return NextResponse.json(
      { code: "CONFLICT", message: "Yalnız HELD statuslu bron ödənilə bilər.", details: [] },
      { status: 409 },
    );
  }

  const gateway = getPaymentGatewayStatus();
  if (gateway.mode === "live" && !isPrismaPersistenceEnabled()) {
    return NextResponse.json({ code: "PERSISTENCE_REQUIRED", message: "Canlı ödəniş üçün PostgreSQL persistence aktiv olmalıdır.", details: [] }, { status: 503 });
  }

  let paymentAttemptId: string | undefined;
  if (gateway.mode === "live" && gateway.provider === "epoint") {
    try {
      const attempt = await prisma.paymentAttempt.create({
        data: {
          id: crypto.randomUUID(),
          bookingId: authoritativeReservation.id,
          provider: "epoint",
          grossAmount: (authoritativeReservation.deposit / 100).toFixed(2),
          currency: "AZN",
          status: "CREATED",
          expiresAt: authoritativeReservation.expiresAt ? new Date(authoritativeReservation.expiresAt) : new Date(Date.now() + 15 * 60_000),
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
      reservationId: authoritativeReservation.id,
      amountQepik: authoritativeReservation.deposit,
      venueName: authoritativeReservation.venueName,
      date: authoritativeReservation.date,
      lang,
      origin: resolveSafeAppOrigin(request),
      attemptId: paymentAttemptId,
    });
    if (session.provider === "epoint" && paymentAttemptId) {
      await prisma.paymentAttempt.update({
        where: { id: paymentAttemptId },
        data: { providerTxId: session.providerTransactionId, status: "PENDING" },
      });
      return NextResponse.json({ provider: session.provider, mode: session.mode, redirectUrl: session.redirectUrl }, { status: 200 });
    }

    return NextResponse.json(session, { status: 200 });
  } catch (err) {
    if (paymentAttemptId) {
      await prisma.paymentAttempt.update({ where: { id: paymentAttemptId }, data: { status: "FAILED" } }).catch(() => undefined);
    }
    return NextResponse.json(
      {
        code: "GATEWAY_ERROR",
        message: err instanceof Error ? err.message : "Ödəniş şlüzü xətası.",
        details: [],
      },
      { status: 502 },
    );
  }
}
