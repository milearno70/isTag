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

import {
  addVenueReview,
  applyPaymentWebhook,
  cancelUserReservation,
  createPartnerBlock,
  createUserReservation,
  getStore,
  getUserReservation,
  listPartnerOrders,
  listVenueReviews,
  queryCatalogVenues,
  startReservationDeposit,
  WEBHOOK_SECRET,
} from "./mockStore";

describe("reservation & catalog store rules", () => {
  it("keçmiş tarix üçün rezervasiyanı 400 xətası ilə bloklayır", () => {
    const res = createUserReservation(
      { id: "00000000-0000-4000-9000-000000000001", phone: "+994501234567", role: "CUSTOMER" },
      "test-past-date-key",
      "2020-01-01",
      {
        hallId: "00000000-0000-4000-8000-000000000101",
        packageId: "00000000-0000-4000-8200-000000000101",
        guests: 100,
        swaps: [],
        extraDishIds: [],
      },
    );
    expect(res.status).toBe(400);
  });

  it("eyni zal və tarixə ikinci rezervasiyanı 409 xətası ilə bloklayır", () => {
    const selection = {
      hallId: "00000000-0000-4000-8000-000000000301",
      packageId: "00000000-0000-4000-8200-000000000301",
      guests: 120,
      swaps: [],
      extraDishIds: [],
    };
    const first = createUserReservation(
      { id: "cust-1", phone: "+994501111111", role: "CUSTOMER" },
      "race-key-1",
      "2027-06-15",
      selection,
    );
    expect(first.status).toBe(201);

    const second = createUserReservation(
      { id: "cust-2", phone: "+994502222222", role: "CUSTOMER" },
      "race-key-2",
      "2027-06-15",
      selection,
    );
    expect(second.status).toBe(409);
  });

  it("ödəniş tamamlandıqdan sonra təkrar PAID sorğusunu idempotent emal edir", () => {
    const cust = { id: "cust-idem", phone: "+994503333333", role: "CUSTOMER" as const };
    const created = createUserReservation(
      cust,
      "idem-pay-key",
      "2027-07-20",
      {
        hallId: "00000000-0000-4000-8000-000000000501",
        packageId: "00000000-0000-4000-8200-000000000501",
        guests: 50,
        swaps: [],
        extraDishIds: [],
      },
    );
    expect(created.status).toBe(201);
    if (created.status !== 201) return;

    const firstPay = applyPaymentWebhook(WEBHOOK_SECRET, created.reservation.id, "PAID");
    expect(firstPay.status).toBe(204);
    const afterFirst = getUserReservation(cust.id, created.reservation.id);
    expect(afterFirst.status).toBe(200);
    if (afterFirst.status === 200) expect(afterFirst.reservation.status).toBe("CONFIRMED");

    const secondPay = applyPaymentWebhook(WEBHOOK_SECRET, created.reservation.id, "PAID");
    expect(secondPay.status).toBe(204);
    const afterSecond = getUserReservation(cust.id, created.reservation.id);
    expect(afterSecond.status).toBe(200);
    if (afterSecond.status === 200) expect(afterSecond.reservation.status).toBe("CONFIRMED");
  });

  it("tarix filtrində yalnız həmin gün boş zalı olan məkanları qaytarır", () => {
    // 2026-12-22 tarixində Shirvanshah Garden (id: ...002) HELD statusundadır
    const result = queryCatalogVenues({ date: "2026-12-22" });
    expect(result.items.some((v) => v.id === "00000000-0000-4000-8000-000000000002")).toBe(false);
    expect(result.items.some((v) => v.id === "00000000-0000-4000-8000-000000000001")).toBe(true);
  });

  it("məkan üçün qonaq rəyi əlavə edir və siyahılayır", () => {
    const venueId = "00000000-0000-4000-8000-000000000004";
    const created = addVenueReview(
      venueId,
      { id: "u1", phone: "+994501234567", name: "Leyla", role: "CUSTOMER" },
      { rating: 5, eventType: "Toy · 250 qonaq", comment: "Dəniz kənarında əla atmosfer!" },
    );
    expect(created.status).toBe(201);
    const list = listVenueReviews(venueId);
    expect(list.some((r) => r.authorName === "Leyla")).toBe(true);
  });

  it("Azərbaycan hərfləri ilə PDF qəbz yaradır və partner sifariş siyahısını qaytarır", () => {
    const pdf = buildReceiptPdf(["Məkan: Şirvanşah Bağçası · Çinarə Əliyeva", "Beh: 1500.00 ₼"]);
    const content = new TextDecoder().decode(pdf);
    expect(content).toContain("Sirvansah Bagcasi");
    expect(content).toContain("Cinare Eliyeva");
    expect(listPartnerOrders("00000000-0000-4000-9000-000000000002").length).toBeGreaterThan(0);
  });

  it("0, mənfi və zal tutumunu aşan qonaq sayını 422 ilə bloklayır", () => {
    const cust = { id: "cust-cap", phone: "+994501112233", role: "CUSTOMER" as const };
    for (const guests of [0, -10, 5000]) {
      const res = createUserReservation(cust, `cap-${guests}`, "2027-08-10", {
        hallId: "00000000-0000-4000-8000-000000000501", // capacity 80
        packageId: "00000000-0000-4000-8200-000000000501",
        guests,
        swaps: [],
        extraDishIds: [],
      });
      expect(res.status).toBe(422);
    }
  });

  it("başqasının bron ID-sinə girişi 403 ilə bloklayır və partnyor bloku ilə toqquşmanı tutur", () => {
    const owner = { id: "cust-owner", phone: "+994501119988", role: "CUSTOMER" as const };
    const intruder = { id: "cust-intruder", phone: "+994502229988", role: "CUSTOMER" as const };
    const partnerId = "00000000-0000-4000-9000-000000000002";
    const hallId = "00000000-0000-4000-8000-000000000101";

    // Partner blocks date -> customer booking fails with 409
    const blocked = createPartnerBlock(partnerId, hallId, "2027-09-20");
    expect(blocked.status).toBe(201);
    const onBlocked = createUserReservation(owner, "on-blocked", "2027-09-20", {
      hallId,
      packageId: "00000000-0000-4000-8200-000000000101",
      guests: 100,
      swaps: [],
      extraDishIds: [],
    });
    expect(onBlocked.status).toBe(409);

    // Customer holds date -> partner block fails with 409, and intruder gets 403
    const held = createUserReservation(owner, "owner-hold", "2027-09-21", {
      hallId,
      packageId: "00000000-0000-4000-8200-000000000101",
      guests: 100,
      swaps: [],
      extraDishIds: [],
    });
    expect(held.status).toBe(201);
    if (held.status !== 201) return;

    expect(createPartnerBlock(partnerId, hallId, "2027-09-21").status).toBe(409);
    expect(getUserReservation(intruder.id, held.reservation.id).status).toBe(403);
    expect(cancelUserReservation(intruder.id, held.reservation.id).status).toBe(403);
    expect(startReservationDeposit(intruder.id, held.reservation.id).status).toBe(403);

    // Expired hold blocks starting new deposit with 410
    const stored = getStore().reservations.get(held.reservation.id);
    if (stored) stored.expiresAt = new Date(Date.now() - 10_000).toISOString();
    expect(startReservationDeposit(owner.id, held.reservation.id).status).toBe(410);
  });
});

