import { describe, expect, it } from "vitest";
import {
  createAdminRefund,
  listAdminPayments,
  listAdminRefunds,
  listAdminVenues,
  setAdminVenueCommission,
  verifyAdminVenue,
} from "./mockStore";

describe("Super Admin operations in mockStore", () => {
  it("məkanları statusa görə filtrləyir, təsdiqləyir və səbəbsiz rəddi bloklayır", () => {
    const pending = listAdminVenues("PENDING");
    expect(pending.length).toBeGreaterThanOrEqual(1);
    const target = pending[0];

    const noReason = verifyAdminVenue(target.id, "REJECT", "   ");
    expect(noReason.status).toBe(400);

    const approved = verifyAdminVenue(target.id, "APPROVE");
    expect(approved.status).toBe(200);
    if (approved.status === 200) {
      expect(approved.venue.status).toBe("APPROVED");
    }

    const dup = verifyAdminVenue(target.id, "APPROVE");
    expect(dup.status).toBe(409);

    const rejected = verifyAdminVenue(target.id, "REJECT", "Lisenziya müddəti bitib");
    expect(rejected.status).toBe(200);
  });

  it("komissiya dərəcəsini (bps) yoxlayır və yeniləyir", () => {
    const all = listAdminVenues();
    const id = all[0].id;

    expect(setAdminVenueCommission(id, -1).status).toBe(400);
    expect(setAdminVenueCommission(id, 10001).status).toBe(400);

    const ok = setAdminVenueCommission(id, 950);
    expect(ok.status).toBe(200);
    if (ok.status === 200) {
      expect(ok.venue.commissionBps).toBe(950);
    }
  });

  it("PAID ödəniş üçün refund yaradır, limiti aşan və təkrar refund-u bloklayır", () => {
    const paid = listAdminPayments().find((p) => p.status === "PAID");
    expect(paid).toBeDefined();
    if (!paid) return;

    const tooHigh = createAdminRefund(paid.id, paid.amount + 100);
    expect(tooHigh.status).toBe(422);

    const created = createAdminRefund(paid.id, paid.amount);
    expect(created.status).toBe(201);

    const again = createAdminRefund(paid.id, paid.amount);
    expect(again.status).toBe(409);

    expect(listAdminRefunds().some((r) => r.paymentId === paid.id)).toBe(true);
  });
});
