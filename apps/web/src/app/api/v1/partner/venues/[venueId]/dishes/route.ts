import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { createPrismaPartnerDish } from "@/lib/prismaRepository";
import { createPartnerDish } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

function parseDishBody(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (
    typeof b.name !== "string" ||
    typeof b.category !== "string" ||
    typeof b.pricePerPerson !== "number" ||
    typeof b.available !== "boolean"
  ) {
    return null;
  }
  return {
    name: b.name,
    category: b.category,
    pricePerPerson: b.pricePerPerson,
    available: b.available,
  };
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ venueId: string }> },
) {
  const auth = await requireRole(request, "PARTNER");
  if (!auth.ok) return auth.response;

  const body = parseDishBody(await request.json().catch(() => null));
  if (!body) return apiError(400, "BAD_REQUEST", "Yemək sahələri natamamdır.");

  const { venueId } = await params;
  const res = isPrismaPersistenceEnabled()
    ? await createPrismaPartnerDish(auth.user, venueId, body)
    : createPartnerDish(auth.user.id, venueId, body);
  if (res.status !== 201) return apiError(res.status, res.code, res.message);
  return NextResponse.json(res.dish, { status: 201 });
}
