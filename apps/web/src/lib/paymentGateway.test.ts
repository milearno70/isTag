import { afterEach, describe, expect, it, vi } from "vitest";
import { createHostedCheckoutSession } from "./paymentGateway";

const reservationId = "a7d43d31-7a21-4f47-8f5e-4c56d4c8b6e1";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createHostedCheckoutSession", () => {
  it("does not call a provider in explicit sandbox mode", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "sandbox");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await createHostedCheckoutSession({
      reservationId,
      amountQepik: 2500,
      venueName: "IS-TAG Test Venue",
      date: "2027-01-15",
      lang: "az",
      origin: "http://localhost:3000",
    });

    expect(result).toEqual({ provider: "sandbox", mode: "sandbox", redirectUrl: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends a stable Stripe idempotency key and bounded request timeout", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "stripe");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_istag");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_istag");
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ url: "https://checkout.stripe.com/c/pay/cs_test_123" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    const result = await createHostedCheckoutSession({
      reservationId,
      amountQepik: 2599,
      venueName: "IS-TAG Test Venue",
      date: "2027-01-15",
      lang: "en",
      origin: "https://istag.example",
    });

    expect(result).toEqual({
      provider: "stripe",
      mode: "live",
      redirectUrl: "https://checkout.stripe.com/c/pay/cs_test_123",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(new Headers(init.headers).get("Idempotency-Key")).toBe(`istag-checkout:${reservationId}`);
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer sk_test_istag");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect((init.signal as AbortSignal).aborted).toBe(false);
    const params = new URLSearchParams(String(init.body));
    expect(params.get("line_items[0][price_data][unit_amount]")).toBe("2599");
    expect(params.get("metadata[reservationId]")).toBe(reservationId);
  });

  it("rejects malformed reservation IDs and non-positive amounts before network access", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "stripe");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_istag");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_istag");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(createHostedCheckoutSession({
      reservationId: "invalid/reservation",
      amountQepik: 2500,
      venueName: "Venue",
      date: "2027-01-15",
      lang: "az",
      origin: "https://istag.example",
    })).rejects.toThrow("Invalid checkout reservation or amount.");

    await expect(createHostedCheckoutSession({
      reservationId,
      amountQepik: 0,
      venueName: "Venue",
      date: "2027-01-15",
      lang: "az",
      origin: "https://istag.example",
    })).rejects.toThrow("Invalid checkout reservation or amount.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a redirect outside Stripe Checkout's trusted domain", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "stripe");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_istag");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_istag");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ url: "https://attacker.example/pay" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )));

    await expect(createHostedCheckoutSession({
      reservationId,
      amountQepik: 2500,
      venueName: "Venue",
      date: "2027-01-15",
      lang: "az",
      origin: "https://istag.example",
    })).rejects.toThrow("Stripe ödəniş sessiyası yaradıla bilmədi.");
  });
});
