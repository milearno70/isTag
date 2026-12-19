import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { createPrismaPartnerApplication } from "@/lib/prismaRepository";
import { submitPartnerApplication } from "@/lib/mockStore";
import { apiError } from "@/lib/partnerAuth";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    venueName?: string;
    phone?: string;
  } | null;

  if (!body || typeof body.venueName !== "string" || typeof body.phone !== "string") {
    return apiError(400, "BAD_REQUEST", "Məkan adı və əlaqə nömrəsi tələb olunur.");
  }

  const res = isPrismaPersistenceEnabled()
    ? await createPrismaPartnerApplication({
        venueName: body.venueName,
        contactPhone: body.phone,
        category: "WEDDING_HALL",
      })
    : submitPartnerApplication(body.venueName, body.phone);
  if (res.status !== 201) {
    return apiError(res.status, res.code, res.message);
  }
  return NextResponse.json(res.application, { status: 201 });
}
