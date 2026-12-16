import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { updatePrismaPartnerPackage } from "@/lib/prismaRepository";
import { updatePartnerPackage } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ packageId: string }> },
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

  const { packageId } = await params;
  const res = isPrismaPersistenceEnabled()
    ? await updatePrismaPartnerPackage(auth.user, packageId, {
        name: raw.name, type: raw.type, pricePerPerson: raw.pricePerPerson, dishIds: raw.dishIds,
      })
    : updatePartnerPackage(auth.user.id, packageId, {
    name: raw.name,
    type: raw.type,
    pricePerPerson: raw.pricePerPerson,
    dishIds: raw.dishIds,
  });
  if (res.status !== 200) return apiError(res.status, res.code, res.message);
  return NextResponse.json(res.pkg);
}
