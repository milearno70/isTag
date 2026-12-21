import { NextRequest, NextResponse } from "next/server";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { listPrismaAdminPayments } from "@/lib/prismaRepository";
import { listAdminPayments } from "@/lib/mockStore";
import { requireRole } from "@/lib/partnerAuth";

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, "ADMIN");
  if (!auth.ok) return auth.response;

  const rawPage = request.nextUrl.searchParams.get("page") ?? "1";
  const rawPageSize = request.nextUrl.searchParams.get("pageSize") ?? "12";
  if (!/^\\d+$/.test(rawPage) || !/^\\d+$/.test(rawPageSize)) {
    return NextResponse.json({ code: "INVALID_PAGINATION", message: "Səhifələmə parametrləri tam ədəd olmalıdır.", details: [] }, { status: 400 });
  }
  const page = Number(rawPage);
  const pageSize = Number(rawPageSize);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000 ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    return NextResponse.json({ code: "INVALID_PAGINATION", message: "page 1-1000000, pageSize 1-50 aralığında olmalıdır.", details: [] }, { status: 400 });
  }

  const skip = (page - 1) * pageSize;
  const persistenceEnabled = isPrismaPersistenceEnabled();
  const result = persistenceEnabled
    ? await listPrismaAdminPayments({ skip, take: pageSize })
    : (() => {
        const all = listAdminPayments();
        return { items: all.slice(skip, skip + pageSize), total: all.length };
      })();
  return NextResponse.json({
    items: result.items,
    page,
    pageSize,
    total: result.total,
    pages: Math.ceil(result.total / pageSize),
  });
}
