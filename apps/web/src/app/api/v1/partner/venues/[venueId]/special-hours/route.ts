import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

async function authorize(request: NextRequest, venueId: string) {
  const user = await getRequestAppUser(request);
  if (!user) return { error: error("UNAUTHORIZED", "Daxil olun.", 401) } as const;
  if (user.role !== "PARTNER") return { error: error("FORBIDDEN", "Xüsusi iş saatlarını yalnız partnyor idarə edə bilər.", 403) } as const;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return { error: error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404) } as const;
  const venue = await prisma.venue.findFirst({ where: { id: venueId, category: "RESTAURANT", OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] }, select: { id: true } });
  if (!venue) return { error: error("FORBIDDEN", "Bu restoranın xüsusi iş saatlarını dəyişmək icazəniz yoxdur.", 403) } as const;
  return { venue } as const;
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Xüsusi iş saatları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  const from = parseDate(request.nextUrl.searchParams.get("from") ?? "");
  const to = parseDate(request.nextUrl.searchParams.get("to") ?? "");
  if (request.nextUrl.searchParams.has("from") && !from || request.nextUrl.searchParams.has("to") && !to) return error("INVALID_DATE", "Tarix YYYY-MM-DD formatında olmalıdır.", 400);
  const items = await prisma.specialOpeningHour.findMany({
    where: { venueId, ...(from || to ? { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}) },
    orderBy: { date: "asc" },
  });
  return NextResponse.json({ items });
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Xüsusi iş saatları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Xüsusi tarix məlumatları tələb olunur.", 422);
  const input = body as Record<string, unknown>;
  const date = typeof input.date === "string" ? parseDate(input.date) : null;
  const isClosed = input.isClosed === true;
  const opensAt = input.opensAt;
  const closesAt = input.closesAt;
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 250) : null;
  if (!date) return error("INVALID_DATE", "Tarix YYYY-MM-DD formatında olmalıdır.", 422);
  if (!isClosed && (typeof opensAt !== "string" || typeof closesAt !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(opensAt) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(closesAt) || closesAt <= opensAt)) {
    return error("INVALID_HOURS", "Açılış və bağlanış vaxtı HH:MM formatında olmalıdır.", 422);
  }
  const item = await prisma.specialOpeningHour.upsert({
    where: { venueId_date: { venueId, date } },
    create: { venueId, date, isClosed, opensAt: isClosed ? null : opensAt as string, closesAt: isClosed ? null : closesAt as string, note },
    update: { isClosed, opensAt: isClosed ? null : opensAt as string, closesAt: isClosed ? null : closesAt as string, note },
  });
  return NextResponse.json({ item });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Xüsusi iş saatları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  const date = parseDate(request.nextUrl.searchParams.get("date") ?? "");
  if (!date) return error("INVALID_DATE", "Silinəcək tarix YYYY-MM-DD formatında olmalıdır.", 422);
  const result = await prisma.specialOpeningHour.deleteMany({ where: { venueId, date } });
  return NextResponse.json({ removed: result.count > 0 });
}
