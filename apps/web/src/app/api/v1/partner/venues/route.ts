import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { listPrismaPartnerVenues } from "@/lib/prismaRepository";
import { listPartnerVenues } from "@/lib/mockStore";
import { requireRole } from "@/lib/partnerAuth";

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  const venues = isPrismaPersistenceEnabled() ? await listPrismaPartnerVenues(auth.user) : listPartnerVenues(auth.user.id);
  return NextResponse.json(venues);
}
