import { NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getPrismaVenue } from "@/lib/prismaRepository";
import { getMockVenueById } from "@/lib/mockData";

export async function GET(_request: Request, { params }: { params: Promise<{ venueId: string }> }) {
  const { venueId } = await params;
  const venue = isPrismaPersistenceEnabled() ? await getPrismaVenue(venueId) : getMockVenueById(venueId);
  if (!venue) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Tapılmadı.", details: [] }, { status: 404 });
  }
  return NextResponse.json(venue);
}
