import { NextRequest, NextResponse } from "next/server";
import { getUserBySessionAsync } from "./authSession";
import type { User } from "./mockStore";

export async function requireRole(
  request: NextRequest,
  role: User["role"],
): Promise<{ ok: true; user: User } | { ok: false; response: NextResponse }> {
  const user = await getUserBySessionAsync(request.cookies.get("session")?.value);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { code: "UNAUTHORIZED", message: "Zəhmət olmasa daxil olun.", details: [] },
        { status: 401 },
      ),
    };
  }
  if (user.role !== role) {
    return {
      ok: false,
      response: NextResponse.json(
        { code: "FORBIDDEN", message: "Bu bölməyə giriş icazəniz yoxdur.", details: [] },
        { status: 403 },
      ),
    };
  }
  return { ok: true, user };
}

export function apiError(status: number, code: string, message: string) {
  return NextResponse.json({ code, message, details: [] }, { status });
}
