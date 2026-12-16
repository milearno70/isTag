import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getPrismaPartnerVenueMenu } from "@/lib/prismaRepository";
import { getPartnerVenueMenu } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ venueId: string }> },
) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  const { venueId } = await params;
  const res = isPrismaPersistenceEnabled()
    ? await getPrismaPartnerVenueMenu(auth.user, venueId)
    : getPartnerVenueMenu(auth.user.id, venueId);
  if (res.status !== 200) return apiError(res.status, res.code, res.message);
  return NextResponse.json(res.menu);
}
