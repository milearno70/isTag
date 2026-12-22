import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequestAppUser: vi.fn(),
  isPrismaPersistenceEnabled: vi.fn(),
  userFindUnique: vi.fn(),
  reservationFindUnique: vi.fn(),
  tablePolicyFindUnique: vi.fn(),
  reservationUpdateMany: vi.fn(),
  waitlistFindFirst: vi.fn(),
  notificationCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/firebaseServerAuth", () => ({
  getRequestAppUser: mocks.getRequestAppUser,
}));
vi.mock("@/lib/prisma", () => ({
  isPrismaPersistenceEnabled: mocks.isPrismaPersistenceEnabled,
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    tableReservation: {
      findUnique: mocks.reservationFindUnique,
      updateMany: mocks.reservationUpdateMany,
    },
    tableReservationPolicy: { findUnique: mocks.tablePolicyFindUnique },
    waitlistEntry: { findFirst: mocks.waitlistFindFirst },
    notification: { create: mocks.notificationCreate },
    $transaction: mocks.transaction,
  },
}));

import { POST } from "./route";

describe("POST /api/v1/table-reservations/:reservationId/cancel", () => {
  const reservationId = "6b3f0f26-3f7c-4a39-8f22-0bb0c5d68f71";
  const userId = "e0b8a71e-f43e-4f9b-9f83-4c11e5a9d141";

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestAppUser.mockResolvedValue({
      id: userId,
      phone: "+994501234567",
      name: "Test Customer",
      role: "CUSTOMER",
    });
    mocks.isPrismaPersistenceEnabled.mockReturnValue(true);
    mocks.userFindUnique.mockResolvedValue({ id: userId });
    mocks.tablePolicyFindUnique.mockResolvedValue(null);
    mocks.reservationFindUnique.mockResolvedValue({
      id: reservationId,
      userId,
      venueId: "7d90f7ea-7f2f-48ad-8df6-36a75bfa4f03",
      tableId: "a7f9eeb4-cd13-4b9a-a7db-1b2e1a0d54f4",
      reservationDate: new Date("2027-01-15T00:00:00.000Z"),
      startsAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 3 * 60 * 60 * 1000),
      status: "CONFIRMED",
      venue: { ownerId: null, staff: [] },
      table: { capacity: 4, minCapacity: 1, isActive: true },
    });
    mocks.reservationUpdateMany.mockResolvedValue({ count: 1 });
    mocks.notificationCreate.mockResolvedValue({ id: "notification-1" });
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      tableReservation: { updateMany: mocks.reservationUpdateMany },
      notification: { create: mocks.notificationCreate },
    }));
    mocks.waitlistFindFirst.mockResolvedValue(null);
  });

  it("repeats the start-time and status checks in the atomic database update", async () => {
    const request = new NextRequest("http://localhost/api/v1/table-reservations/" + reservationId + "/cancel", {
      method: "POST",
    });
    const response = await POST(request, { params: Promise.resolve({ reservationId }) });

    expect(response.status).toBe(200);
    expect(mocks.reservationUpdateMany).toHaveBeenCalledWith({
      where: {
        id: reservationId,
        status: "CONFIRMED",
        startsAt: { gt: expect.any(Date) },
      },
      data: { status: "CANCELLED" },
    });
    expect(mocks.notificationCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ userId, type: "BOOKING_UPDATE" }),
    }));
  });

  it("returns conflict when the reservation changes or starts before the update commits", async () => {
    mocks.reservationUpdateMany.mockResolvedValue({ count: 0 });
    const request = new NextRequest("http://localhost/api/v1/table-reservations/" + reservationId + "/cancel", {
      method: "POST",
    });
    const response = await POST(request, { params: Promise.resolve({ reservationId }) });

    expect(response.status).toBe(409);
    expect(mocks.waitlistFindFirst).not.toHaveBeenCalled();
  });


  it("blocks customer cancellation inside the configured cutoff", async () => {
    mocks.tablePolicyFindUnique.mockResolvedValue({
      customerCancellationCutoffMinutes: 120,
    });
    mocks.reservationFindUnique.mockResolvedValue({
      id: reservationId,
      userId,
      venueId: "7d90f7ea-7f2f-48ad-8df6-36a75bfa4f03",
      tableId: "a7f9eeb4-cd13-4b9a-a7db-1b2e1a0d54f4",
      reservationDate: new Date("2027-01-15T00:00:00.000Z"),
      startsAt: new Date(Date.now() + 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 3 * 60 * 60 * 1000),
      status: "CONFIRMED",
      venue: { ownerId: null, staff: [] },
      table: { capacity: 4, minCapacity: 1, isActive: true },
    });
    const request = new NextRequest("http://localhost/api/v1/table-reservations/" + reservationId + "/cancel", {
      method: "POST",
    });
    const response = await POST(request, { params: Promise.resolve({ reservationId }) });
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.code).toBe("CANCELLATION_WINDOW_CLOSED");
    expect(mocks.reservationUpdateMany).not.toHaveBeenCalled();
  });

});
