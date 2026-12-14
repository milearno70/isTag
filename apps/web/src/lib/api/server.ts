import { getMockVenueById, getMockVenues } from "../mockData";
import type { components, operations } from "./schema";

export type VenueCard = components["schemas"]["VenueCard"];
export type Venue = components["schemas"]["Venue"];
export type VenueQuery = NonNullable<operations["listVenues"]["parameters"]["query"]>;
type VenuePage = operations["listVenues"]["responses"][200]["content"]["application/json"];

const BASE = process.env.API_URL;

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, `API xətası: ${res.status}`);
  return (await res.json()) as T;
}

export async function listVenues(query: VenueQuery = {}): Promise<VenuePage> {
  if (!BASE) return getMockVenues(query);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return get<VenuePage>(`/venues?${params}`);
}

export async function getVenue(venueId: string): Promise<Venue> {
  if (!BASE) {
    const venue = getMockVenueById(venueId);
    if (!venue) throw new ApiError(404, "API xətası: 404");
    return venue;
  }
  return get<Venue>(`/venues/${encodeURIComponent(venueId)}`);
}
