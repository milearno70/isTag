import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { createPrismaPartnerApplication } from "@/lib/prismaRepository";
import { submitPartnerVenueApplication } from "@/lib/mockStore";

const CATEGORIES = new Set(["WEDDING_HALL", "RESTAURANT", "LOUNGE"] as const);

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: "BAD_REQUEST", message: "Yanlış JSON.", details: [] }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ code: "BAD_REQUEST", message: "Məlumat tələb olunur.", details: [] }, { status: 400 });
  }

  const rec = body as Record<string, unknown>;
  const venueName = typeof rec.venueName === "string" ? rec.venueName : "";
  const contactPhone = typeof rec.contactPhone === "string" ? rec.contactPhone : "";
  const rawCategory = typeof rec.category === "string" ? rec.category : "WEDDING_HALL";
  const category = CATEGORIES.has(rawCategory as "WEDDING_HALL" | "RESTAURANT" | "LOUNGE")
    ? (rawCategory as "WEDDING_HALL" | "RESTAURANT" | "LOUNGE")
    : "WEDDING_HALL";

  const result = isPrismaPersistenceEnabled()
    ? await createPrismaPartnerApplication({
        venueName, category, contactPhone,
        applicantName: typeof rec.applicantName === "string" ? rec.applicantName : undefined,
        email: typeof rec.email === "string" ? rec.email : undefined,
        district: typeof rec.district === "string" ? rec.district : undefined,
        address: typeof rec.address === "string" ? rec.address : undefined,
        capacityEstimate: typeof rec.capacityEstimate === "number" ? rec.capacityEstimate : undefined,
        notes: typeof rec.notes === "string" ? rec.notes : undefined,
      })
    : submitPartnerVenueApplication({ venueName, category, contactPhone });
  if (result.status !== 201) {
    return NextResponse.json(
      { code: result.code, message: result.message, details: [] },
      { status: result.status },
    );
  }

  return NextResponse.json("application" in result ? result.application : result.venue, { status: 201 });
}
