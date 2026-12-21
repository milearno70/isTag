import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { isValidOpeningTimeRange, isValidTimeZone } from "@/lib/openingHours";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

async function authorize(request: NextRequest, venueId: string) {
  const user = await getRequestAppUser(request);
  if (!user) return { error: error("UNAUTHORIZED", "Daxil olun.", 401) } as const;
  if (user.role !== "PARTNER") return { error: error("FORBIDDEN", "İş saatlarını yalnız partnyor idarə edə bilər.", 403) } as const;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return { error: error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404) } as const;
  const venue = await prisma.venue.findFirst({ where: { id: venueId, category: "RESTAURANT", OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] }, select: { id: true, timeZone: true } });
  if (!venue) return { error: error("FORBIDDEN", "Bu restoranın iş saatlarını dəyişmək icazəniz yoxdur.", 403) } as const;
  return { venue } as const;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "İş saatları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  const items = await prisma.openingHour.findMany({ where: { venueId }, orderBy: { weekday: "asc" } });
  return NextResponse.json({ items, timeZone: auth.venue.timeZone });
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "İş saatları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorize(request, venueId);
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  const input = body && typeof body === "object" ? body as Record<string, unknown> : null;
  const hours = input && Array.isArray(input.hours) ? input.hours : null;
  const timeZone = input && typeof input.timeZone === "string" ? input.timeZone : auth.venue.timeZone;
  if (!isValidTimeZone(timeZone)) return error("INVALID_TIME_ZONE", "IANA time zone düzgün deyil.", 422);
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
    if (!isClosed && !isValidOpeningTimeRange(opensAt, closesAt)) {
      return error("INVALID_HOURS", "Vaxtlar HH:MM formatında və fərqli olmalıdır. Bağlanışın açılışdan əvvəl olması gecəyarısından sonrakı bağlanmanı bildirir.", 422);
    }
  }
  const saved = await prisma.$transaction(async (tx) => {
    if (timeZone !== auth.venue.timeZone) await tx.venue.update({ where: { id: venueId }, data: { timeZone } });
    return Promise.all(hours.map((raw) => {
      const item = raw as Record<string, unknown>;
      const weekday = Number(item.weekday);
      const isClosed = item.isClosed === true;
      return tx.openingHour.upsert({
        where: { venueId_weekday: { venueId, weekday } },
        create: { venueId, weekday, isClosed, opensAt: isClosed ? null : String(item.opensAt), closesAt: isClosed ? null : String(item.closesAt) },
        update: { isClosed, opensAt: isClosed ? null : String(item.opensAt), closesAt: isClosed ? null : String(item.closesAt) },
      });
    }));
  });
  return NextResponse.json({ items: saved, timeZone });
}
