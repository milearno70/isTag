import { describe, expect, it } from "vitest";
import { getVenueProfileCompleteness } from "./venueProfileCompleteness";

const completeProfile = {
  name: "Cafe Baku",
  description: "A full venue description with enough detail for customers.",
  district: "Nəsimi",
  address: "28 May Street 10",
  phone: "+994501234567",
  coverUrl: "https://cdn.example.com/venue.jpg",
  cuisineTags: ["Azerbaijani"],
};

describe("venue profile completeness", () => {
  it("marks a complete profile as 100 percent", () => {
    expect(getVenueProfileCompleteness(completeProfile)).toEqual({
      percent: 100,
      completeFields: 7,
      totalFields: 7,
      missingFields: [],
    });
  });

  it("returns only missing fields without mutating the source", () => {
    const incomplete = { ...completeProfile, description: "Short", phone: null, coverUrl: "http://insecure.example.com/photo.jpg", cuisineTags: [] };
    const result = getVenueProfileCompleteness(incomplete);
    expect(result.percent).toBe(43);
    expect(result.missingFields).toEqual(["description", "phone", "coverUrl", "cuisineTags"]);
    expect(incomplete.description).toBe("Short");
  });
});
