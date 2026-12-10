import type { components, operations } from "./schema";

export type VenueCard = components["schemas"]["VenueCard"];
export type Venue = components["schemas"]["Venue"];
export type VenueQuery = NonNullable<operations["listVenues"]["parameters"]["query"]>;
type VenuePage = operations["listVenues"]["responses"][200]["content"]["application/json"];

const BASE = process.env.API_URL ?? "http://localhost:4010/api/v1";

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

export function listVenues(query: VenueQuery = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return get<VenuePage>(`/venues?${params}`);
}

export const getVenue = (venueId: string) => get<Venue>(`/venues/${encodeURIComponent(venueId)}`);
