import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { deletePrismaPartnerBlock } from "@/lib/prismaRepository";
import { deletePartnerBlock } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ blockId: string }> },
) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  const { blockId } = await params;
  const res = isPrismaPersistenceEnabled()
    ? await deletePrismaPartnerBlock(auth.user, blockId)
    : deletePartnerBlock(auth.user.id, blockId);
  if (res.status !== 204) {
    return apiError(res.status, res.code, res.message);
  }
  return new NextResponse(null, { status: 204 });
}
