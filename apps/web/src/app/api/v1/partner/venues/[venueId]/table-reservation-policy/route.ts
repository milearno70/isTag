import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

const DEFAULT_POLICY = {
  defaultDurationMinutes: 120,
  minimumDurationMinutes: 60,
  maximumDurationMinutes: 240,
  noShowGraceMinutes: 15,
  customerCancellationCutoffMinutes: 60,
  turnoverBufferMinutes: 0,
};

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

async function authorizedVenue(request: NextRequest, venueId: string) {
  const user = await getRequestAppUser(request);
  if (!user) return { error: error("UNAUTHORIZED", "Daxil olun.", 401) } as const;
  if (user.role !== "PARTNER") return { error: error("FORBIDDEN", "Bu qaydaları yalnız restoran partnyoru idarə edə bilər.", 403) } as const;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return { error: error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404) } as const;
  const venue = await prisma.venue.findFirst({
    where: {
      id: venueId,
      category: "RESTAURANT",
      OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }],
    },
    select: { id: true },
  });
  if (!venue) return { error: error("FORBIDDEN", "Bu restoranın rezervasiya qaydalarını dəyişmək icazəniz yoxdur.", 403) } as const;
  return { venue } as const;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Rezervasiya qaydaları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorizedVenue(request, venueId);
  if ("error" in auth) return auth.error;
  const policy = await prisma.tableReservationPolicy.findUnique({ where: { venueId } });
  return NextResponse.json({ policy: policy ?? { venueId, ...DEFAULT_POLICY }, isDefault: !policy });
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Rezervasiya qaydaları üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorizedVenue(request, venueId);
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return error("VALIDATION_ERROR", "Policy məlumatları tələb olunur.", 422);
  const data = body as Record<string, unknown>;
  const defaultDurationMinutes = Number(data.defaultDurationMinutes);
  const minimumDurationMinutes = Number(data.minimumDurationMinutes);
  const maximumDurationMinutes = Number(data.maximumDurationMinutes);
  const noShowGraceMinutes = Number(data.noShowGraceMinutes);
  const customerCancellationCutoffMinutes = Number(data.customerCancellationCutoffMinutes);
  const turnoverBufferMinutes = Number(data.turnoverBufferMinutes ?? 0);
  const durationValid = (value: number) => Number.isInteger(value) && value >= 60 && value <= 240 && value % 30 === 0;
  if (!durationValid(defaultDurationMinutes) || !durationValid(minimumDurationMinutes) ||
      !durationValid(maximumDurationMinutes) || minimumDurationMinutes > defaultDurationMinutes ||
      defaultDurationMinutes > maximumDurationMinutes ||
      !Number.isInteger(noShowGraceMinutes) || noShowGraceMinutes < 0 || noShowGraceMinutes > 240 ||
      !Number.isInteger(customerCancellationCutoffMinutes) ||
      customerCancellationCutoffMinutes < 0 || customerCancellationCutoffMinutes > 10080 ||
      !Number.isInteger(turnoverBufferMinutes) || turnoverBufferMinutes < 0 || turnoverBufferMinutes > 180) {
    return error(
      "VALIDATION_ERROR",
      "Müddətlər 30 dəqiqəlik addımlarla 60-240 aralığında olmalı, default minimum və maksimum arasında yerləşməlidir; no-show 0-240, müştəri ləğv limiti 0-10080, masa hazırlıq intervalı isə 0-180 dəqiqə olmalıdır.",
      422,
    );
  }
  const policy = await prisma.tableReservationPolicy.upsert({
    where: { venueId },
    create: {
      venueId,
      defaultDurationMinutes,
      minimumDurationMinutes,
      maximumDurationMinutes,
      noShowGraceMinutes,
      customerCancellationCutoffMinutes,
      turnoverBufferMinutes,
    },
    update: {
      defaultDurationMinutes,
      minimumDurationMinutes,
      maximumDurationMinutes,
      noShowGraceMinutes,
      customerCancellationCutoffMinutes,
      turnoverBufferMinutes,
    },
  });
  return NextResponse.json({ policy });
}
