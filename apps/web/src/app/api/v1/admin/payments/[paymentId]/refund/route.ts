import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { createPrismaAdminRefund } from "@/lib/prismaRepository";
import { createAdminRefund } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ paymentId: string }> },
) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw || typeof raw.amount !== "number") {
    return apiError(400, "BAD_REQUEST", "amount sahəsi tələb olunur.");
  }

  const { paymentId } = await params;
  const res = isPrismaPersistenceEnabled()
    ? await createPrismaAdminRefund(paymentId, raw.amount)
    : createAdminRefund(paymentId, raw.amount);
  if (res.status !== 201) return apiError(res.status, res.code, res.message);
  return NextResponse.json(res.refund, { status: 201 });
}
