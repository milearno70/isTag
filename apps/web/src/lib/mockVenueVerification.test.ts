import { describe, expect, it } from "vitest";
import { listAdminVenueVerificationAudits, verifyAdminVenue, type User } from "./mockStore";

describe("mock venue verification audit", () => {
  it("records the decision, reason and actor for local development", () => {
    const actor: User = {
      id: "00000000-0000-4000-9000-000000000003",
      phone: "+994509990000",
      name: "İS-TAG Admin",
      role: "ADMIN",
    };
    const venueId = "00000000-0000-4000-8000-000000000007";
    const result = verifyAdminVenue(venueId, "REJECT", "Missing business documents.", actor);
    expect(result.status).toBe(200);
    if (result.status !== 200) return;
    expect(result.venue.status).toBe("REJECTED");
    const history = listAdminVenueVerificationAudits(venueId);
    if (!history) throw new Error("Expected mock venue verification history.");
    expect(history[0]).toMatchObject({
      venueId,
      previousStatus: "PENDING",
      newStatus: "REJECTED",
      reason: "Missing business documents.",
      actor: { id: actor.id, name: actor.name },
    });
  });
});
