import { Prisma } from "@prisma/client";
import type { Reservation, Selection, User } from "./mockStore";
import { getMockVenueMenu, VENUE_META, venues } from "./mockData";
import { prisma } from "./prisma";

type BookingFunctionRow = {
  booking_id: string;
  booking_code: string;
  status: "HELD" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "EXPIRED";
  total_amount: Prisma.Decimal | string | number;
  deposit_amount: Prisma.Decimal | string | number;
  expires_at: Date | null;
  is_idempotent_replay: boolean;
};

function money(value: Prisma.Decimal | string | number): number {
  return Number(value);
}

function toApiReservation(row: BookingFunctionRow, venueName: string, hallId: string): Reservation {
  return {
    id: row.booking_id,
    venueId: "",
    venueName,
    hallId,
    date: "",
    guests: 0,
    quote: {
      perPerson: 0,
      total: money(row.total_amount),
      deposit: money(row.deposit_amount),
      currency: "AZN",
    },
    status: row.status,
    expiresAt: row.expires_at?.toISOString(),
    createdAt: new Date().toISOString(),
  };
}

function resolveVenueAndMenu(selection: Selection) {
  const venue = venues.find((candidate) => VENUE_META[candidate.id]?.halls.some((hall) => hall.id === selection.hallId));
  if (!venue) return null;
  const menu = getMockVenueMenu(venue.id);
  const pkg = menu?.packages.find((candidate) => candidate.id === selection.packageId);
  if (!menu || !pkg) return null;

  const names = new Set<string>([pkg.name]);
  for (const swap of selection.swaps) {
    const dish = [...pkg.dishes, ...menu.extras].find((candidate) => candidate.id === swap.addDishId);
    if (dish) names.add(dish.name);
  }
  for (const extraId of selection.extraDishIds) {
    const dish = menu.extras.find((candidate) => candidate.id === extraId);
    if (dish) names.add(dish.name);
  }
  return { venue, names: [...names] };
}

async function ensureDatabaseUser(user: User) {
  return prisma.user.upsert({
    where: { phone: user.phone },
    update: { name: user.name, isVerified: true },
    create: {
      id: user.id,
      phone: user.phone,
      name: user.name ?? `Host ${user.phone.slice(-4)}`,
      role: "CUSTOMER",
      isVerified: true,
    },
  });
}

export async function createPrismaReservation(input: {
  user: User;
  idempotencyKey: string;
  date: string;
  selection: Selection;
  slot: "DAY" | "EVENING" | "FULL_DAY";
}): Promise<Reservation> {
  const resolved = resolveVenueAndMenu(input.selection);
  if (!resolved) throw new Prisma.PrismaClientKnownRequestError("Selected venue or menu was not found", { code: "P2025", clientVersion: "6.19.3" });

  const hall = await prisma.hall.findUnique({ where: { id: input.selection.hallId }, select: { venueId: true } });
  if (!hall || hall.venueId !== resolved.venue.id) {
    throw new Prisma.PrismaClientKnownRequestError("Selected hall was not found", { code: "P2025", clientVersion: "6.19.3" });
  }

  const databaseUser = await ensureDatabaseUser(input.user);
  const menuItems = await prisma.menuItem.findMany({
    where: { venueId: resolved.venue.id, name: { in: resolved.names }, active: true },
    select: { id: true, name: true },
  });
  const itemIds = menuItems.map((item) => item.id);
  if (itemIds.length !== resolved.names.length) {
    throw new Prisma.PrismaClientKnownRequestError("Selected menu item was not found", { code: "P2025", clientVersion: "6.19.3" });
  }

  const rows = await prisma.$queryRaw<BookingFunctionRow[]>(Prisma.sql`
    SELECT * FROM istag_create_booking(
      ${databaseUser.id}::uuid,
      ${input.selection.hallId}::uuid,
      ${input.date}::date,
      ${input.slot}::"BookingSlot",
      ${input.selection.guests}::int,
      ARRAY[${Prisma.join(itemIds.map((id) => Prisma.sql`${id}::uuid`))}]::uuid[],
      ${input.idempotencyKey}::varchar,
      ${20}::numeric
    )
  `);
  const row = rows[0];
  if (!row) throw new Error("Database booking function returned no row");

  const reservation = toApiReservation(row, resolved.venue.name, input.selection.hallId);
  const booking = await prisma.booking.findUnique({
    where: { id: row.booking_id },
    select: { venueId: true, eventDate: true, guests: true, createdAt: true, pricePerPerson: true },
  });
  if (booking) {
    reservation.venueId = booking.venueId;
    reservation.date = booking.eventDate.toISOString().slice(0, 10);
    reservation.guests = booking.guests;
    reservation.createdAt = booking.createdAt.toISOString();
    reservation.quote.perPerson = money(booking.pricePerPerson);
  }
  return reservation;
}

export async function listPrismaReservations(userId: string, scope: "active" | "past") {
  const statuses = scope === "active" ? ["HELD", "CONFIRMED"] : ["COMPLETED", "CANCELLED", "EXPIRED"];
  const rows = await prisma.booking.findMany({
    where: { userId, status: { in: statuses as never[] } },
    include: { venue: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => ({
    id: row.id,
    venueId: row.venueId,
    venueName: row.venue.name,
    hallId: row.hallId,
    date: row.eventDate.toISOString().slice(0, 10),
    guests: row.guests,
    quote: {
      perPerson: money(row.pricePerPerson),
      total: money(row.totalAmount),
      deposit: money(row.depositAmount),
      currency: "AZN",
    },
    status: row.status,
    expiresAt: row.expiresAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  } satisfies Reservation));
}
