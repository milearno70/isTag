import { getUserBySessionAsync } from "@/lib/authSession";
import { NextRequest, NextResponse } from "next/server";
import { cancelUserReservation, getReservationLockToken } from "@/lib/mockStore";
import { releaseReservationLock } from "@/lib/redisState";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { cancelPrismaReservation } from "@/lib/prismaRepository";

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
    try {
      const reservation = await cancelPrismaReservation(user, reservationId);
      return NextResponse.json(reservation, { status: 200 });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Database cancellation failed";
      const status = /P0002|not found/i.test(message) ? 404 : /P0001|cannot|ləğv/i.test(message) ? 409 : 422;
      return NextResponse.json(
        { code: status === 404 ? "NOT_FOUND" : status === 409 ? "CONFLICT" : "UNPROCESSABLE", message: status === 404 ? "Rezervasiya tapılmadı." : status === 409 ? "Bu rezervasiya artıq ləğv edilə bilməz." : "Rezervasiya ləğv edilə bilmədi.", details: [] },
        { status },
      );
    }
  }

  const result = cancelUserReservation(user.id, reservationId);
  if (result.status !== 200) {
    return NextResponse.json(
      {
        code: result.status === 403 ? "FORBIDDEN" : result.status === 404 ? "NOT_FOUND" : "CONFLICT",
        message: result.message,
        details: [],
      },
      { status: result.status },
    );
  }

  const token = getReservationLockToken(user.id, reservationId);
  if (token) {
    await releaseReservationLock(
      [
        `istag:lock:hall:${result.reservation.hallId}:${result.reservation.date}:FULL_DAY`,
        `istag:lock:hall:${result.reservation.hallId}:${result.reservation.date}:DAY`,
        `istag:lock:hall:${result.reservation.hallId}:${result.reservation.date}:EVENING`,
      ],
      token,
    );
  }

  return NextResponse.json(result.reservation, { status: 200 });
}
