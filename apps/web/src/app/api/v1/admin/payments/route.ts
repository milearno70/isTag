import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { listPrismaAdminPayments } from "@/lib/prismaRepository";
import { listAdminPayments } from "@/lib/mockStore";
import { requireRole } from "@/lib/partnerAuth";

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") ?? "1") || 1);
  const pageSize = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("pageSize") ?? "12") || 12));

  const all = isPrismaPersistenceEnabled() ? await listPrismaAdminPayments() : listAdminPayments();
  return NextResponse.json({
    items: all.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: all.length,
  });
}
