import { NextRequest, NextResponse } from "next/server";
import { setAdminVenueCommission } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ venueId: string }> },
) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw || typeof raw.commissionBps !== "number") {
    return apiError(400, "BAD_REQUEST", "commissionBps sahəsi tələb olunur.");
  }

  const { venueId } = await params;
  const res = setAdminVenueCommission(venueId, raw.commissionBps);
  if (res.status !== 200) return apiError(res.status, res.code, res.message);
  return NextResponse.json(res.venue);
}
