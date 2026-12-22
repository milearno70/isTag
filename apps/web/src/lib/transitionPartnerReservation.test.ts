import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ transaction: vi.fn(), lock: vi.fn(), reservation: vi.fn(), update: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
import { transitionPartnerReservation } from "./transitionPartnerReservation";
const id = "6b3f0f26-3f7c-4a39-8f22-0bb0c5d68f71", ownerId = "e0b8a71e-f43e-4f9b-9f83-4c11e5a9d141";
const base = { id, status: "CONFIRMED", venue: { ownerId, staff: [] } };
describe("transitionPartnerReservation", () => {
 beforeEach(() => {
  vi.clearAllMocks(); mocks.lock.mockResolvedValue([{ id }]); mocks.reservation.mockResolvedValue(base);
  mocks.update.mockResolvedValue({ id, status: "SEATED" }); mocks.audit.mockResolvedValue({});
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
   $queryRaw: mocks.lock, tableReservation: { findUnique: mocks.reservation, update: mocks.update },
   tableReservationAudit: { create: mocks.audit },
  }));
 });
 it("manually seats a confirmed reservation and records the actor", async () => {
  const result = await transitionPartnerReservation(id, ownerId, "SEAT");
  expect(result.ok).toBe(true);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "SEATED" } }));
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
   actorUserId: ownerId, action: "MANUAL_SEAT", fromStatus: "CONFIRMED", toStatus: "SEATED",
  }) }));
 });
 it("completes a seated reservation with an audit event", async () => {
  mocks.reservation.mockResolvedValue({ ...base, status: "SEATED" });
  const result = await transitionPartnerReservation(id, ownerId, "COMPLETE");
  expect(result.ok).toBe(true);
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "COMPLETED" } }));
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "MANUAL_COMPLETE", fromStatus: "SEATED", toStatus: "COMPLETED" }) }));
 });
 it("denies a different venue's partner", async () => {
  expect(await transitionPartnerReservation(id, "intruder", "SEAT")).toMatchObject({ ok: false, status: 403 });
  expect(mocks.update).not.toHaveBeenCalled();
 });
 it("rejects invalid transitions without updating", async () => {
  mocks.reservation.mockResolvedValue({ ...base, status: "COMPLETED" });
  expect(await transitionPartnerReservation(id, ownerId, "SEAT")).toMatchObject({ ok: false, status: 409 });
  expect(mocks.update).not.toHaveBeenCalled();
 });
 it("rejects malformed reservation identifiers before database access", async () => {
  expect(await transitionPartnerReservation("not-a-uuid", ownerId, "SEAT")).toMatchObject({ ok: false, status: 404 });
  expect(mocks.transaction).not.toHaveBeenCalled();
 });
});
