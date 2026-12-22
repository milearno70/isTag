import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ findReservation: vi.fn(), findNotes: vi.fn(), transaction: vi.fn(), lock: vi.fn(), createNote: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {
 tableReservation: { findUnique: mocks.findReservation },
 tableReservationInternalNote: { findMany: mocks.findNotes },
 $transaction: mocks.transaction,
} }));
import { addPartnerReservationNote, listPartnerReservationNotes } from "./partnerReservationNotes";
const reservationId = "6b3f0f26-3f7c-4a39-8f22-0bb0c5d68f71", actorId = "e0b8a71e-f43e-4f9b-9f83-4c11e5a9d141";
const reservation = { id: reservationId, venue: { ownerId: actorId, staff: [] } };
describe("partner reservation internal notes", () => {
 beforeEach(() => {
  vi.clearAllMocks(); mocks.findReservation.mockResolvedValue(reservation); mocks.findNotes.mockResolvedValue([]);
  mocks.lock.mockResolvedValue([{ id: reservationId }]); mocks.createNote.mockResolvedValue({ id: "note-id", body: "Call guest on arrival" }); mocks.audit.mockResolvedValue({});
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
   $queryRaw: mocks.lock, tableReservation: { findUnique: mocks.findReservation },
   tableReservationInternalNote: { create: mocks.createNote }, tableReservationAudit: { create: mocks.audit },
  }));
 });
 it("lists notes only after venue ownership authorization", async () => {
  expect(await listPartnerReservationNotes(reservationId, actorId)).toMatchObject({ ok: true, items: [] });
  expect(mocks.findNotes).toHaveBeenCalledWith(expect.objectContaining({ where: { reservationId } }));
 });
 it("creates an append-only note and audits the author", async () => {
  expect(await addPartnerReservationNote(reservationId, actorId, "  Call guest on arrival  ")).toMatchObject({ ok: true });
  expect(mocks.createNote).toHaveBeenCalledWith(expect.objectContaining({ data: { reservationId, authorUserId: actorId, body: "Call guest on arrival" } }));
  expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ actorUserId: actorId, action: "INTERNAL_NOTE_ADDED" }) }));
 });
 it("denies another venue's partner", async () => {
  mocks.findReservation.mockResolvedValue({ ...reservation, venue: { ownerId: "other", staff: [] } });
  expect(await listPartnerReservationNotes(reservationId, actorId)).toMatchObject({ ok: false, status: 403 });
  expect(mocks.findNotes).not.toHaveBeenCalled();
 });
 it("rejects empty and oversized notes", async () => {
  expect(await addPartnerReservationNote(reservationId, actorId, "   ")).toMatchObject({ ok: false, status: 422 });
  expect(await addPartnerReservationNote(reservationId, actorId, "x".repeat(2001))).toMatchObject({ ok: false, status: 422 });
  expect(mocks.transaction).not.toHaveBeenCalled();
 });
});
