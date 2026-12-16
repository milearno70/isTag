import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { processPrismaRefund } from "@/lib/prismaRepository";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ refundId: string }> },
) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  if (!isPrismaPersistenceEnabled()) {
    return apiError(503, "DATABASE_DISABLED", "Refund reconciliation yalnız PostgreSQL rejimində aktivdir.");
  }

  const { refundId } = await params;
  const result = await processPrismaRefund(refundId);
  if (result.status !== 200 && result.status !== 202) {
    return apiError(result.status, result.code, result.message);
  }
  return NextResponse.json(result.refund, { status: result.status });
}
