import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { verifyPrismaAdminVenue } from "@/lib/prismaRepository";
import { verifyAdminVenue } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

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

  const reason = typeof raw.reason === "string" ? raw.reason : undefined;
  const { venueId } = await params;
  const res = isPrismaPersistenceEnabled()
    ? await verifyPrismaAdminVenue(venueId, raw.decision, reason)
    : verifyAdminVenue(venueId, raw.decision, reason);
  if (res.status !== 200) return apiError(res.status, res.code, res.message);
  return NextResponse.json(res.venue);
}
