import { describe, expect, it } from "vitest";
import { createHomeSearchSchema, homeSearchSchema } from "./home-search";
import { getFilterValidationErrors } from "./filters";

const today = "2026-12-10";

describe("homeSearchSchema", () => {
  it("accepts the agreed district and positive guest count", () => {
    expect(homeSearchSchema.safeParse({
      district: "Nərimanov",
      date: "",
      guests: "150",
    }).success).toBe(true);
  });

  it("rejects an unknown district", () => {
    const result = homeSearchSchema.safeParse({
      district: "Gəncə",
      date: "",
      guests: "",
    });

    expect(result.success).toBe(false);
  });

  it("rejects past dates and non-positive guest counts", () => {
    const result = createHomeSearchSchema(today).safeParse({
      district: "",
      date: "2000-01-01",
      guests: "0",
    });

    expect(result.success).toBe(false);
  });

  it.each([
    ["2026-02-30", "", "Tarixi YYYY-MM-DD formatında düzgün daxil edin."],
    ["2026-12-09", "", "Keçmiş tarix seçmək olmaz."],
    ["", "0", "Qonaq sayı 1–99999 arasında tam ədəd olmalıdır."],
    ["", "-5", "Qonaq sayı 1–99999 arasında tam ədəd olmalıdır."],
  ])("ana səhifə və məkan filtrində eyni qaydanı tətbiq edir", (date, guests, expectedMessage) => {
    const homeResult = createHomeSearchSchema(today).safeParse({ district: "", date, guests });
    const listErrors = getFilterValidationErrors({ date, guests }, today);
    const field = date ? "date" : "guests";
    const homeMessage = homeResult.success
      ? undefined
      : homeResult.error.issues.find((issue) => issue.path[0] === field)?.message;

    expect(homeMessage).toBe(expectedMessage);
    expect(listErrors[field]).toBe(expectedMessage);
  });
});
