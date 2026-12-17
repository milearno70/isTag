import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  isPrismaPersistenceEnabled: vi.fn(() => true),
  createPrismaAdminRefund: vi.fn(),
  createAdminRefund: vi.fn(),
}));

vi.mock("@/lib/partnerAuth", () => ({
  requireRole: mocks.requireRole,
  apiError: (status: number, code: string, message: string) =>
    NextResponse.json({ code, message, details: [] }, { status }),
}));

vi.mock("@/lib/prisma", () => ({
  isPrismaPersistenceEnabled: mocks.isPrismaPersistenceEnabled,
}));

vi.mock("@/lib/prismaRepository", () => ({
  createPrismaAdminRefund: mocks.createPrismaAdminRefund,
}));

vi.mock("@/lib/mockStore", () => ({
  createAdminRefund: mocks.createAdminRefund,
}));

import { POST } from "./route";

function refundRequest(body: unknown, idempotencyKey?: string) {
  return new NextRequest("http://localhost/api/v1/admin/payments/payment-1/refund", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/v1/admin/payments/:paymentId/refund", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireRole.mockResolvedValue({ ok: true, user: { id: "admin-1", role: "ADMIN" } });
    mocks.isPrismaPersistenceEnabled.mockReturnValue(true);
    mocks.createPrismaAdminRefund.mockResolvedValue({
      status: 201,
      refund: { id: "refund-1", amount: 25, status: "REQUESTED" },
    });
  });

  it("denies callers without the admin role", async () => {
    mocks.requireRole.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ code: "FORBIDDEN" }, { status: 403 }),
    });

    const response = await POST(refundRequest({ amount: 25 }, "refund-key-1"), {
      params: Promise.resolve({ paymentId: "payment-1" }),
    });

    expect(response.status).toBe(403);
    expect(mocks.createPrismaAdminRefund).not.toHaveBeenCalled();
  });

  it("requires an idempotency key in PostgreSQL mode", async () => {
    const response = await POST(refundRequest({ amount: 25 }), {
      params: Promise.resolve({ paymentId: "payment-1" }),
    });

    expect(response.status).toBe(400);
    expect(mocks.createPrismaAdminRefund).not.toHaveBeenCalled();
  });

  it("creates a refund using the supplied amount and idempotency key", async () => {
    const response = await POST(refundRequest({ amount: 25 }, "refund-key-1"), {
      params: Promise.resolve({ paymentId: "payment-1" }),
    });

    expect(response.status).toBe(201);
    expect(mocks.createPrismaAdminRefund).toHaveBeenCalledWith("payment-1", 25, "refund-key-1");
    await expect(response.json()).resolves.toMatchObject({ id: "refund-1", status: "REQUESTED" });
  });

  it("rejects a malformed refund amount", async () => {
    const response = await POST(refundRequest({ amount: "25" }, "refund-key-1"), {
      params: Promise.resolve({ paymentId: "payment-1" }),
    });

    expect(response.status).toBe(400);
    expect(mocks.createPrismaAdminRefund).not.toHaveBeenCalled();
  });
});
