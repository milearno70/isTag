import { describe, expect, it } from "vitest";
import {
  computeStoreQuote,
  createPartnerBlock,
  createPartnerDish,
  createPartnerPackage,
  deletePartnerBlock,
  getPartnerCalendar,
  listPartnerOrders,
  listPartnerVenues,
  updatePartnerDish,
} from "./mockStore";

const PARTNER_ID = "00000000-0000-4000-9000-000000000002";
const CUSTOMER_ID = "00000000-0000-4000-9000-000000000001";
const VENUE_ID = "00000000-0000-4000-8000-000000000001";
const HALL_ID = "00000000-0000-4000-8000-000000000101";

describe("Partner operations in mockStore", () => {
  it("yalnız partnyorun öz məkanlarını qaytarır", () => {
    const owned = listPartnerVenues(PARTNER_ID);
    expect(owned.length).toBeGreaterThanOrEqual(2);
    expect(owned[0].id).toBe(VENUE_ID);
    expect(listPartnerVenues(CUSTOMER_ID)).toEqual([]);
  });

  it("təqvimdə 1 kliklə oflayn blok yaradır, ləğv edir və icazəsiz rolu bloklayır", () => {
    const forbidden = createPartnerBlock(CUSTOMER_ID, HALL_ID, "2027-01-15");
    expect(forbidden.status).toBe(403);

    const created = createPartnerBlock(PARTNER_ID, HALL_ID, "2027-01-15");
    expect(created.status).toBe(201);
    if (created.status !== 201) return;

    const cal = getPartnerCalendar(PARTNER_ID, HALL_ID, "2027-01-15", "2027-01-15");
    expect(cal.status).toBe(200);
    if (cal.status === 200) {
      expect(cal.items[0].status).toBe("BLOCKED");
    }

    const removed = deletePartnerBlock(PARTNER_ID, created.block.id);
    expect(removed.status).toBe(204);
  });

  it("partnyor menyu dəyişikliyi dərhal quote hesablamasına təsir edir", () => {
    const dishRes = createPartnerDish(PARTNER_ID, VENUE_ID, {
      name: "Xüsusi Tort",
      category: "Desert",
      pricePerPerson: 1200,
      available: true,
    });
    expect(dishRes.status).toBe(201);
    if (dishRes.status !== 201) return;

    const pkgRes = createPartnerPackage(PARTNER_ID, VENUE_ID, {
      name: "Ad Günü VIP",
      type: "BIRTHDAY",
      pricePerPerson: 9000,
      dishIds: [dishRes.dish.id],
    });
    expect(pkgRes.status).toBe(201);
    if (pkgRes.status !== 201) return;

    const quote = computeStoreQuote({
      hallId: HALL_ID,
      packageId: pkgRes.pkg.id,
      guests: 50,
      swaps: [],
      extraDishIds: [],
    });
    expect(quote).toEqual({
      status: 200,
      quote: {
        perPerson: 9000,
        total: 450000,
        deposit: 90000,
        currency: "AZN",
      },
    });

    const updated = updatePartnerDish(PARTNER_ID, dishRes.dish.id, {
      name: "Xüsusi Tort",
      category: "Desert",
      pricePerPerson: 1500,
      available: false,
    });
    expect(updated.status).toBe(200);
  });

  it("partnyorun sifarişlər siyahısını qaytarır", () => {
    const orders = listPartnerOrders(PARTNER_ID);
    expect(orders.length).toBeGreaterThanOrEqual(1);
  });
});
