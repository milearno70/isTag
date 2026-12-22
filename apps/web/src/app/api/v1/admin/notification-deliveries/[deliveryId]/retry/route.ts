import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ deliveryId: string }> },
) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;
  if (!isPrismaPersistenceEnabled()) return apiError(503, "PERSISTENCE_DISABLED", "SMS göndərişlərini idarə etmək üçün PostgreSQL aktiv olmalıdır.");

  const { deliveryId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(deliveryId)) {
    return apiError(400, "INVALID_DELIVERY_ID", "Delivery ID UUID formatında olmalıdır.");
  }

  let body: unknown;
  try { body = await request.json(); } catch { return apiError(400, "INVALID_JSON", "Yanlış JSON."); }
  if (!body || typeof body !== "object") return apiError(422, "VALIDATION_ERROR", "Təkrar göndəriş üçün səbəb və duplicate risk təsdiqi tələb olunur.");
  const data = body as Record<string, unknown>;
  if (typeof data.reason !== "string" || data.reason.trim().length < 10 || data.reason.trim().length > 300) {
    return apiError(422, "VALIDATION_ERROR", "Səbəb 10-300 simvol arasında olmalıdır.");
  }
  if (data.acknowledgePossibleDuplicate !== true) {
    return apiError(422, "DUPLICATE_RISK_ACK_REQUIRED", "Provider timeout-dan sonra SMS artıq çatmış ola bilər. Mümkün təkrar göndəriş riski təsdiqlənməlidir.");
  }
  const replayReason = data.reason.trim();

  try {
    const replayed = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM notification_deliveries
        WHERE id = ${deliveryId}::uuid
        FOR UPDATE
      `;
      if (!locked.length) return { kind: "NOT_FOUND" as const };

      const delivery = await tx.notificationDelivery.findUnique({
        where: { id: deliveryId },
        select: { id: true, status: true, attempts: true, lastError: true, channel: true },
      });
      if (!delivery) return { kind: "NOT_FOUND" as const };
      if (delivery.status !== "DEAD") return { kind: "NOT_REPLAYABLE" as const, status: delivery.status };
      if (delivery.channel !== "SMS") return { kind: "UNSUPPORTED_CHANNEL" as const };

      await tx.notificationDeliveryAudit.create({
        data: {
          deliveryId: delivery.id,
          actorUserId: auth.user.id,
          action: "MANUAL_REPLAY",
          reason: replayReason,
          previousStatus: delivery.status,
          previousAttempts: delivery.attempts,
          previousError: delivery.lastError,
        },
      });
      await tx.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: "PENDING",
          attempts: 0,
          availableAt: new Date(),
          lockedAt: null,
          deliveredAt: null,
          providerMessageId: null,
          lastError: null,
        },
      });
      return { kind: "REPLAYED" as const };
    });

    if (replayed.kind === "NOT_FOUND") return apiError(404, "DELIVERY_NOT_FOUND", "Göndəriş tapılmadı.");
    if (replayed.kind === "NOT_REPLAYABLE") return apiError(409, "DELIVERY_NOT_REPLAYABLE", `Yalnız DEAD statuslu göndəriş təkrar başlatıla bilər. Cari status: ${replayed.status}.`);
    if (replayed.kind === "UNSUPPORTED_CHANNEL") return apiError(409, "UNSUPPORTED_CHANNEL", "Bu kanal üçün manual replay dəstəklənmir.");
    return NextResponse.json({ ok: true, status: "PENDING", message: "Göndəriş təhlükəsiz növbəyə qaytarıldı." }, { status: 202 });
  } catch {
    return apiError(500, "DELIVERY_REPLAY_FAILED", "Göndəriş təkrar növbəyə qaytarıla bilmədi.");
  }
}
