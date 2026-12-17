import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  isPrismaPersistenceEnabled: vi.fn(() => true),
  processPrismaRefund: vi.fn(),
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
  processPrismaRefund: mocks.processPrismaRefund,
}));

import { POST } from "./route";

function request() {
  return new NextRequest("http://localhost/api/v1/admin/refunds/refund-1/process", {
    method: "POST",
  });
}

describe("POST /api/v1/admin/refunds/:refundId/process", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireRole.mockResolvedValue({ ok: true, user: { id: "admin-1", role: "ADMIN" } });
    mocks.isPrismaPersistenceEnabled.mockReturnValue(true);
    mocks.processPrismaRefund.mockResolvedValue({
      status: 200,
      refund: { id: "refund-1", status: "PROCESSED", providerRefundId: "re_test_1" },
    });
  });

  it("requires an admin session", async () => {
    mocks.requireRole.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ code: "FORBIDDEN" }, { status: 403 }),
    });

    const response = await POST(request(), { params: Promise.resolve({ refundId: "refund-1" }) });

    expect(response.status).toBe(403);
    expect(mocks.processPrismaRefund).not.toHaveBeenCalled();
  });

  it("does not process refunds when PostgreSQL persistence is disabled", async () => {
    mocks.isPrismaPersistenceEnabled.mockReturnValue(false);

    const response = await POST(request(), { params: Promise.resolve({ refundId: "refund-1" }) });

    expect(response.status).toBe(503);
    expect(mocks.processPrismaRefund).not.toHaveBeenCalled();
  });

  it("returns a completed provider refund", async () => {
    const response = await POST(request(), { params: Promise.resolve({ refundId: "refund-1" }) });

    expect(response.status).toBe(200);
    expect(mocks.processPrismaRefund).toHaveBeenCalledWith("refund-1");
    await expect(response.json()).resolves.toMatchObject({
      id: "refund-1",
      status: "PROCESSED",
      providerRefundId: "re_test_1",
    });
  });

  it("preserves pending state when the provider result is indeterminate", async () => {
    mocks.processPrismaRefund.mockResolvedValue({
      status: 202,
      refund: { id: "refund-1", status: "PENDING", providerRefundId: null },
    });

    const response = await POST(request(), { params: Promise.resolve({ refundId: "refund-1" }) });

    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ id: "refund-1", status: "PENDING" });
  });

  it("surfaces non-retryable refund state conflicts", async () => {
    mocks.processPrismaRefund.mockResolvedValue({
      status: 409,
      code: "MANUAL_PROVIDER_REFUND",
      message: "Manual reconciliation required",
    });

    const response = await POST(request(), { params: Promise.resolve({ refundId: "refund-1" }) });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: "MANUAL_PROVIDER_REFUND" });
  });
});
