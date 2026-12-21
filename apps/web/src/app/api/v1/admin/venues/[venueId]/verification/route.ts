import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import {
  listPrismaVenueVerificationAudits,
  verifyPrismaAdminVenue,
} from "@/lib/prismaRepository";
import { listAdminVenueVerificationAudits, verifyAdminVenue } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getDatabaseAdmin(phone: string) {
  const admin = await prisma.user.findUnique({ where: { phone }, select: { id: true, role: true } });
  return admin?.role === "SUPER_ADMIN" ? admin : null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ venueId: string }> },
) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;
  if (!isPrismaPersistenceEnabled()) {
    const { venueId } = await params;
    if (!UUID_PATTERN.test(venueId)) return apiError(400, "INVALID_VENUE_ID", "Məkan identifikatoru düzgün deyil.");
    const items = listAdminVenueVerificationAudits(venueId);
    if (!items) return apiError(404, "NOT_FOUND", "Məkan tapılmadı.");
    return NextResponse.json({ items });
  }
  const databaseAdmin = await getDatabaseAdmin(auth.user.phone);
  if (!databaseAdmin) return apiError(403, "FORBIDDEN", "Verifikasiya audit tarixçəsinə giriş üçün administrator bazada təsdiqlənməlidir.");
  const { venueId } = await params;
  if (!UUID_PATTERN.test(venueId)) return apiError(400, "INVALID_VENUE_ID", "Məkan identifikatoru düzgün deyil.");
  const items = await listPrismaVenueVerificationAudits(venueId);
  if (!items) return apiError(404, "NOT_FOUND", "Məkan tapılmadı.");
  return NextResponse.json({ items });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ venueId: string }> },
) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw || (raw.decision !== "APPROVE" && raw.decision !== "REJECT")) {
    return apiError(400, "BAD_REQUEST", "decision sahəsi APPROVE və ya REJECT olmalıdır.");
  }
  if ("reason" in raw && raw.reason !== undefined && raw.reason !== null &&
      (typeof raw.reason !== "string" || raw.reason.trim().length > 500)) {
    return apiError(400, "INVALID_REASON", "Qərar qeydi maksimum 500 simvol olmalıdır.");
  }

  const reason = typeof raw.reason === "string" ? raw.reason.trim() : undefined;
  const { venueId } = await params;
  if (!UUID_PATTERN.test(venueId)) return apiError(400, "INVALID_VENUE_ID", "Məkan identifikatoru düzgün deyil.");
  const result = isPrismaPersistenceEnabled()
    ? await (async () => {
        const databaseAdmin = await getDatabaseAdmin(auth.user.phone);
        if (!databaseAdmin) return { status: 403 as const, code: "FORBIDDEN", message: "Administrator hesabı bazada təsdiqlənməyib." };
        return verifyPrismaAdminVenue(venueId, raw.decision as "APPROVE" | "REJECT", reason, databaseAdmin.id);
      })()
    : verifyAdminVenue(venueId, raw.decision, reason, auth.user);
  if (result.status !== 200) return apiError(result.status, result.code, result.message);
  return NextResponse.json(result.venue);
}
