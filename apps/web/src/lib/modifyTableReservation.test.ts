import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ transaction: vi.fn(), lock: vi.fn(), reservation: vi.fn(), policy: vi.fn(), special: vi.fn(), opening: vi.fn(), table: vi.fn(), update: vi.fn(), audit: vi.fn(), notification: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
import { modifyTableReservation } from "./modifyTableReservation";
const id = "6b3f0f26-3f7c-4a39-8f22-0bb0c5d68f71", actorId = "e0b8a71e-f43e-4f9b-9f83-4c11e5a9d141";
const startsAt = new Date("2027-01-15T15:00:00.000Z"), endsAt = new Date("2027-01-15T17:00:00.000Z");
const reservation = { id, userId: actorId, venueId: "7d90f7ea-7f2f-48ad-8df6-36a75bfa4f03", tableId: "old-table", reservationDate: new Date("2027-01-14T00:00:00.000Z"), startsAt: new Date("2027-01-14T15:00:00.000Z"), endsAt: new Date("2027-01-14T17:00:00.000Z"), partySize: 2, status: "CONFIRMED", source: "CUSTOMER", bookingCode: "IST-TEST", venue: { id: "venue", name: "Test", ownerId: "partner-id", timeZone: "Asia/Baku", staff: [] } };
describe("modifyTableReservation", () => {
 beforeEach(() => {
  vi.clearAllMocks(); mocks.lock.mockResolvedValue([{ id }]); mocks.reservation.mockResolvedValue(reservation); mocks.policy.mockResolvedValue(null);
  mocks.special.mockResolvedValue(null); mocks.opening.mockResolvedValue({ isClosed: false, opensAt: "10:00", closesAt: "23:00" }); mocks.table.mockResolvedValue({ id: "new-table" });
  mocks.update.mockResolvedValue({ id, tableId: "new-table" }); mocks.audit.mockResolvedValue({}); mocks.notification.mockResolvedValue({});
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
   $queryRaw: mocks.lock, tableReservation: { findUnique: mocks.reservation, update: mocks.update },
   tableReservationPolicy: { findUnique: mocks.policy }, specialOpeningHour: { findUnique: mocks.special }, openingHour: { findUnique: mocks.opening },
   restaurantTable: { findFirst: mocks.table }, tableReservationAudit: { create: mocks.audit }, notification: { create: mocks.notification },
  }));
 });
 it("reallocates a table and records actor-attributed before/after audit data", async () => {
  const result = await modifyTableReservation(id, { id: actorId, role: "CUSTOMER" }, { date: "2027-01-15", startTime: "19:00", endTime: "21:00", partySize: 3 });
  expect(result.ok).toBe(true); expect(mocks.lock).toHaveBeenCalledOnce();
  expect(mocks.table).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ reservations: { none: expect.objectContaining({ id: { not: id } }) } }) }));
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tableId: "new-table", partySize: 3, blockedUntil: new Date("2027-01-15T17:00:00.000Z") }) }));
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ actorUserId: actorId, action: "RESERVATION_MODIFIED" }) }));
 });
 it("denies a customer who does not own the reservation", async () => {
  expect(await modifyTableReservation(id, { id: "intruder", role: "CUSTOMER" }, { date: "2027-01-15", startsAt, endsAt, partySize: 2 })).toMatchObject({ ok: false, status: 403 });
  expect(mocks.update).not.toHaveBeenCalled();
 });
 it("denies a partner who is neither owner nor assigned staff", async () => {
  expect(await modifyTableReservation(id, { id: "intruder", role: "PARTNER" }, { date: "2027-01-15", startsAt, endsAt, partySize: 2 })).toMatchObject({ ok: false, status: 403 });
 });
 it("rejects unavailable capacity without updating the reservation", async () => {
  mocks.table.mockResolvedValue(null);
  expect(await modifyTableReservation(id, { id: actorId, role: "CUSTOMER" }, { date: "2027-01-15", startsAt, endsAt, partySize: 3 })).toMatchObject({ ok: false, status: 409, code: "NO_TABLE_AVAILABLE" });
  expect(mocks.update).not.toHaveBeenCalled();
 });
 it("maps PostgreSQL overlap violations to HTTP conflict semantics", async () => {
  mocks.transaction.mockRejectedValue(new Error("23P01 table_reservations_no_overlap"));
  expect(await modifyTableReservation(id, { id: actorId, role: "CUSTOMER" }, { date: "2027-01-15", startsAt, endsAt, partySize: 2 })).toMatchObject({ ok: false, status: 409, code: "NO_TABLE_AVAILABLE" });
 });
 it("rejects invalid party sizes before opening a transaction", async () => {
  expect(await modifyTableReservation(id, { id: actorId, role: "CUSTOMER" }, { date: "2027-01-15", startsAt, endsAt, partySize: 0 })).toMatchObject({ ok: false, status: 422 });
  expect(mocks.transaction).not.toHaveBeenCalled();
 });
});
