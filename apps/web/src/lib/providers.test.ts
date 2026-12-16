import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  applyPaymentWebhook,
  createUserReservation,
  getStore,
  requestOtpCode,
  verifyOtpCode,
  WEBHOOK_SECRET,
} from "./mockStore";
import {
  signEpointPayload,
  verifyEpointWebhook,
  verifyGenericHmacWebhookSignature,
  verifyStripeWebhookSignature,
} from "./paymentGateway";
import { generateNumericOtp, hashOtpValue, verifyHashedOtp } from "./smsGateway";

describe("SMS OTP gateway & hashed challenge security", () => {
  it("6 rəqəmli dinamik OTP yaradır, HMAC ilə hash-ləyir və təhlükəsiz yoxlayır", () => {
    const code = generateNumericOtp();
    expect(code).toMatch(/^\d{6}$/);
    const phone = "+994507778899";
    const hashed = hashOtpValue(phone, code);
    expect(verifyHashedOtp(phone, code, hashed)).toBe(true);
    expect(verifyHashedOtp(phone, "000000", hashed)).toBe(false);
    expect(verifyHashedOtp("+994501112233", code, hashed)).toBe(false);
  });

  it("canlı SMS kodu ilə yoxlamanı təsdiqləyir və 5 səhv cəhddən sonra bloklayır", () => {
    const phone = "+994508889900";
    const liveCode = "492817";
    const req = requestOtpCode(phone, { customCodeHash: hashOtpValue(phone, liveCode) });
    expect(req.status).toBe(202);

    // Rate limit immediately enforced on repeat request
    const repeat = requestOtpCode(phone);
    expect(repeat.status).toBe(429);

    // Wrong code attempt fails
    const bad = verifyOtpCode(phone, "123456");
    expect(bad.status).toBe(400);

    // Valid dynamic code succeeds
    const good = verifyOtpCode(phone, liveCode);
    expect(good.status).toBe(200);

    // Exhaust 5 bad attempts on a fresh phone
    const lockPhone = "+994508889901";
    expect(requestOtpCode(lockPhone, { customCodeHash: hashOtpValue(lockPhone, "654321") }).status).toBe(202);
    for (let i = 0; i < 5; i += 1) {
      expect(verifyOtpCode(lockPhone, "000000").status).toBe(400);
    }
    expect(verifyOtpCode(lockPhone, "654321").status).toBe(429);

    // Expired OTP returns 400 OTP_EXPIRED
    const expPhone = "+994508889902";
    expect(requestOtpCode(expPhone, { customCodeHash: hashOtpValue(expPhone, "112233") }).status).toBe(202);
    const challenge = getStore().otps.get(expPhone);
    if (challenge) challenge.expiresAt = Date.now() - 1000;
    const expiredRes = verifyOtpCode(expPhone, "112233");
    expect(expiredRes.status).toBe(400);
    if (expiredRes.status !== 200) expect(expiredRes.code).toBe("OTP_EXPIRED");
  });
});

describe("Payment gateway signatures & webhook safeguards", () => {
  it("Epoint SHA-1 imzasını doğrulayır və saxta imzanı rədd edir", () => {
    const priv = "epoint-test-private-key";
    const dataB64 = Buffer.from(JSON.stringify({ order_id: "res-123", status: "success", amount: "10.00", transaction: "tx-123" })).toString("base64");
    const sig = signEpointPayload(dataB64, priv);

    const ok = verifyEpointWebhook(dataB64, sig, priv);
    expect(ok).toMatchObject({ ok: true, reservationId: "res-123", outcome: "PAID", amountQepik: 1000, providerTransactionId: "tx-123" });

    const tamperedData = Buffer.from(JSON.stringify({ order_id: "res-999", status: "success", amount: "10.00", transaction: "tx-999" })).toString("base64");
    expect(verifyEpointWebhook(tamperedData, sig, priv)).toEqual({ ok: false });
    expect(verifyEpointWebhook(dataB64, "invalid-sig", priv)).toEqual({ ok: false });
  });

  it("Stripe webhook v1 HMAC-SHA256 imzasını və vaxt pəncərəsini yoxlayır", () => {
    const secret = "whsec_test_stripe_secret";
    const rawBody = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { reservationId: "res-456" }, payment_status: "paid" } },
    });
    const nowSec = 1_765_742_000;
    const expectedHmac = crypto
      .createHmac("sha256", secret)
      .update(`${nowSec}.${rawBody}`, "utf8")
      .digest("hex");

    expect(verifyStripeWebhookSignature(rawBody, `t=${nowSec},v1=${expectedHmac}`, secret, nowSec + 60)).toBe(true);
    expect(verifyStripeWebhookSignature(`${rawBody} `, `t=${nowSec},v1=${expectedHmac}`, secret, nowSec + 60)).toBe(
      false,
    );
    expect(verifyStripeWebhookSignature(rawBody, `t=${nowSec},v1=${expectedHmac}`, secret, nowSec + 400)).toBe(false);
  });

  it("Ümumi HMAC-SHA256 webhook imzasını doğrulayır", () => {
    const secret = "custom-hmac-secret";
    const body = JSON.stringify({ reservationId: "res-789", outcome: "PAID" });
    const sigHex = crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");

    expect(verifyGenericHmacWebhookSignature(body, `sha256=${sigHex}`, secret)).toBe(true);
    expect(verifyGenericHmacWebhookSignature(body, sigHex, secret)).toBe(true);
    expect(verifyGenericHmacWebhookSignature(body, "wrong", secret)).toBe(false);
    // A shared secret is not a signature; accepting it bypasses payload authentication.
    expect(verifyGenericHmacWebhookSignature(body, secret, secret)).toBe(false);
  });

  it("Hold vaxtı bitdikdən sonra gələn PAID webhook ödənişini refund növbəsinə salır", () => {
    const cust = { id: "cust-late", phone: "+994504445566", role: "CUSTOMER" as const };
    const created = createUserReservation(
      cust,
      "late-webhook-key",
      "2027-09-12",
      {
        hallId: "00000000-0000-4000-8000-000000000601",
        packageId: "00000000-0000-4000-8200-000000000601",
        guests: 40,
        swaps: [],
        extraDishIds: [],
      },
    );
    expect(created.status).toBe(201);
    if (created.status !== 201) return;

    // Force hold expiration in store
    const stored = getStore().reservations.get(created.reservation.id);
    expect(stored).toBeDefined();
    if (stored) {
      stored.expiresAt = new Date(Date.now() - 60_000).toISOString();
    }

    const res = applyPaymentWebhook(WEBHOOK_SECRET, created.reservation.id, "PAID");
    expect(res.status).toBe(204);
    expect(stored?.status).toBe("EXPIRED");
    expect(getStore().refunds.some((r) => r.paymentId === `pay_${created.reservation.id}` && r.status === "PENDING")).toBe(
      true,
    );
  });
});
