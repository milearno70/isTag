import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { listPrismaCatalogVenues } from "@/lib/prismaRepository";
import { queryCatalogVenues } from "@/lib/mockStore";
import { parseFilters } from "@/lib/filters";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const filters = parseFilters({
    category: sp.get("category") ?? undefined,
    district: sp.get("district") ?? undefined,
    date: sp.get("date") ?? undefined,
    guests: sp.get("guests") ?? undefined,
    page: sp.get("page") ?? undefined,
  });
  const pageSizeRaw = sp.get("pageSize");
  const pageSize = pageSizeRaw && /^[1-9]\d*$/.test(pageSizeRaw) ? Math.min(50, Number(pageSizeRaw)) : undefined;
  const query = { ...filters, pageSize };
  const result = isPrismaPersistenceEnabled() ? await listPrismaCatalogVenues(query) : queryCatalogVenues(query);
  return NextResponse.json(result);
}
