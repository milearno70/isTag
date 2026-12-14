import { NextRequest, NextResponse } from "next/server";
import { cancelUserReservation, getUserBySession } from "@/lib/mockStore";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ reservationId: string }> },
) {
  const user = getUserBySession(request.cookies.get("session")?.value);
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

  return NextResponse.json(result.reservation, { status: 200 });
}
