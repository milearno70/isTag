import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

const DEFAULT_POLICY = {
  freeCancellationDays: 7,
  refundBeforeDeadlinePct: 100,
  refundAfterDeadlinePct: 0,
  noShowRefundPct: 0,
};

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

async function authorizedVenue(request: NextRequest, venueId: string) {
  const user = await getRequestAppUser(request);
  if (!user) return { error: error("UNAUTHORIZED", "Daxil olun.", 401) } as const;
  if (user.role !== "PARTNER") return { error: error("FORBIDDEN", "Yalnız partnyor bu qaydanı dəyişə bilər.", 403) } as const;
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return { error: error("USER_NOT_FOUND", "Partnyor hesabı tapılmadı.", 404) } as const;
  const venue = await prisma.venue.findFirst({
    where: { id: venueId, OR: [{ ownerId: dbUser.id }, { staff: { some: { id: dbUser.id } } }] },
    select: { id: true },
  });
  if (!venue) return { error: error("FORBIDDEN", "Bu restoranın qaydalarını idarə etmək icazəniz yoxdur.", 403) } as const;
  return { venue } as const;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Cancellation policy üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorizedVenue(request, venueId);
  if ("error" in auth) return auth.error;
  const policy = await prisma.cancellationPolicy.findUnique({ where: { venueId } });
  return NextResponse.json({ policy: policy ?? { venueId, ...DEFAULT_POLICY }, isDefault: !policy });
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ venueId: string }> }) {
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Cancellation policy üçün PostgreSQL aktiv olmalıdır.", 503);
  const { venueId } = await params;
  const auth = await authorizedVenue(request, venueId);
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object") return error("VALIDATION_ERROR", "Policy məlumatları tələb olunur.", 422);
  const data = body as Record<string, unknown>;
  const freeCancellationDays = Number(data.freeCancellationDays);
  const refundBeforeDeadlinePct = Number(data.refundBeforeDeadlinePct);
  const refundAfterDeadlinePct = Number(data.refundAfterDeadlinePct);
  const noShowRefundPct = Number(data.noShowRefundPct);
  if (!Number.isInteger(freeCancellationDays) || freeCancellationDays < 0 || freeCancellationDays > 365 ||
      ![refundBeforeDeadlinePct, refundAfterDeadlinePct, noShowRefundPct].every((value) => Number.isInteger(value) && value >= 0 && value <= 100)) {
    return error("VALIDATION_ERROR", "Gün sayı 0-365, refund faizləri isə 0-100 aralığında tam ədəd olmalıdır.", 422);
  }
  const policy = await prisma.cancellationPolicy.upsert({
    where: { venueId },
    create: { venueId, freeCancellationDays, refundBeforeDeadlinePct, refundAfterDeadlinePct, noShowRefundPct },
    update: { freeCancellationDays, refundBeforeDeadlinePct, refundAfterDeadlinePct, noShowRefundPct },
  });
  return NextResponse.json({ policy });
}
