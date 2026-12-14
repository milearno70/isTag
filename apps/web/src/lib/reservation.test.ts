import { describe, expect, it } from "vitest";
import {
  buildReceiptPdf,
  formatCountdown,
  getRemainingSeconds,
  isValidAzPhone,
  isValidOtpCode,
} from "./reservation";

describe("reservation helpers", () => {
  it("Azərbaycan telefon formatını yoxlayır", () => {
    expect(isValidAzPhone("+994501234567")).toBe(true);
    expect(isValidAzPhone("0501234567")).toBe(false);
    expect(isValidAzPhone("+99450123")).toBe(false);
  });

  it("6 rəqəmli OTP formatını yoxlayır", () => {
    expect(isValidOtpCode("123456")).toBe(true);
    expect(isValidOtpCode("12345")).toBe(false);
    expect(isValidOtpCode("12ab56")).toBe(false);
  });

  it("expiresAt üzrə qalan saniyələri və MM:SS formatını hesablayır", () => {
    const now = Date.parse("2026-12-14T10:00:00.000Z");
    const expires = "2026-12-14T10:15:00.000Z";
    expect(getRemainingSeconds(expires, now)).toBe(900);
    expect(formatCountdown(900)).toBe("15:00");
    expect(getRemainingSeconds("2026-12-14T09:59:00.000Z", now)).toBe(0);
    expect(formatCountdown(0)).toBe("00:00");
  });

  it("etibarlı PDF qəbz baytları yaradır", () => {
    const bytes = buildReceiptPdf(["Məkan: Buta Palace", "Məbləğ: 2550.00 AZN"]);
    const header = new TextDecoder().decode(bytes.slice(0, 8));
    expect(header).toBe("%PDF-1.4");
  });
});
