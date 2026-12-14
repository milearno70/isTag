"use client";

import type { components } from "./api/schema";
import { formatMoney } from "./format";
import { buildReceiptPdf } from "./reservation";

type Reservation = components["schemas"]["Reservation"];

export function downloadClientReceiptPdf(r: Reservation, customerLabel: string) {
  const bytes = buildReceiptPdf([
    `Rezervasiya ID: ${r.id}`,
    `Mekan: ${r.venueName}`,
    `Tedbir tarixi: ${r.date}`,
    `Qonaq sayi: ${r.guests}`,
    `Adambasi mebleg: ${formatMoney(r.quote.perPerson)}`,
    `Umumi mebleg: ${formatMoney(r.quote.total)}`,
    `Odenilmis beh (20%): ${formatMoney(r.quote.deposit)}`,
    `Status: ${r.status}`,
    `Musteri: ${customerLabel}`,
  ]);

  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `is-tag-receipt-${r.id.slice(0, 8)}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
