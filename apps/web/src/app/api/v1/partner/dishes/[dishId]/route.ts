import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { updatePrismaPartnerDish } from "@/lib/prismaRepository";
import { updatePartnerDish } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ dishId: string }> },
) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !raw ||
    typeof raw.name !== "string" ||
    typeof raw.category !== "string" ||
    typeof raw.pricePerPerson !== "number" ||
    typeof raw.available !== "boolean"
  ) {
    return apiError(400, "BAD_REQUEST", "Yemək sahələri natamamdır.");
  }

  const { dishId } = await params;
  const res = isPrismaPersistenceEnabled()
    ? await updatePrismaPartnerDish(auth.user, dishId, {
        name: raw.name, category: raw.category, pricePerPerson: raw.pricePerPerson, available: raw.available,
      })
    : updatePartnerDish(auth.user.id, dishId, {
    name: raw.name,
    category: raw.category,
    pricePerPerson: raw.pricePerPerson,
    available: raw.available,
  });
  if (res.status !== 200) return apiError(res.status, res.code, res.message);
  return NextResponse.json(res.dish);
}
