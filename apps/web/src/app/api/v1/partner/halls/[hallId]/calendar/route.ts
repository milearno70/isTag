import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getPrismaPartnerCalendar } from "@/lib/prismaRepository";
import { getPartnerCalendar } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ hallId: string }> },
) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  const { hallId } = await params;
  const from = request.nextUrl.searchParams.get("from") ?? "";
  const to = request.nextUrl.searchParams.get("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return apiError(400, "BAD_REQUEST", "from və to parametrləri YYYY-MM-DD formatında olmalıdır.");
  }

  const res = isPrismaPersistenceEnabled()
    ? await getPrismaPartnerCalendar(auth.user, hallId, from, to)
    : getPartnerCalendar(auth.user.id, hallId, from, to);
  if (res.status !== 200) {
    return apiError(res.status, res.status === 403 ? "FORBIDDEN" : "NOT_FOUND", res.message);
  }
  return NextResponse.json(res.items);
}
