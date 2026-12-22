import { expect, test } from "@playwright/test";

test.use({ storageState: "e2e/.auth/customer.json" });

test("customer landing and reservation pages reflow at narrow mobile widths", async ({ page }) => {
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 812 });

    for (const route of ["/", "/reservations"]) {
      const response = await page.goto(route);
      expect(response?.status(), `${route} should load at ${width}px`).toBe(200);
      await expect(page.locator("body")).not.toContainText("Internal Server Error");

      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
      }));

      expect(
        Math.max(dimensions.document, dimensions.body),
        `Unexpected horizontal overflow on ${route} at ${width}px: ${JSON.stringify(dimensions)}`,
      ).toBeLessThanOrEqual(dimensions.viewport + 1);
    }
  }
});


test.describe("partner reservation check-in on mobile", () => {
  test.use({ storageState: "e2e/.auth/partner.json" });

  test("partner scanner and manual check-in remain usable without horizontal overflow", async ({ page }) => {
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 844 });
      const response = await page.goto("/partner/table-reservations");
      expect(response?.status(), "partner reservation page should load at " + width + "px").toBe(200);
      await expect(page.getByRole("heading", { name: "QR check-in" })).toBeVisible();
      await expect(page.getByRole("region", { name: "QR kamera skaneri" })).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Müştərinin birdəfəlik QR tokeni" })).toBeVisible();

      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
      }));
      expect(
        Math.max(dimensions.document, dimensions.body),
        "Unexpected horizontal overflow on partner check-in at " + width + "px: " + JSON.stringify(dimensions),
      ).toBeLessThanOrEqual(dimensions.viewport + 1);
    }
  });
});
