import { getUserBySessionAsync } from "@/lib/authSession";
import { getOrCreateUserByPhone } from "@/lib/mockStore";
import { verifyFirebaseBearerToken } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { addPrismaVenueReview, listPrismaVenueReviews } from "@/lib/prismaRepository";
import { NextRequest, NextResponse } from "next/server";
import { addVenueReview, listVenueReviews } from "@/lib/mockStore";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ venueId: string }> },
) {
  const { venueId } = await params;
  const items = isPrismaPersistenceEnabled() ? await listPrismaVenueReviews(venueId) : listVenueReviews(venueId);
  return NextResponse.json({ items }, { status: 200 });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ venueId: string }> },
) {
  let user = await getUserBySessionAsync(request.cookies.get("session")?.value);
  if (!user) {
    const firebaseCaller = await verifyFirebaseBearerToken(request.headers.get("authorization"));
    if (!firebaseCaller?.phone) {
      return NextResponse.json(
        { code: "UNAUTHORIZED", message: "Rəy yazmaq üçün daxil olun.", details: [] },
        { status: 401 },
      );
    }
    user = isPrismaPersistenceEnabled()
      ? { id: firebaseCaller.uid, phone: firebaseCaller.phone, name: "Host", role: "CUSTOMER" as const }
      : getOrCreateUserByPhone(firebaseCaller.phone);
  }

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
  const { venueId } = await params;
  const reviewInput = {
    rating: typeof rec.rating === "number" ? rec.rating : 0,
    eventType: typeof rec.eventType === "string" ? rec.eventType : undefined,
    comment: typeof rec.comment === "string" ? rec.comment : "",
  };
  const result = isPrismaPersistenceEnabled()
    ? await addPrismaVenueReview(venueId, user, reviewInput)
    : addVenueReview(venueId, user, reviewInput);

  if (result.status !== 201) {
    return NextResponse.json(
      { code: result.code, message: result.message, details: [] },
      { status: result.status },
    );
  }

  return NextResponse.json(result.review, { status: 201 });
}
