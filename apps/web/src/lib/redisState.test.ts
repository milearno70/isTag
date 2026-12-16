import { describe, expect, it } from "vitest";
import { acquireReservationLock, releaseReservationLock } from "./redisState";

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
