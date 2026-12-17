import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

async function authorize(request: NextRequest, venueId: string) {
  const user = await getRequestAppUser(request);
  if (!user) return { error: error("UNAUTHORIZED", "Daxil olun.", 401) } as const;
  if (user.role !== "PARTNER") return { error: error("FORBIDDEN", "İş saatlarını yalnız partnyor idarə edə bilər.", 403) } as const;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return { error: error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404) } as const;
  const venue = await prisma.venue.findFirst({ where: { id: venueId, category: "RESTAURANT", OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] }, select: { id: true } });
  if (!venue) return { error: error("FORBIDDEN", "Bu restoranın iş saatlarını dəyişmək icazəniz yoxdur.", 403) } as const;
  return { venue } as const;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "İş saatları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  const items = await prisma.openingHour.findMany({ where: { venueId }, orderBy: { weekday: "asc" } });
  return NextResponse.json({ items });
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "İş saatları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  const hours = body && typeof body === "object" && "hours" in body && Array.isArray(body.hours) ? body.hours : null;
  if (!hours || hours.length < 1 || hours.length > 7) return error("VALIDATION_ERROR", "1-7 iş günü göndərilməlidir.", 422);
  const seen = new Set<number>();
  for (const raw of hours) {
    if (!raw || typeof raw !== "object") return error("VALIDATION_ERROR", "İş saatı sətri düzgün deyil.", 422);
    const item = raw as Record<string, unknown>;
    const weekday = Number(item.weekday);
    const isClosed = item.isClosed === true;
    const opensAt = item.opensAt;
    const closesAt = item.closesAt;
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6 || seen.has(weekday)) return error("INVALID_WEEKDAY", "Həftə günü 0-6 aralığında və unikal olmalıdır.", 422);
    seen.add(weekday);
    if (!isClosed && (typeof opensAt !== "string" || typeof closesAt !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(opensAt) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(closesAt) || closesAt <= opensAt)) {
      return error("INVALID_HOURS", "Açılış və bağlanış vaxtı HH:MM formatında olmalı, bağlanış açılışdan sonra gəlməlidir.", 422);
    }
  }
  const saved = await prisma.$transaction(hours.map((raw) => {
    const item = raw as Record<string, unknown>;
    const weekday = Number(item.weekday);
    const isClosed = item.isClosed === true;
    return prisma.openingHour.upsert({
      where: { venueId_weekday: { venueId, weekday } },
      create: { venueId, weekday, isClosed, opensAt: isClosed ? null : String(item.opensAt), closesAt: isClosed ? null : String(item.closesAt) },
      update: { isClosed, opensAt: isClosed ? null : String(item.opensAt), closesAt: isClosed ? null : String(item.closesAt) },
    });
  }));
  return NextResponse.json({ items: saved });
}
