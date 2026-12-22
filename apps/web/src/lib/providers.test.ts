import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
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
  getPaymentGatewayStatus,
  resolveSafeAppOrigin,
  createStripeRefund,
  getStripeRefundStatus,
} from "./paymentGateway";
import { generateNumericOtp, hashOtpValue, verifyHashedOtp, getSmsGatewayStatus, getSmsNotificationDeliveryStatus, dispatchOtpViaSmsGateway } from "./smsGateway";
import type { NextRequest } from "next/server";

const mutableEnv = process.env as unknown as Record<string, string | undefined>;

describe("Production configuration must fail closed", () => {
  it("does not permit sandbox payment or SMS providers in production", () => {
    const previous = {
      nodeEnv: process.env.NODE_ENV,
      paymentProvider: process.env.PAYMENT_PROVIDER,
      smsProvider: process.env.SMS_PROVIDER,
    };
    try {
      mutableEnv.NODE_ENV = "production";
      process.env.PAYMENT_PROVIDER = "sandbox";
      process.env.SMS_PROVIDER = "sandbox";
      expect(() => getPaymentGatewayStatus()).toThrow(/forbidden in production/i);
      expect(() => getSmsGatewayStatus()).toThrow(/forbidden in production/i);
    } finally {
      if (previous.nodeEnv === undefined) delete mutableEnv.NODE_ENV; else mutableEnv.NODE_ENV = previous.nodeEnv;
      if (previous.paymentProvider === undefined) delete process.env.PAYMENT_PROVIDER; else process.env.PAYMENT_PROVIDER = previous.paymentProvider;
      if (previous.smsProvider === undefined) delete process.env.SMS_PROVIDER; else process.env.SMS_PROVIDER = previous.smsProvider;
    }
  });

  it("requires webhook verification and a stable OTP secret before enabling production providers", () => {
    const keys = [
      "NODE_ENV", "PAYMENT_PROVIDER", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET",
      "SMS_PROVIDER", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER", "OTP_HMAC_SECRET",
    ] as const;
    const previous = Object.fromEntries(keys.map((key) => [key, mutableEnv[key]]));
    try {
      mutableEnv.NODE_ENV = "production";
      mutableEnv.PAYMENT_PROVIDER = "stripe";
      mutableEnv.STRIPE_SECRET_KEY = "sk_test_config_only";
      delete mutableEnv.STRIPE_WEBHOOK_SECRET;
      expect(() => getPaymentGatewayStatus()).toThrow(/live PAYMENT_PROVIDER/i);
      mutableEnv.STRIPE_WEBHOOK_SECRET = "whsec_test_config_only";
      expect(getPaymentGatewayStatus()).toMatchObject({ mode: "live", provider: "stripe" });

      mutableEnv.SMS_PROVIDER = "twilio";
      mutableEnv.TWILIO_ACCOUNT_SID = "AC00000000000000000000000000000000";
      mutableEnv.TWILIO_AUTH_TOKEN = "test-token";
      mutableEnv.TWILIO_FROM_NUMBER = "+15005550006";
      delete mutableEnv.OTP_HMAC_SECRET;
      expect(() => getSmsGatewayStatus()).toThrow(/live SMS_PROVIDER/i);
      mutableEnv.OTP_HMAC_SECRET = "x".repeat(32);
      expect(getSmsGatewayStatus()).toMatchObject({ mode: "live", provider: "twilio" });
    } finally {
      for (const key of keys) {
        const value = previous[key];
        if (value === undefined) delete mutableEnv[key];
        else mutableEnv[key] = value;
      }
    }
  });

  it("requires a configured trusted HTTPS application origin in production", () => {
    const previous = { nodeEnv: process.env.NODE_ENV, appUrl: process.env.APP_URL };
    const request = new Request("https://internal.example/api", {
      headers: { "x-forwarded-host": "attacker.example", "x-forwarded-proto": "http" },
    }) as NextRequest;
    try {
      mutableEnv.NODE_ENV = "production";
      delete process.env.APP_URL;
      expect(() => resolveSafeAppOrigin(request)).toThrow(/APP_URL must be configured/i);
      process.env.APP_URL = "https://istag.example";
      expect(resolveSafeAppOrigin(request)).toBe("https://istag.example");
    } finally {
      if (previous.nodeEnv === undefined) delete mutableEnv.NODE_ENV; else mutableEnv.NODE_ENV = previous.nodeEnv;
      if (previous.appUrl === undefined) delete process.env.APP_URL; else process.env.APP_URL = previous.appUrl;
    }
  });

  it("requires a stable OTP HMAC secret in production", () => {
    const previous = { nodeEnv: process.env.NODE_ENV, otpSecret: process.env.OTP_HMAC_SECRET };
    try {
      mutableEnv.NODE_ENV = "production";
      delete process.env.OTP_HMAC_SECRET;
      expect(() => hashOtpValue("+994501234567", "123456")).toThrow(/OTP_HMAC_SECRET/i);
    } finally {
      if (previous.nodeEnv === undefined) delete mutableEnv.NODE_ENV; else mutableEnv.NODE_ENV = previous.nodeEnv;
      if (previous.otpSecret === undefined) delete process.env.OTP_HMAC_SECRET; else process.env.OTP_HMAC_SECRET = previous.otpSecret;
    }
  });
});

