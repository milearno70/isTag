/** Telefon nömrəsi +994XXXXXXXXX formatında olmalıdır. */
export function isValidAzPhone(phone: string): boolean {
  return /^\+994\d{9}$/.test(phone.trim());
}

/** 6 rəqəmli OTP kodu yoxlayır. */
export function isValidOtpCode(code: string): boolean {
  return /^\d{6}$/.test(code.trim());
}

/** `expiresAt` ISO tarixinə qədər qalan saniyələri hesablayır. */
export function getRemainingSeconds(expiresAt: string | undefined, nowMs = Date.now()): number {
  if (!expiresAt) return 0;
  const target = Date.parse(expiresAt);
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.floor((target - nowMs) / 1000));
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** ASCII-safe minimal PDF generator for reservation deposit receipts. */
export function buildReceiptPdf(lines: string[]): Uint8Array {
  const safeAscii = (s: string) =>
    s
      .replace(/ə/g, "e")
      .replace(/Ə/g, "E")
      .replace(/ı/g, "i")
      .replace(/İ/g, "I")
      .replace(/ş/g, "s")
      .replace(/Ş/g, "S")
      .replace(/ç/g, "c")
      .replace(/Ç/g, "C")
      .replace(/ö/g, "o")
      .replace(/Ö/g, "O")
      .replace(/ü/g, "u")
      .replace(/Ü/g, "U")
      .replace(/ğ/g, "g")
      .replace(/Ğ/g, "G")
      .replace(/₼/g, "AZN")
      .replace(/[()\\]/g, "\\$&");

  const contentLines = [
    "BT",
    "/F1 16 Tf",
    "50 760 Td",
    "(IS-TAG - Rezervasiya Qebzi) Tj",
    "/F1 11 Tf",
    "0 -28 Td",
    ...lines.flatMap((line) => [`(${safeAscii(line)}) Tj`, "0 -18 Td"]),
    "ET",
  ].join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(contentLines, "utf8")} >>\nstream\n${contentLines}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}
