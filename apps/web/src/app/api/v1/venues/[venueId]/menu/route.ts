import { NextResponse } from "next/server";
import { getVenueMenuFromStore } from "@/lib/mockStore";

export async function GET(_request: Request, { params }: { params: Promise<{ venueId: string }> }) {
  const { venueId } = await params;
  const menu = getVenueMenuFromStore(venueId);
  if (!menu) {
    return NextResponse.json({ code: "NOT_FOUND", message: "Məkan menyusu tapılmadı.", details: [] }, { status: 404 });
  }
  return NextResponse.json(menu);
}
