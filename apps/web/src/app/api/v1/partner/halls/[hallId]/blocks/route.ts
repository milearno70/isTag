import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { createPrismaPartnerBlock } from "@/lib/prismaRepository";
import { createPartnerBlock } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ hallId: string }> },
) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  const { hallId } = await params;
  const body = (await request.json().catch(() => null)) as { date?: unknown } | null;
  if (!body || typeof body.date !== "string") {
    return apiError(400, "BAD_REQUEST", "date sahəsi tələb olunur.");
  }

  const res = isPrismaPersistenceEnabled()
    ? await createPrismaPartnerBlock(auth.user, hallId, body.date)
    : createPartnerBlock(auth.user.id, hallId, body.date);
  if (res.status !== 201) {
    return apiError(res.status, res.code, res.message);
  }
  return NextResponse.json(res.block, { status: 201 });
}