describe("Outbound notification SMS provider is independent from OTP verification", () => {
  it("does not treat Twilio Verify as an outbound notification sender", () => {
    const keys = [
      "NODE_ENV", "SMS_PROVIDER", "SMS_NOTIFICATION_PROVIDER",
      "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER", "TWILIO_SENDER_ID", "TWILIO_VERIFY_SERVICE_SID", "OTP_HMAC_SECRET",
      "SMS_WEBHOOK_URL", "SMS_WEBHOOK_TOKEN",
    ] as const;
    const previous = Object.fromEntries(keys.map((key) => [key, mutableEnv[key]]));
    try {
      mutableEnv.NODE_ENV = "production";
      mutableEnv.SMS_PROVIDER = "twilio_verify";
      mutableEnv.TWILIO_ACCOUNT_SID = "AC00000000000000000000000000000000";
      mutableEnv.TWILIO_AUTH_TOKEN = "test-token";
      mutableEnv.TWILIO_VERIFY_SERVICE_SID = "VA00000000000000000000000000000000";
      delete mutableEnv.TWILIO_FROM_NUMBER;
      delete mutableEnv.SMS_NOTIFICATION_PROVIDER;

      expect(getSmsGatewayStatus()).toMatchObject({ mode: "live", provider: "twilio_verify" });
      expect(getSmsNotificationDeliveryStatus()).toMatchObject({ mode: "disabled", provider: "disabled" });

      mutableEnv.SMS_NOTIFICATION_PROVIDER = "twilio";
      mutableEnv.TWILIO_SENDER_ID = "ISTAG";
      delete mutableEnv.TWILIO_FROM_NUMBER;
      expect(getSmsNotificationDeliveryStatus()).toMatchObject({ mode: "live", provider: "twilio" });

      mutableEnv.SMS_PROVIDER = "twilio";
      mutableEnv.OTP_HMAC_SECRET = "x".repeat(32);
      expect(getSmsGatewayStatus()).toMatchObject({ mode: "live", provider: "twilio" });

      mutableEnv.SMS_NOTIFICATION_PROVIDER = "webhook";
      mutableEnv.SMS_WEBHOOK_URL = "https://sms-gateway.example.test/send";
      mutableEnv.SMS_WEBHOOK_TOKEN = "notification-token";
      expect(getSmsNotificationDeliveryStatus()).toMatchObject({ mode: "live", provider: "webhook" });
    } finally {
      for (const key of keys) {
        const value = previous[key];
        if (value === undefined) delete mutableEnv[key];
        else mutableEnv[key] = value;
      }
    }
  });
});

