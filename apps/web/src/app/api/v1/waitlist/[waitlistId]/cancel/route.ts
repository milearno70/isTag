import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ waitlistId: string }> },
) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Gözləmə siyahısından çıxmaq üçün daxil olun.", 401);
  if (user.role !== "CUSTOMER") return error("FORBIDDEN", "Bu əməliyyat yalnız müştərilər üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Waitlist üçün PostgreSQL aktiv olmalıdır.", 503);

  const { waitlistId } = await params;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "İstifadəçi tapılmadı.", 404);

  const result = await prisma.$transaction(async (tx) => {
    // Keep lock order consistent with acceptance and expiry maintenance:
    // waitlist row first, then its temporary table reservation.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM waitlist_entries
      WHERE id = ${waitlistId}::uuid
        AND user_id = ${dbUser.id}::uuid
      FOR UPDATE
    `;
    if (!locked.length) return { kind: "not-found" as const };

    const entry = await tx.waitlistEntry.findFirst({
      where: { id: waitlistId, userId: dbUser.id },
      select: { id: true, status: true },
    });
    if (!entry) return { kind: "not-found" as const };
    if (entry.status === "CANCELLED") return { kind: "cancelled" as const };
    if (entry.status !== "WAITING" && entry.status !== "OFFERED") {
      return { kind: "invalid-state" as const, status: entry.status };
    }

    if (entry.status === "OFFERED") {
      // Releasing an unaccepted offer must free its temporary table hold atomically.
      await tx.tableReservation.updateMany({
        where: {
          idempotencyKey: `waitlist:${entry.id}`,
          userId: dbUser.id,
          status: "HELD",
        },
        data: { status: "CANCELLED", expiresAt: null },
      });
    }

    const changed = await tx.waitlistEntry.updateMany({
      where: { id: entry.id, userId: dbUser.id, status: entry.status },
      data: { status: "CANCELLED", offeredTableId: null, offerExpiresAt: null },
    });
    if (!changed.count) return { kind: "invalid-state" as const, status: "CHANGED" };
    return { kind: "cancelled" as const };
  });

  if (result.kind === "not-found") return error("NOT_FOUND", "Gözləmə siyahısı qeydi tapılmadı.", 404);
  if (result.kind === "invalid-state") {
    return error("INVALID_STATE", `Bu gözləmə qeydi ${result.status} vəziyyətində ləğv edilə bilməz.`, 409);
  }
  return NextResponse.json({ cancelled: true, waitlistId });
}
