import { describe, expect, it } from "vitest";
import { qrcodegen } from "./qrcodegen";

describe("local QR token encoder", () => {
  it("encodes a 64-character single-use token into a deterministic QR matrix", () => {
    const token = "0123456789abcdef".repeat(4);
    const first = qrcodegen.QrCode.encodeText(token, qrcodegen.QrCode.Ecc.MEDIUM);
    const second = qrcodegen.QrCode.encodeText(token, qrcodegen.QrCode.Ecc.MEDIUM);

    expect(first.size).toBeGreaterThanOrEqual(21);
    expect(first.size).toBeLessThanOrEqual(177);
    expect(first.getModule(0, 0)).toBe(true);
    expect(first.getModule(1, 1)).toBe(false);
    expect(first.getModule(3, 3)).toBe(true);

    const firstMatrix = Array.from({ length: first.size }, (_, y) =>
      Array.from({ length: first.size }, (_, x) => first.getModule(x, y) ? "1" : "0").join(""),
    );
    const secondMatrix = Array.from({ length: second.size }, (_, y) =>
      Array.from({ length: second.size }, (_, x) => second.getModule(x, y) ? "1" : "0").join(""),
    );
    expect(secondMatrix).toEqual(firstMatrix);
  });
});
