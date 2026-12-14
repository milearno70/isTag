import { NextRequest, NextResponse } from "next/server";
import { getUserBySession } from "@/lib/mockStore";

export async function GET(request: NextRequest) {
  const token = request.cookies.get("session")?.value;
  const user = getUserBySession(token);
  if (!user) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Sessiya aktiv deyil.", details: [] },
      { status: 401 },
    );
  }
  return NextResponse.json(user, { status: 200 });
}
