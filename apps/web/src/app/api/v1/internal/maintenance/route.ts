import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    return NextResponse.json({ code: "CRON_NOT_CONFIGURED", message: "CRON_SECRET konfiqurasiya edilməyib və ya kifayət qədər güclü deyil." }, { status: 503 });
  }

  const suppliedBuffer = Buffer.from(request.headers.get("authorization") ?? "");
  const expectedBuffer = Buffer.from("Bearer " + secret);
  if (suppliedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "İcazə yoxdur." }, { status: 401 });
  }

  try {
    if (!isPrismaPersistenceEnabled()) {
      return NextResponse.json({ code: "DATABASE_DISABLED", message: "PostgreSQL persistence aktiv deyil." }, { status: 503 });
    }
  } catch {
    return NextResponse.json({ code: "DATABASE_DISABLED", message: "PostgreSQL production konfiqurasiyası hazır deyil." }, { status: 503 });
  }

  const expired = await prisma.$queryRaw<Array<{ count: number }>>`SELECT istag_expire_held_bookings() AS count`;
  const completed = await prisma.$queryRaw<Array<{ count: number }>>`SELECT istag_complete_past_bookings() AS count`;

  return NextResponse.json({
    ok: true,
    expiredHolds: Number(expired[0]?.count ?? 0),
    completedBookings: Number(completed[0]?.count ?? 0),
    executedAt: new Date().toISOString(),
  });
}
