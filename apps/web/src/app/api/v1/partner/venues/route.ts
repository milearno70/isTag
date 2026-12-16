import { NextRequest, NextResponse } from "next/server";
import { listPartnerVenues } from "@/lib/mockStore";
import { requireRole } from "@/lib/partnerAuth";

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  return NextResponse.json(listPartnerVenues(auth.user.id));
}
