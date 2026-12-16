import { getUserBySessionAsync } from "@/lib/authSession";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { updatePrismaUserName } from "@/lib/prismaRepository";
import { NextRequest, NextResponse } from "next/server";
import { updateUserName } from "@/lib/mockStore";

export async function GET(request: NextRequest) {
  const token = request.cookies.get("session")?.value;
  const user = await getUserBySessionAsync(token);
  if (!user) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Sessiya aktiv deyil.", details: [] },
      { status: 401 },
    );
  }
  return NextResponse.json(user, { status: 200 });
}

export async function PATCH(request: NextRequest) {
  const token = request.cookies.get("session")?.value;
  const user = await getUserBySessionAsync(token);
  if (!user) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Sessiya aktiv deyil.", details: [] },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: "BAD_REQUEST", message: "Yanlış JSON.", details: [] }, { status: 400 });
  }

  const name =
    body && typeof body === "object" && "name" in body && typeof body.name === "string"
      ? body.name
      : "";
  const cleanName = name.trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    return NextResponse.json({ code: "BAD_REQUEST", message: "Ad 2-80 simvol arasında olmalıdır.", details: [] }, { status: 400 });
  }
  const updated = isPrismaPersistenceEnabled()
    ? await updatePrismaUserName(user, cleanName)
    : updateUserName(user.id, cleanName);
  if (!updated) {
    return NextResponse.json(
      { code: "BAD_REQUEST", message: "Ad boş ola bilməz.", details: [] },
      { status: 400 },
    );
  }
  return NextResponse.json(updated, { status: 200 });
}