describe("Azerbaijan Twilio sender ID support", () => {
  it("uses the alphanumeric sender ID for direct OTP delivery", async () => {
    const keys = [
      "NODE_ENV", "SMS_PROVIDER", "OTP_HMAC_SECRET", "TWILIO_ACCOUNT_SID",
      "TWILIO_AUTH_TOKEN", "TWILIO_SENDER_ID", "TWILIO_FROM_NUMBER",
    ] as const;
    const previous = Object.fromEntries(keys.map((key) => [key, mutableEnv[key]]));
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ sid: "SM-otp-1" }),
      { status: 201, headers: { "Content-Type": "application/json" } },
    ));
    try {
      mutableEnv.NODE_ENV = "test";
      mutableEnv.SMS_PROVIDER = "twilio";
      mutableEnv.OTP_HMAC_SECRET = "o".repeat(32);
      mutableEnv.TWILIO_ACCOUNT_SID = "AC00000000000000000000000000000000";
      mutableEnv.TWILIO_AUTH_TOKEN = "test-auth-token";
      mutableEnv.TWILIO_SENDER_ID = "ISTAG";
      delete mutableEnv.TWILIO_FROM_NUMBER;
      vi.stubGlobal("fetch", fetchMock);

      const result = await dispatchOtpViaSmsGateway("+994501112233");
      expect(result).toMatchObject({ ok: true, mode: "live", provider: "twilio" });
      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(new URLSearchParams(String(init.body)).get("From")).toBe("ISTAG");
      expect(new URLSearchParams(String(init.body)).get("To")).toBe("+994501112233");
    } finally {
      vi.unstubAllGlobals();
      for (const key of keys) {
        const value = previous[key];
        if (value === undefined) delete mutableEnv[key];
        else mutableEnv[key] = value;
      }
    }
  });
});

describe("Stripe refund adapter", () => {
  it("sends the exact amount with a stable idempotency key", async () => {
    const previous = process.env.STRIPE_SECRET_KEY;
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ id: "re_test_123", status: "succeeded" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    try {
      process.env.STRIPE_SECRET_KEY = "sk_test_refund";
      vi.stubGlobal("fetch", fetchMock);
      const result = await createStripeRefund({
        paymentIntentId: "pi_test_123",
        amountQepik: 1250,
        idempotencyKey: "istag-refund:refund-123",
        refundId: "refund-123",
      });
      expect(result).toEqual({ id: "re_test_123", status: "succeeded" });
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe("https://api.stripe.com/v1/refunds");
      expect(new Headers(init.headers).get("Idempotency-Key")).toBe("istag-refund:refund-123");
      expect(new URLSearchParams(String(init.body)).get("amount")).toBe("1250");
      expect(new URLSearchParams(String(init.body)).get("payment_intent")).toBe("pi_test_123");
    } finally {
      vi.unstubAllGlobals();
      if (previous === undefined) delete process.env.STRIPE_SECRET_KEY;
      else process.env.STRIPE_SECRET_KEY = previous;
    }
  });
});

describe("Stripe refund status reconciliation", () => {
  it("retrieves the current provider status for an existing refund", async () => {
    const previous = process.env.STRIPE_SECRET_KEY;
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ id: "re_1234567890", status: "succeeded" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    try {
      process.env.STRIPE_SECRET_KEY = "sk_test_refund";
      vi.stubGlobal("fetch", fetchMock);
      await expect(getStripeRefundStatus("re_1234567890")).resolves.toEqual({
        id: "re_1234567890",
        status: "succeeded",
      });
      expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.stripe.com/v1/refunds/re_1234567890");
      expect(new Headers((fetchMock.mock.calls[0]?.[1] as RequestInit).headers).get("Authorization")).toBe("Bearer sk_test_refund");
    } finally {
      vi.unstubAllGlobals();
      if (previous === undefined) delete process.env.STRIPE_SECRET_KEY;
      else process.env.STRIPE_SECRET_KEY = previous;
    }
  });
});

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
