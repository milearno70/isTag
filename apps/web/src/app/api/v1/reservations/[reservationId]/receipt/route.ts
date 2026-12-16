import { getUserBySessionAsync } from "@/lib/authSession";
import { NextRequest, NextResponse } from "next/server";
import { formatMoney } from "@/lib/format";
import { getUserReservation } from "@/lib/mockStore";
import { isPrismaPersistenceEnabled } from "@/lib/prisma";
import { getPrismaReservation } from "@/lib/prismaRepository";
import { buildReceiptPdf } from "@/lib/reservation";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ reservationId: string }> },
) {
  const user = await getUserBySessionAsync(request.cookies.get("session")?.value);
  if (!user) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: "Daxil olun.", details: [] }, { status: 401 });
  }

  const { reservationId } = await params;
  const result = isPrismaPersistenceEnabled()
    ? await getPrismaReservation(user, reservationId)
    : getUserReservation(user.id, reservationId);
  if (result.status !== 200) {
    return NextResponse.json(
      { code: result.status === 403 ? "FORBIDDEN" : "NOT_FOUND", message: result.message, details: [] },
      { status: result.status },
    );
  }

  const r = result.reservation;
  if (r.status !== "CONFIRMED" && r.status !== "COMPLETED") {
    return NextResponse.json(
      { code: "CONFLICT", message: "PDF qəbz yalnız təsdiqlənmiş rezervasiyalar üçün verilir.", details: [] },
      { status: 409 },
    );
  }

  const pdfBytes = buildReceiptPdf([
    `Rezervasiya ID: ${r.id}`,
    `Mekan: ${r.venueName}`,
    `Tedbir tarixi: ${r.date}`,
    `Qonaq sayi: ${r.guests}`,
    `Adambasi mebleg: ${formatMoney(r.quote.perPerson)}`,
    `Umumi mebleg: ${formatMoney(r.quote.total)}`,
    `Odenilmis beh (20%): ${formatMoney(r.quote.deposit)}`,
    `Status: ${r.status}`,
    `Musteri: ${user.phone}`,
  ]);

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="is-tag-receipt-${r.id.slice(0, 8)}.pdf"`,
    },
  });
}
