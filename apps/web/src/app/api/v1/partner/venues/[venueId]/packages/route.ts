import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { createPrismaPartnerPackage } from "@/lib/prismaRepository";
import { createPartnerPackage } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ venueId: string }> },
) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !raw ||
    typeof raw.name !== "string" ||
    (raw.type !== "STANDARD" && raw.type !== "BIRTHDAY") ||
    typeof raw.pricePerPerson !== "number" ||
    !Array.isArray(raw.dishIds) ||
    !raw.dishIds.every((id) => typeof id === "string")
  ) {
    return apiError(400, "BAD_REQUEST", "Paket məlumatları natamamdır.");
  }

  const { venueId } = await params;
  const res = isPrismaPersistenceEnabled()
    ? await createPrismaPartnerPackage(auth.user, venueId, {
        name: raw.name, type: raw.type, pricePerPerson: raw.pricePerPerson, dishIds: raw.dishIds,
      })
    : createPartnerPackage(auth.user.id, venueId, {
    name: raw.name,
    type: raw.type,
    pricePerPerson: raw.pricePerPerson,
    dishIds: raw.dishIds,
  });
  if (res.status !== 201) return apiError(res.status, res.code, res.message);
  return NextResponse.json(res.pkg, { status: 201 });
}
