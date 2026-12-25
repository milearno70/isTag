import { Prisma } from "@prisma/client";
import type { Reservation, User } from "./mockStore";
import { prisma } from "./prisma";
import type { Menu } from "./mockStore";

// API money is in qəpik (integer); the database stores AZN DECIMAL(12,2).
const DEPOSIT_PCT = 20; // must match computePrismaQuote

type BookingRow = Prisma.BookingGetPayload<{ include: { venue: { select: { name: true } } } }>;

export const toQepik = (value: Prisma.Decimal) => Math.round(Number(value) * 100);

export function toApiReservation(row: BookingRow): Reservation {
  return {
    id: row.id,
    venueId: row.venueId,
    venueName: row.venue.name,
    hallId: row.hallId,
    date: row.eventDate.toISOString().slice(0, 10),
    guests: row.guests,
    quote: {
      perPerson: toQepik(row.pricePerPerson),
      total: toQepik(row.totalAmount),
      deposit: toQepik(row.depositAmount),
      currency: "AZN",
    },
    status: row.status,
    expiresAt: row.expiresAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

// Phone number is the stable cross-adapter identity used to resolve the PostgreSQL user row.
export async function ensureDatabaseUser(user: User) {
  // Authorization roles are database-owned. Never promote a user from a request/session object.
  return prisma.user.upsert({
    where: { phone: user.phone },
    update: { name: user.name ?? `Host ${user.phone.slice(-4)}`, isVerified: true },
    create: { phone: user.phone, name: user.name ?? `Host ${user.phone.slice(-4)}`, isVerified: true, role: "CUSTOMER" },
  });
}

type QuoteDish = { id: string; pricePerPerson: number; available: boolean };

export function readMenuDishes(value: Prisma.JsonValue): QuoteDish[] {
  let raw: unknown = value;
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "dishes" in raw) {
    raw = (raw as { dishes?: unknown }).dishes;
  }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    if (typeof item.id !== "string") return [];
    const price = Number(item.pricePerPerson);
    if (!Number.isFinite(price) || price < 0) return [];
    return [{ id: item.id, pricePerPerson: Math.round(price), available: item.available !== false }];
  });
}

export function parseApiDish(value: unknown): Menu["extras"][number] | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || typeof item.name !== "string") return null;
  const price = Number(item.pricePerPerson);
  if (!Number.isFinite(price) || price < 0) return null;
  return {
    id: item.id,
    name: item.name,
    category: typeof item.category === "string" ? item.category : "",
    pricePerPerson: Math.round(price),
    available: item.available !== false,
  };
}
