import { getUserBySessionAsync } from "@/lib/authSession";
import { NextRequest, NextResponse } from "next/server";
import { cancelUserReservation, getReservationLockToken } from "@/lib/mockStore";
import { releaseReservationLock } from "@/lib/redisState";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ reservationId: string }> },
) {
  const user = await getUserBySessionAsync(request.cookies.get("session")?.value);
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
  }

  const { reservationId } = await params;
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
