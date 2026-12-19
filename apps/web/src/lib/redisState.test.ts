import { describe, expect, it } from "vitest";
import {
  acquireReservationLock,
  releaseReservationLock,
  claimOtpResend,
  saveOtpState,
  incrementOtpAttempts,
  consumeOtpState,
  getOtpState,
  saveSession,
  getSession,
  deleteSession,
} from "./redisState";

describe("reservation soft locks", () => {
  it("makes FULL_DAY conflict with DAY and EVENING", async () => {
    const hallId = "redis-test-full-day";
    const first = await acquireReservationLock({ hallId, date: "2030-01-10", slot: "FULL_DAY" }, "token-a");
    expect(first).not.toBeNull();

    const day = await acquireReservationLock({ hallId, date: "2030-01-10", slot: "DAY" }, "token-b");
    const evening = await acquireReservationLock({ hallId, date: "2030-01-10", slot: "EVENING" }, "token-c");
    expect(day).toBeNull();
    expect(evening).toBeNull();

    await releaseReservationLock(first!.keys, first!.token);
  });

  it("allows DAY and EVENING to coexist but blocks a later FULL_DAY lock", async () => {
    const hallId = "redis-test-partial";
    const day = await acquireReservationLock({ hallId, date: "2030-01-11", slot: "DAY" }, "token-day");
    const evening = await acquireReservationLock({ hallId, date: "2030-01-11", slot: "EVENING" }, "token-evening");
    expect(day).not.toBeNull();
    expect(evening).not.toBeNull();

    const full = await acquireReservationLock({ hallId, date: "2030-01-11", slot: "FULL_DAY" }, "token-full");
    expect(full).toBeNull();

    await releaseReservationLock(day!.keys, day!.token);
    await releaseReservationLock(evening!.keys, evening!.token);
  });

  it("does not release a lock owned by another token", async () => {
    const hallId = "redis-test-owner";
    const first = await acquireReservationLock({ hallId, date: "2030-01-12", slot: "DAY" }, "owner-a");
    expect(first).not.toBeNull();

    await releaseReservationLock(first!.keys, "owner-b");
    const conflict = await acquireReservationLock({ hallId, date: "2030-01-12", slot: "DAY" }, "owner-c");
    expect(conflict).toBeNull();

    await releaseReservationLock(first!.keys, first!.token);
  });
});

describe("OTP storage atomicity", () => {
  it("rate-limits resend claims, counts attempts, and consumes a challenge only once", async () => {
    const phone = "+994509991122";
    expect(await claimOtpResend(phone, 60)).toBe(0);
    expect(await claimOtpResend(phone, 60)).toBeGreaterThan(0);

    await saveOtpState(phone, { codeHash: "test-hash", expiresAt: Date.now() + 60_000, attempts: 0 }, 60);
    expect(await incrementOtpAttempts(phone)).toBe(1);
    expect((await getOtpState(phone))?.attempts).toBe(1);
    for (let attempt = 2; attempt <= 5; attempt += 1) {
      expect(await incrementOtpAttempts(phone)).toBe(attempt);
    }
    expect(await incrementOtpAttempts(phone)).toBe(0);
    expect(await consumeOtpState(phone)).toBe(true);
    expect(await consumeOtpState(phone)).toBe(false);
  });
});


describe("OTP concurrency and expiry", () => {
  it("never accepts more than five attempts when requests race", async () => {
    const phone = "+994509991123";
    await saveOtpState(phone, { codeHash: "test-hash", expiresAt: Date.now() + 60_000, attempts: 0 }, 60);
    const results = await Promise.all(Array.from({ length: 8 }, () => incrementOtpAttempts(phone)));
    expect(results.filter((value) => value > 0).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(results.filter((value) => value === 0)).toHaveLength(3);
  });

  it("consumes a challenge exactly once under concurrent verification", async () => {
    const phone = "+994509991124";
    await saveOtpState(phone, { codeHash: "test-hash", expiresAt: Date.now() + 60_000, attempts: 0 }, 60);
    const results = await Promise.all(Array.from({ length: 6 }, () => consumeOtpState(phone)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.filter((value) => !value)).toHaveLength(5);
  });

  it("does not return an expired OTP challenge", async () => {
    const phone = "+994509991125";
    await saveOtpState(phone, { codeHash: "expired-hash", expiresAt: Date.now() - 1_000, attempts: 0 }, 1);
    expect(await getOtpState(phone)).toBeNull();
    expect(await consumeOtpState(phone)).toBe(false);
  });
});

describe("session lifecycle", () => {
  it("revokes a session and prevents subsequent reads", async () => {
    const previousPersistence = process.env.PRISMA_PERSISTENCE;
    process.env.PRISMA_PERSISTENCE = "false";
    const token = "redis-state-session-revocation-test";
    const user = {
      id: "00000000-0000-4000-8000-000000000099",
      phone: "+994509991126",
      name: "Session Test",
      role: "CUSTOMER" as const,
    };
    try {
      await saveSession(token, user, 60);
      expect(await getSession(token)).toEqual(user);
      await deleteSession(token);
      expect(await getSession(token)).toBeNull();
    } finally {
      if (previousPersistence === undefined) delete process.env.PRISMA_PERSISTENCE;
      else process.env.PRISMA_PERSISTENCE = previousPersistence;
    }
  });
});
