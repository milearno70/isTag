import { describe, expect, it } from "vitest";
import {
  applyPaymentWebhook,
  createAdminRefund,
  createUserReservation,
  getStore,
  listAdminPayments,
  listAdminRefunds,
  listAdminVenues,
  listPartnerApplications,
  reviewPartnerApplication,
  setAdminVenueCommission,
  submitPartnerApplication,
  verifyAdminVenue,
  WEBHOOK_SECRET,
} from "./mockStore";
import { getMockVenueMenu } from "./mockData";

describe("Super Admin & Webhook operations in mockStore", () => {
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

  it("təkrar PAID webhook ödənişi dublikat etmir, vaxtı bitmiş bron üçün isə avtomatik PENDING refund yaradır", () => {
    const store = getStore();
    const customer = Array.from(store.usersByPhone.values()).find((u) => u.role === "CUSTOMER");
    expect(customer).toBeDefined();
    if (!customer) return;

    const venueId = "00000000-0000-4000-8000-000000000003";
    const hallId = "00000000-0000-4000-8000-000000000301";
    const menu = getMockVenueMenu(venueId);
    expect(menu).toBeTruthy();
    if (!menu) return;

    // 1. Normal HELD -> CONFIRMED idempotency check
    const hold = createUserReservation(customer, "idem-webhook-1", "2026-12-28", {
      hallId,
      packageId: menu.packages[0].id,
      guests: 120,
      swaps: [],
      extraDishIds: [],
    });
    expect(hold.status).toBe(201);
    if (hold.status !== 201) return;

    expect(applyPaymentWebhook(WEBHOOK_SECRET, hold.reservation.id, "PAID").status).toBe(204);
    expect(applyPaymentWebhook(WEBHOOK_SECRET, hold.reservation.id, "PAID").status).toBe(204);
    const paidPaymentsForHold = listAdminPayments().filter(
      (p) => p.reservationId === hold.reservation.id && p.status === "PAID",
    );
    expect(paidPaymentsForHold.length).toBe(1);

    // 2. Expired HELD receiving late PAID webhook creates PENDING refund
    const lateHold = createUserReservation(customer, "idem-webhook-2", "2026-12-29", {
      hallId,
      packageId: menu.packages[0].id,
      guests: 100,
      swaps: [],
      extraDishIds: [],
    });
    expect(lateHold.status).toBe(201);
    if (lateHold.status !== 201) return;

    const stored = store.reservations.get(lateHold.reservation.id);
    expect(stored).toBeDefined();
    if (!stored) return;
    stored.expiresAt = new Date(Date.now() - 60_000).toISOString();

    expect(applyPaymentWebhook(WEBHOOK_SECRET, lateHold.reservation.id, "PAID").status).toBe(204);
    const latePayment = listAdminPayments().find(
      (p) => p.reservationId === lateHold.reservation.id && p.status === "PAID",
    );
    expect(latePayment).toBeDefined();
    if (!latePayment) return;
    const autoRefund = listAdminRefunds().find(
      (rf) => rf.paymentId === latePayment.id && rf.status === "PENDING",
    );
    expect(autoRefund).toBeDefined();
  });

  it("tərəfdaş müraciətini qəbul edir və admin tərəfindən baxılmış kimi qeyd edir", () => {
    const bad = submitPartnerApplication("X", "123");
    expect(bad.status).toBe(400);

    const created = submitPartnerApplication("Xəzər Palace", "+994503334455");
    expect(created.status).toBe(201);
    if (created.status !== 201) return;

    expect(listPartnerApplications().some((a) => a.id === created.application.id && a.status === "NEW")).toBe(true);
    const reviewed = reviewPartnerApplication(created.application.id);
    expect(reviewed.status).toBe(200);
    if (reviewed.status === 200) {
      expect(reviewed.application.status).toBe("REVIEWED");
    }
  });
});

