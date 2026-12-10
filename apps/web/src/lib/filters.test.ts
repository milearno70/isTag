import { describe, expect, it } from "vitest";
import { getFilterValidationErrors, getUnknownDistrict, parseFilters } from "./filters";
import { formatMoney, todayInBaku } from "./format";

const today = "2026-12-10";

describe("parseFilters", () => {
  it("düzgün dəyərləri saxlayır", () => {
    expect(parseFilters({ category: "LOUNGE", guests: "40", date: today }, today)).toMatchObject({
      category: "LOUNGE", guests: 40, date: today,
    });
  });
  it.each([
    ["Nəsimi", "Nəsimi"],
    ["nəsimi", "Nəsimi"],
    ["NƏSİMİ", "Nəsimi"],
    ["PİRALLAHI", "Pirallahı"],
  ])("rayonu razılaşdırılmış yazılışa çevirir: %s", (district, expected) => {
    expect(parseFilters({ district }, today).district).toBe(expected);
  });
  it("naməlum rayonu sorğu filtrindən çıxarır və xəbərdarlıq üçün saxlayır", () => {
    const params = { district: "Gəncə" };
    expect(parseFilters(params, today).district).toBeUndefined();
    expect(getUnknownDistrict(params)).toBe("Gəncə");
  });
  it.each(["", undefined])("boş rayon filtrini saxlamır: %s", (district) => {
    expect(parseFilters({ district }, today).district).toBeUndefined();
    expect(getUnknownDistrict({ district })).toBeUndefined();
  });
  it.each(["0", "-5", "1.5", "abc", "1000000"])("yararsız qonaq sayını atır: %s", (guests) => {
    expect(parseFilters({ guests }, today).guests).toBeUndefined();
    expect(getFilterValidationErrors({ guests }, today).guests).toBe(
      "Qonaq sayı 1–99999 arasında tam ədəd olmalıdır.",
    );
  });
  it.each(["2026-12-09", "2027-02-30", "sabah"])("yararsız tarixi atır: %s", (date) => {
    expect(parseFilters({ date }, today).date).toBeUndefined();
    expect(getFilterValidationErrors({ date }, today).date).toBeDefined();
  });
  it("tarix formatı və keçmiş tarix üçün fərqli xəbərdarlıq verir", () => {
    expect(getFilterValidationErrors({ date: "sabah" }, today).date).toBe(
      "Tarixi YYYY-MM-DD formatında düzgün daxil edin.",
    );
    expect(getFilterValidationErrors({ date: "2026-12-09" }, today).date).toBe(
      "Keçmiş tarix seçmək olmaz.",
    );
  });
  it("naməlum kateqoriyanı atır", () => {
    expect(parseFilters({ category: "toString" }, today).category).toBeUndefined();
  });
});

describe("format", () => {
  it("qəpiyi manata çevirir", () => expect(formatMoney(1250)).toBe("12.50 ₼"));
  it("Bakı tarixini verir", () => expect(todayInBaku(new Date("2026-12-09T21:00:00Z"))).toBe("2026-12-10"));
});
