import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getPrismaHallAvailability } from "@/lib/prismaRepository";
import { getHallAvailabilityRange } from "@/lib/mockStore";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ hallId: string }> },
) {
  const { hallId } = await params;
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");

  if (!from || !to) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "from və to tarixləri tələb olunur.", details: [] },
      { status: 400 },
    );
  }

  const availability = isPrismaPersistenceEnabled()
    ? await getPrismaHallAvailability(hallId, from, to)
    : getHallAvailabilityRange(hallId, from, to);
  if (!availability) {
    return NextResponse.json(
      { code: "NOT_FOUND", message: "Zal tapılmadı.", details: [] },
      { status: 404 },
    );
  }

  return NextResponse.json(availability, { status: 200 });
}
