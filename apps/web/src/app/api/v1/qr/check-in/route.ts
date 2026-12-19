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
  // Report a consumed QR before checking reservation state: a successful check-in
  // moves the reservation to SEATED, so checking state first mislabels replays.
  if (qr.checkedInAt) return error("ALREADY_CHECKED_IN", "Bu QR kod artıq istifadə olunub.", 409);
  if (reservation.status !== "CONFIRMED") return error("INVALID_RESERVATION_STATE", "Yalnız təsdiqlənmiş rezervasiyalar check-in edilə bilər.", 409);

  const checkedInAt = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.qRCheckIn.updateMany({
      where: { id: qr.id, checkedInAt: null },
      data: { checkedInAt, checkedInById: dbUser.id },
    });
    if (!updated.count) return false;
    await tx.tableReservation.update({ where: { id: reservation.id }, data: { status: "SEATED" } });
    return true;
  });
  if (!result) return error("ALREADY_CHECKED_IN", "Bu QR kod artıq istifadə olunub.", 409);
  return NextResponse.json({
    checkedIn: true,
    checkedInAt: checkedInAt.toISOString(),
    bookingCode: reservation.bookingCode,
    table: reservation.table.name,
  });
}
