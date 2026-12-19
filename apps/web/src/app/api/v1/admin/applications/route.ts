import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { listPrismaPartnerApplications, reviewPrismaPartnerApplication } from "@/lib/prismaRepository";
import { listPartnerApplications, reviewPartnerApplication } from "@/lib/mockStore";
import { apiError, requireRole } from "@/lib/partnerAuth";

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  const items = isPrismaPersistenceEnabled() ? await listPrismaPartnerApplications() : listPartnerApplications();
  return NextResponse.json({
    items,
    total: items.length,
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  if (!body || typeof body.id !== "string") {
    return apiError(400, "BAD_REQUEST", "Müraciət ID-si tələb olunur.");
  }

  const res = isPrismaPersistenceEnabled()
    ? await reviewPrismaPartnerApplication(auth.user, body.id)
    : reviewPartnerApplication(body.id);
  if (res.status !== 200) {
    return apiError(res.status, res.code, res.message);
  }
  return NextResponse.json(res.application);
}
