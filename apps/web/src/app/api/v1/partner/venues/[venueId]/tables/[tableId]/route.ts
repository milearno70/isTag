import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

async function authorize(request: NextRequest, venueId: string) {
  const user = await getRequestAppUser(request);
  if (!user) return { error: error("UNAUTHORIZED", "Daxil olun.", 401) } as const;
  if (user.role !== "PARTNER") return { error: error("FORBIDDEN", "Masa planını yalnız partnyor idarə edə bilər.", 403) } as const;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return { error: error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404) } as const;
  const venue = await prisma.venue.findFirst({ where: { id: venueId, category: "RESTAURANT", OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] }, select: { id: true } });
  if (!venue) return { error: error("FORBIDDEN", "Bu restoranın masalarını idarə etmək icazəniz yoxdur.", 403) } as const;
  return { venue } as const;
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ venueId: string; tableId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Masa idarəetməsi üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId, tableId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Yenilənəcək masa məlumatları tələb olunur.", 422);
  const input = body as Record<string, unknown>;
  const table = await prisma.restaurantTable.findFirst({ where: { id: tableId, venueId } });
  if (!table) return error("NOT_FOUND", "Masa tapılmadı.", 404);
  const data: { name?: string; capacity?: number; minCapacity?: number; area?: string | null; isActive?: boolean } = {};
  if ("name" in input) {
    if (typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 100) return error("INVALID_NAME", "Masa adı 1-100 simvol olmalıdır.", 422);
    data.name = input.name.trim();
  }
  const capacity = "capacity" in input ? Number(input.capacity) : table.capacity;
  const minCapacity = "minCapacity" in input ? Number(input.minCapacity) : table.minCapacity;
  if ("capacity" in input || "minCapacity" in input) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50 || !Number.isInteger(minCapacity) || minCapacity < 1 || minCapacity > capacity) {
      return error("INVALID_CAPACITY", "Masa tutumu 1-50, minimum tutum isə 1 ilə maksimum tutum arasında olmalıdır.", 422);
    }
    const incompatibleBookings = await prisma.tableReservation.count({
      where: {
        tableId,
        status: { in: ["HELD", "CONFIRMED", "SEATED"] },
        endsAt: { gt: new Date() },
        OR: [{ partySize: { gt: capacity } }, { partySize: { lt: minCapacity } }],
      },
    });
    if (incompatibleBookings) return error("ACTIVE_RESERVATIONS_CONFLICT", "Mövcud gələcək rezervasiyaların qonaq sayı yeni tutuma uyğun gəlmir.", 409);
    data.capacity = capacity;
    data.minCapacity = minCapacity;
  }
  if ("area" in input) {
    if (input.area !== null && (typeof input.area !== "string" || input.area.length > 100)) return error("INVALID_AREA", "Masa zonası maksimum 100 simvol ola bilər.", 422);
    data.area = input.area as string | null;
  }
  if ("isActive" in input) {
    if (typeof input.isActive !== "boolean") return error("INVALID_STATE", "isActive boolean olmalıdır.", 422);
    data.isActive = input.isActive;
  }
  const updated = await prisma.restaurantTable.update({ where: { id: table.id }, data });
  return NextResponse.json({ table: updated });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ venueId: string; tableId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Masa idarəetməsi üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId, tableId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  const table = await prisma.restaurantTable.findFirst({ where: { id: tableId, venueId } });
  if (!table) return error("NOT_FOUND", "Masa tapılmadı.", 404);
  const futureReservations = await prisma.tableReservation.count({
    where: { tableId, status: { in: ["HELD", "CONFIRMED", "SEATED"] }, endsAt: { gt: new Date() } },
  });
  if (futureReservations) {
    const updated = await prisma.restaurantTable.update({ where: { id: tableId }, data: { isActive: false } });
    return NextResponse.json({ deactivated: true, table: updated, reason: "ACTIVE_RESERVATIONS_EXIST" });
  }
  const updated = await prisma.restaurantTable.update({ where: { id: tableId }, data: { isActive: false } });
  return NextResponse.json({ deactivated: true, table: updated });
}
