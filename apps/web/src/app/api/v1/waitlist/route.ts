import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

function localDateInBaku(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
}

function localTimeInBaku(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baku", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(value);
  return `${parts.find((p) => p.type === "hour")?.value}:${parts.find((p) => p.type === "minute")?.value}`;
}

export async function GET(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Gözləmə siyahısını görmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Waitlist üçün PostgreSQL aktiv olmalıdır.", 503);
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return NextResponse.json({ items: [] });
  const items = await prisma.waitlistEntry.findMany({
    where: { userId: dbUser.id },
    include: { venue: { select: { id: true, name: true, slug: true, coverUrl: true } }, offeredTable: { select: { name: true, area: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return NextResponse.json({ items });
}

export async function POST(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Gözləmə siyahısına qoşulmaq üçün daxil olun.", 401);
  if (user.role !== "CUSTOMER") return error("FORBIDDEN", "Bu əməliyyat yalnız müştərilər üçündür.", 403);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Waitlist üçün PostgreSQL aktiv olmalıdır.", 503);
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Rezervasiya parametrləri tələb olunur.", 422);
  const data = body as Record<string, unknown>;
  const venueId = typeof data.venueId === "string" ? data.venueId : "";
  const date = typeof data.date === "string" ? data.date : "";
  const startsAt = typeof data.startsAt === "string" ? new Date(data.startsAt) : new Date(Number.NaN);
  const endsAt = typeof data.endsAt === "string" ? new Date(data.endsAt) : new Date(Number.NaN);
  const partySize = Number(data.partySize);
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : new Date(Number.NaN);
  if (!venueId || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date ||
      Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) ||
      startsAt <= new Date() || endsAt <= startsAt || endsAt.getTime() - startsAt.getTime() > 4 * 60 * 60 * 1000 ||
      !Number.isInteger(partySize) || partySize < 1 || partySize > 30) {
    return error("VALIDATION_ERROR", "Restoran, gələcək tarix, vaxt intervalı və 1-30 arası qonaq sayı daxil edin.", 422);
  }
  const dbUser = await prisma.user.upsert({
    where: { phone: user.phone },
    update: { name: user.name || `Müştəri ${user.phone.slice(-4)}`, isVerified: true },
    create: { phone: user.phone, name: user.name || `Müştəri ${user.phone.slice(-4)}`, isVerified: true, role: "CUSTOMER" },
    select: { id: true },
  });
  const venue = await prisma.venue.findFirst({ where: { id: venueId, status: "APPROVED", category: "RESTAURANT" }, select: { id: true } });
  if (!venue) return error("VENUE_NOT_FOUND", "Təsdiqlənmiş restoran tapılmadı.", 404);
  const dateValue = new Date(`${date}T00:00:00.000Z`);
  if (localDateInBaku(startsAt) !== date || localDateInBaku(endsAt) !== date) {
    return error("DATE_MISMATCH", "Gözləmə vaxtı seçilmiş Bakı tarixinə düşməlidir.", 422);
  }
  const specialHours = await prisma.specialOpeningHour.findUnique({ where: { venueId_date: { venueId, date: dateValue } } });
  const hours = specialHours ?? await prisma.openingHour.findUnique({ where: { venueId_weekday: { venueId, weekday: dateValue.getUTCDay() } } });
  if (!hours || hours.isClosed || !hours.opensAt || !hours.closesAt) return error("VENUE_CLOSED", "Restoran seçilmiş tarixdə bağlıdır.", 409);
  const localStart = localTimeInBaku(startsAt);
  const localEnd = localTimeInBaku(endsAt);
  if (localStart < hours.opensAt || localEnd > hours.closesAt || localEnd <= localStart) {
    return error("OUTSIDE_OPENING_HOURS", "Gözləmə vaxtı restoranın iş saatlarına uyğun deyil.", 422);
  }
  const existing = await prisma.waitlistEntry.findFirst({
    where: { userId: dbUser.id, venueId, reservationDate: dateValue, requestedStart: startsAt, requestedEnd: endsAt, partySize, status: { in: ["WAITING", "OFFERED"] } },
  });
  if (existing) return NextResponse.json(existing, { status: 200 });
  try {
    const entry = await prisma.waitlistEntry.create({
      data: { userId: dbUser.id, venueId, reservationDate: dateValue, requestedStart: startsAt, requestedEnd: endsAt, partySize },
    });
    return NextResponse.json(entry, { status: 201 });
  } catch (cause) {
    const code = cause && typeof cause === "object" && "code" in cause ? String(cause.code) : "";
    if (code !== "P2002") throw cause;

    // The partial unique index resolves two simultaneous joins for the same active request.
    const racedEntry = await prisma.waitlistEntry.findFirst({
      where: {
        userId: dbUser.id,
        venueId,
        reservationDate: dateValue,
        requestedStart: startsAt,
        requestedEnd: endsAt,
        partySize,
        status: { in: ["WAITING", "OFFERED"] },
      },
    });
    if (!racedEntry) throw cause;
    return NextResponse.json(racedEntry, { status: 200 });
  }
}
