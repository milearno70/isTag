import { NextRequest, NextResponse } from "next/server";
import {
  createUserReservation,
  getUserBySession,
  listUserReservations,
  type Selection,
} from "@/lib/mockStore";

function unauthorized() {
  return NextResponse.json(
    { code: "UNAUTHORIZED", message: "Zəhmət olmasa daxil olun.", details: [] },
    { status: 401 },
  );
}

export async function GET(request: NextRequest) {
  const user = getUserBySession(request.cookies.get("session")?.value);
  if (!user) return unauthorized();
  if (user.role !== "CUSTOMER") {
    return NextResponse.json({ code: "FORBIDDEN", message: "İcazə yoxdur.", details: [] }, { status: 403 });
  }

  const scopeParam = request.nextUrl.searchParams.get("scope");
  if (scopeParam !== "active" && scopeParam !== "past") {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "scope parametri active və ya past olmalıdır.", details: [] },
      { status: 400 },
    );
  }

  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") ?? "1") || 1);
  const pageSize = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("pageSize") ?? "12") || 12));

  const all = listUserReservations(user.id, scopeParam);
  return NextResponse.json({
    items: all.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: all.length,
  });
}

export async function POST(request: NextRequest) {
  const user = getUserBySession(request.cookies.get("session")?.value);
  if (!user) return unauthorized();
  if (user.role !== "CUSTOMER") {
    return NextResponse.json({ code: "FORBIDDEN", message: "İcazə yoxdur.", details: [] }, { status: 403 });
  }

  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim();
  if (!idempotencyKey) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "Idempotency-Key başlığı tələb olunur.", details: [] },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: "BAD_REQUEST", message: "Yanlış JSON.", details: [] }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== "object" ||
    !("date" in body) ||
    typeof body.date !== "string" ||
    !("selection" in body) ||
    !body.selection ||
    typeof body.selection !== "object"
  ) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "Tarix və seçim məlumatları tələb olunur.", details: [] },
      { status: 400 },
    );
  }

  const result = createUserReservation(user, idempotencyKey, body.date, body.selection as Selection);
  if (result.status !== 201) {
    return NextResponse.json(
      { code: result.code, message: result.message, details: [] },
      { status: result.status },
    );
  }

  return NextResponse.json(result.reservation, { status: 201 });
}
