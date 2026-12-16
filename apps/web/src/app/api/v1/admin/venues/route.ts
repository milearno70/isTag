import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { listPrismaAdminVenues } from "@/lib/prismaRepository";
import { listAdminVenues, type AdminVenue } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

const VALID_STATUSES = new Set<AdminVenue["status"]>(["PENDING", "APPROVED", "REJECTED"]);

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  const statusParam = request.nextUrl.searchParams.get("status");
  if (statusParam && !VALID_STATUSES.has(statusParam as AdminVenue["status"])) {
    return apiError(400, "BAD_REQUEST", "Yanlış status filtri.");
  }

  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") ?? "1") || 1);
  const pageSize = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("pageSize") ?? "12") || 12));

  const all = isPrismaPersistenceEnabled()
    ? await listPrismaAdminVenues(statusParam ? (statusParam as AdminVenue["status"]) : undefined)
    : listAdminVenues(statusParam ? (statusParam as AdminVenue["status"]) : undefined);
  return NextResponse.json({
    items: all.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: all.length,
  });
}
