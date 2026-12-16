import { getMockVenueById } from "../mockData";
import { getVenueMenuFromStore, queryCatalogVenues } from "../mockStore";
import { isPrismaPersistenceEnabled } from "../prisma";
import { getPrismaVenue, getPrismaVenueMenu, listPrismaCatalogVenues } from "../prismaRepository";
import type { components, operations } from "./schema";

export type VenueCard = components["schemas"]["VenueCard"];
export type Venue = components["schemas"]["Venue"];
export type Menu = components["schemas"]["Menu"];
export type VenueQuery = NonNullable<operations["listVenues"]["parameters"]["query"]>;
type VenuePage = operations["listVenues"]["responses"][200]["content"]["application/json"];

const rawBase = process.env.API_URL?.trim();
const BASE =
  rawBase && !rawBase.includes("localhost:4010") && !rawBase.includes("127.0.0.1:4010")
    ? rawBase
    : undefined;

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  if (!BASE) {
    throw new Error("API_URL is not configured");
  }
  const res = await fetch(`${BASE}${path}`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, `API xətası: ${res.status}`);
  return (await res.json()) as T;
}

export async function listVenues(query: VenueQuery = {}): Promise<VenuePage> {
  if (isPrismaPersistenceEnabled()) return (await listPrismaCatalogVenues(query)) as VenuePage;
  if (!BASE) return queryCatalogVenues(query);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  try {
    return await get<VenuePage>(`/venues?${params}`);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return queryCatalogVenues(query);
  }
}

export async function getVenue(venueId: string): Promise<Venue> {
  if (isPrismaPersistenceEnabled()) {
    const venue = await getPrismaVenue(venueId);
    if (!venue) throw new ApiError(404, "Məkan tapılmadı.");
    return venue as Venue;
  }
  if (!BASE) {
    const venue = getMockVenueById(venueId);
    if (!venue) throw new ApiError(404, "API xətası: 404");
    return venue;
  }
  try {
    return await get<Venue>(`/venues/${encodeURIComponent(venueId)}`);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const venue = getMockVenueById(venueId);
    if (!venue) throw new ApiError(404, "API xətası: 404");
    return venue;
  }
}

export async function getVenueMenu(venueId: string): Promise<Menu> {
  if (isPrismaPersistenceEnabled()) {
    const menu = await getPrismaVenueMenu(venueId);
    if (!menu) throw new ApiError(404, "Menyu tapılmadı.");
    return menu;
  }
  if (!BASE) {
    const menu = getVenueMenuFromStore(venueId);
    if (!menu) throw new ApiError(404, "API xətası: 404");
    return menu;
  }
  try {
    return await get<Menu>(`/venues/${encodeURIComponent(venueId)}/menu`);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const menu = getVenueMenuFromStore(venueId);
    if (!menu) throw new ApiError(404, "API xətası: 404");
    return menu;
  }
}
