import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getUserBySessionAsync: vi.fn(),
  getOrCreateUserByPhone: vi.fn(),
  isPrismaPersistenceEnabled: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock("./authSession", () => ({ getUserBySessionAsync: mocks.getUserBySessionAsync }));
vi.mock("./mockStore", () => ({ getOrCreateUserByPhone: mocks.getOrCreateUserByPhone }));
vi.mock("./prisma", () => ({
  isPrismaPersistenceEnabled: mocks.isPrismaPersistenceEnabled,
  prisma: { user: { findUnique: mocks.findUnique } },
}));

import { getRequestAppUser } from "./firebaseServerAuth";

const request = () => new NextRequest("http://localhost/api/private", { headers: { cookie: "session=valid-session" } });

describe("getRequestAppUser database-authoritative session roles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserBySessionAsync.mockResolvedValue({ id: "session-user", phone: "+994501112233", name: "Session User", role: "ADMIN" });
    mocks.isPrismaPersistenceEnabled.mockReturnValue(true);
    mocks.findUnique.mockResolvedValue({ id: "db-user", phone: "+994501112233", name: "Database User", role: "CUSTOMER" });
  });

  it("does not trust a stale elevated Redis session role after database demotion", async () => {
    const user = await getRequestAppUser(request());
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { phone: "+994501112233" },
      select: { id: true, phone: true, name: true, role: true },
    });
    expect(user).toMatchObject({ id: "db-user", role: "CUSTOMER" });
  });

  it("maps database venue staff roles to partner permissions", async () => {
    mocks.findUnique.mockResolvedValue({ id: "db-user", phone: "+994501112233", name: "Partner", role: "VENUE_STAFF" });
    await expect(getRequestAppUser(request())).resolves.toMatchObject({ role: "PARTNER" });
  });

  it("invalidates a session whose database user no longer exists", async () => {
    mocks.findUnique.mockResolvedValue(null);
    await expect(getRequestAppUser(request())).resolves.toBeNull();
  });

  it("uses legacy session role only when PostgreSQL persistence is disabled", async () => {
    mocks.isPrismaPersistenceEnabled.mockReturnValue(false);
    await expect(getRequestAppUser(request())).resolves.toMatchObject({ id: "session-user", role: "ADMIN" });
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });
});
