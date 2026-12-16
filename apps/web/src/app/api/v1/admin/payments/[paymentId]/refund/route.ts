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
  const persistenceEnabled = isPrismaPersistenceEnabled();
  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim() ?? "";
  if (persistenceEnabled && !idempotencyKey) {
    return apiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Refund üçün Idempotency-Key başlığı tələb olunur.");
  }
  const res = persistenceEnabled
    ? await createPrismaAdminRefund(paymentId, raw.amount, idempotencyKey)
    : createAdminRefund(paymentId, raw.amount);
  if (!("refund" in res)) {
    return apiError(res.status, res.code ?? "REFUND_FAILED", res.message ?? "Geri ödəniş icra olunmadı.");
  }
  return NextResponse.json(res.refund, { status: res.status });
}
