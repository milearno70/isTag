import { getUserBySessionAsync } from "@/lib/authSession";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getPrismaReservation } from "@/lib/prismaRepository";
import { NextRequest, NextResponse } from "next/server";
import { getFirestoreReservationAsCaller, verifyFirebaseBearerToken } from "@/lib/firebaseServerAuth";
import { getUserReservation } from "@/lib/mockStore";
import { createHostedCheckoutSession, resolveSafeAppOrigin } from "@/lib/paymentGateway";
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
    const user = await getUserBySessionAsync(request.cookies.get("session")?.value);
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

  try {
    const session = await createHostedCheckoutSession({
      reservationId: authoritativeReservation.id,
      amountQepik: authoritativeReservation.deposit,
      venueName: authoritativeReservation.venueName,
      date: authoritativeReservation.date,
      lang,
      origin: resolveSafeAppOrigin(request),
    });

    return NextResponse.json(session, { status: 200 });
  } catch (err) {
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
