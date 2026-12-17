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
  return { dbUser, venue } as const;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Masa idarəetməsi üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  const tables = await prisma.restaurantTable.findMany({
    where: { venueId },
    include: { _count: { select: { reservations: true } } },
    orderBy: [{ isActive: "desc" }, { capacity: "asc" }, { name: "asc" }],
  });
  return NextResponse.json({ items: tables });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Masa idarəetməsi üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Masa məlumatları tələb olunur.", 422);
  const data = body as Record<string, unknown>;
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const capacity = Number(data.capacity);
  const minCapacity = Number(data.minCapacity ?? 1);
  const area = typeof data.area === "string" ? data.area.trim().slice(0, 100) : null;
  if (name.length < 1 || name.length > 100 || !Number.isInteger(capacity) || capacity < 1 || capacity > 50 ||
      !Number.isInteger(minCapacity) || minCapacity < 1 || minCapacity > capacity) {
    return error("VALIDATION_ERROR", "Masa adı, minimum və maksimum tutum düzgün deyil.", 422);
  }
  try {
    const table = await prisma.restaurantTable.create({ data: { venueId, name, capacity, minCapacity, area } });
    return NextResponse.json({ table }, { status: 201 });
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") return error("DUPLICATE_TABLE", "Bu adda masa artıq mövcuddur.", 409);
    throw err;
  }
}
