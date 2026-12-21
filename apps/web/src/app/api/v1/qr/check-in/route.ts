import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "QR check-in üçün daxil olun.", 401);
  if (user.role !== "PARTNER") return error("FORBIDDEN", "QR check-in yalnız restoran əməkdaşları üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "QR check-in üçün PostgreSQL aktiv olmalıdır.", 503);

  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  const token = body && typeof body === "object" && "token" in body && typeof body.token === "string" ? body.token.trim() : "";
  if (!/^[a-f0-9]{64}$/i.test(token)) return error("INVALID_QR", "QR token düzgün deyil.", 422);

  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const qr = await prisma.qRCheckIn.findUnique({
    where: { tokenHash },
    include: {
      tableReservation: {
        include: { venue: { select: { ownerId: true, staff: { select: { id: true } } } }, table: { select: { name: true } } },
      },
    },
  });
  if (!qr) return error("INVALID_QR", "QR kod tapılmadı.", 404);
  const reservation = qr.tableReservation;
  const authorized = reservation.venue.ownerId === dbUser.id || reservation.venue.staff.some((member) => member.id === dbUser.id);
  if (!authorized) return error("FORBIDDEN", "Bu rezervasiyanın restoranına giriş icazəniz yoxdur.", 403);
  const checkedInAt = new Date();
  const result = await prisma.$transaction(async (tx) => {
    // Serialize check-in against customer/partner cancellation and concurrent scans.
    // Lock the reservation first; all state decisions are made again after acquiring it.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM table_reservations
      WHERE id = ${reservation.id}::uuid
      FOR UPDATE
    `;
    if (!locked.length) return { kind: "NOT_FOUND" as const };

    const current = await tx.tableReservation.findUnique({
      where: { id: reservation.id },
      select: { status: true, endsAt: true },
    });
    if (!current) return { kind: "NOT_FOUND" as const };
    if (qr.checkedInAt) return { kind: "ALREADY_CHECKED_IN" as const };
    const currentQr = await tx.qRCheckIn.findUnique({
      where: { id: qr.id },
      select: { checkedInAt: true },
    });
    if (currentQr?.checkedInAt) return { kind: "ALREADY_CHECKED_IN" as const };
    if (current.status !== "CONFIRMED") return { kind: "INVALID_RESERVATION_STATE" as const };
    if (current.endsAt <= checkedInAt) return { kind: "RESERVATION_ENDED" as const };

    const consumed = await tx.qRCheckIn.updateMany({
      where: { id: qr.id, checkedInAt: null },
      data: { checkedInAt, checkedInById: dbUser.id },
    });
    if (!consumed.count) return { kind: "ALREADY_CHECKED_IN" as const };

    const seated = await tx.tableReservation.updateMany({
      where: { id: reservation.id, status: "CONFIRMED" },
      data: { status: "SEATED" },
    });
    if (!seated.count) throw new Error("QR_CHECK_IN_RESERVATION_STATE_CHANGED");
    await tx.tableReservationAudit.create({
      data: {
        reservationId: reservation.id,
        actorUserId: dbUser.id,
        action: "QR_CHECK_IN",
        fromStatus: "CONFIRMED",
        toStatus: "SEATED",
        metadata: { source: "QR" },
      },
    });
    return { kind: "CHECKED_IN" as const };
  });

  if (result.kind === "NOT_FOUND") return error("NOT_FOUND", "Rezervasiya tapılmadı.", 404);
  if (result.kind === "ALREADY_CHECKED_IN") return error("ALREADY_CHECKED_IN", "Bu QR kod artıq istifadə olunub.", 409);
  if (result.kind === "INVALID_RESERVATION_STATE") return error("INVALID_RESERVATION_STATE", "Yalnız təsdiqlənmiş rezervasiyalar check-in edilə bilər.", 409);
  if (result.kind === "RESERVATION_ENDED") return error("RESERVATION_ENDED", "Rezervasiyanın vaxtı bitib.", 409);
  return NextResponse.json({
    checkedIn: true,
    checkedInAt: checkedInAt.toISOString(),
    bookingCode: reservation.bookingCode,
    table: reservation.table.name,
  });
}
