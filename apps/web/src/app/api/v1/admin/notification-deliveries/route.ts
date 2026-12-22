import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { apiError, requireRole } from "@/lib/partnerAuth";

const DELIVERY_STATUSES = new Set(["PENDING", "PROCESSING", "DELIVERED", "DEAD", "CANCELLED"]);

function maskRecipient(value: string): string {
  if (value.length <= 4) return "••••";
  return "••••••" + value.slice(-4);
}

function positiveInteger(value: string | null, fallback: number, maximum: number): number | null {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) return null;
  return parsed;
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;
  if (!isPrismaPersistenceEnabled()) return apiError(503, "PERSISTENCE_DISABLED", "Bildiriş monitorinqi üçün PostgreSQL aktiv olmalıdır.");

  const params = request.nextUrl.searchParams;
  const status = params.get("status");
  if (status && !DELIVERY_STATUSES.has(status)) return apiError(400, "INVALID_STATUS", "Yanlış delivery status filtri.");
  const page = positiveInteger(params.get("page"), 1, 1_000_000);
  const pageSize = positiveInteger(params.get("pageSize"), 20, 100);
  if (page === null || pageSize === null) return apiError(400, "INVALID_PAGINATION", "Səhifələmə parametrləri yanlışdır.");

  const where = status ? { status: status as "PENDING" | "PROCESSING" | "DELIVERED" | "DEAD" | "CANCELLED" } : {};
  const [items, total, grouped] = await Promise.all([
    prisma.notificationDelivery.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        channel: true,
        recipient: true,
        status: true,
        attempts: true,
        availableAt: true,
        lockedAt: true,
        deliveredAt: true,
        providerMessageId: true,
        lastError: true,
        createdAt: true,
        updatedAt: true,
        notification: { select: { id: true, type: true, title: true, createdAt: true } },
        auditEvents: {
          orderBy: { createdAt: "desc" },
          take: 3,
          select: {
            id: true,
            action: true,
            reason: true,
            previousStatus: true,
            previousAttempts: true,
            createdAt: true,
            actor: { select: { name: true } },
          },
        },
      },
    }),
    prisma.notificationDelivery.count({ where }),
    prisma.notificationDelivery.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);

  const counts = Object.fromEntries(Array.from(DELIVERY_STATUSES, (value) => [value, 0] as const)) as Record<string, number>;
  for (const item of grouped) counts[item.status] = item._count._all;

  return NextResponse.json({
    items: items.map((item) => ({
      ...item,
      recipient: maskRecipient(item.recipient),
    })),
    counts,
    page,
    pageSize,
    total,
    pages: Math.ceil(total / pageSize),
  });
}
