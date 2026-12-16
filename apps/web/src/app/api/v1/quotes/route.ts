import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { computePrismaQuote } from "@/lib/prismaRepository";
import { computeStoreQuote } from "@/lib/mockStore";
import type { Selection } from "@/lib/quote";

function isValidSelection(body: unknown): body is Selection {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.hallId === "string" &&
    typeof b.packageId === "string" &&
    typeof b.guests === "number" &&
    Array.isArray(b.swaps) &&
    Array.isArray(b.extraDishIds)
  );
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: "BAD_REQUEST", message: "Yanlış JSON gövdəsi.", details: [] }, { status: 400 });
  }

  if (!isValidSelection(body)) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "Seçim məlumatları natamamdır.", details: [] },
      { status: 400 },
    );
  }

  const result = isPrismaPersistenceEnabled() ? await computePrismaQuote(body) : computeStoreQuote(body);
  if (result.status !== 200) {
    return NextResponse.json(
      { code: result.status === 404 ? "NOT_FOUND" : "UNPROCESSABLE", message: result.message, details: [] },
      { status: result.status },
    );
  }

  return NextResponse.json(result.quote);
}
