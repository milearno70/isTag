import { getUserBySessionAsync } from "@/lib/authSession";
import { NextRequest, NextResponse } from "next/server";
import { getUserReservation } from "@/lib/mockStore";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getPrismaReservation } from "@/lib/prismaRepository";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ reservationId: string }> },
) {
  const user = await getUserBySessionAsync(request.cookies.get("session")?.value);
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
  }

  const { reservationId } = await params;
  const result = isPrismaPersistenceEnabled()
    ? await getPrismaReservation(user, reservationId)
    : getUserReservation(user.id, reservationId);
  if (result.status !== 200) {
    return NextResponse.json(
      { code: result.status === 403 ? "FORBIDDEN" : "NOT_FOUND", message: result.message, details: [] },
      { status: result.status },
    );
  }

  return NextResponse.json(result.reservation, { status: 200 });
}
