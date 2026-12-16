import { Prisma, type BookingStatus } from "@prisma/client";
import { computeStoreQuote, type Reservation, type Selection, type User } from "./mockStore";
import { prisma } from "./prisma";

// API money is in qəpik (integer); the database stores AZN DECIMAL(12,2).
const DEPOSIT_PCT = 20; // must match computeStoreQuote

type BookingRow = Prisma.BookingGetPayload<{ include: { venue: { select: { name: true } } } }>;

const toQepik = (value: Prisma.Decimal) => Math.round(Number(value) * 100);

function toApiReservation(row: BookingRow): Reservation {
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

// Sessions are not yet persisted in PostgreSQL, so the phone number is the stable identity.
async function ensureDatabaseUser(user: User) {
  return prisma.user.upsert({
    where: { phone: user.phone },
    update: {},
    create: { phone: user.phone, name: user.name ?? `Host ${user.phone.slice(-4)}`, isVerified: true },
  });
}

export async function createPrismaReservation(input: {
  user: User;
  idempotencyKey: string;
  date: string;
  selection: Selection;
  slot: "DAY" | "EVENING" | "FULL_DAY";
}): Promise<Reservation> {
  const priced = computeStoreQuote(input.selection);
  if (priced.status === 404) throw new Error(`not found: ${priced.message}`);
  if (priced.status !== 200) throw new Error(priced.message);

  const databaseUser = await ensureDatabaseUser(input.user);
  const rows = await prisma.$queryRaw<{ booking_id: string }[]>(Prisma.sql`
    SELECT booking_id FROM istag_create_quoted_booking(
      ${databaseUser.id}::uuid,
      ${input.selection.hallId}::uuid,
      ${input.date}::date,
      ${input.slot}::"BookingSlot",
      ${input.selection.guests}::int,
      ${(priced.quote.perPerson / 100).toFixed(2)}::numeric,
      ${input.idempotencyKey}::varchar,
      ${DEPOSIT_PCT}::numeric
    )
  `);
  const booking = await prisma.booking.findUniqueOrThrow({
    where: { id: rows[0].booking_id },
    include: { venue: { select: { name: true } } },
  });
  return toApiReservation(booking);
}

export async function listPrismaReservations(user: User, scope: "active" | "past") {
  await prisma.$queryRaw`SELECT istag_expire_held_bookings()`;
  const statuses: BookingStatus[] = scope === "active" ? ["HELD", "CONFIRMED"] : ["COMPLETED", "CANCELLED", "EXPIRED"];
  const rows = await prisma.booking.findMany({
    where: { user: { phone: user.phone }, status: { in: statuses } },
    include: { venue: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toApiReservation);
}


export async function getPrismaReservation(user: User, reservationId: string) {
  const row = await prisma.booking.findUnique({
    where: { id: reservationId },
    include: { venue: { select: { name: true } }, user: { select: { phone: true } } },
  });
  if (!row) return { status: 404 as const, message: "Rezervasiya tapılmadı." };
  if (row.user.phone !== user.phone) return { status: 403 as const, message: "Bu rezervasiyaya giriş icazəniz yoxdur." };
  await prisma.$queryRaw`SELECT istag_expire_held_bookings()`;
  const refreshed = await prisma.booking.findUniqueOrThrow({
    where: { id: reservationId },
    include: { venue: { select: { name: true } } },
  });
  return { status: 200 as const, reservation: toApiReservation(refreshed) };
}

export async function cancelPrismaReservation(user: User, reservationId: string) {
  const databaseUser = await ensureDatabaseUser(user);
  await prisma.$queryRaw`SELECT istag_cancel_booking(${reservationId}::uuid, ${databaseUser.id}::uuid)`;
  const row = await prisma.booking.findUniqueOrThrow({
    where: { id: reservationId },
    include: { venue: { select: { name: true } } },
  });
  return toApiReservation(row);
}


export async function confirmPrismaPayment(input: {
  reservationId: string;
  provider: string;
  providerTransactionId: string;
  idempotencyKey: string;
  amountQepik: number;
  rawPayload: Prisma.InputJsonValue;
}) {
  if (!Number.isSafeInteger(input.amountQepik) || input.amountQepik <= 0) {
    throw new Error("Invalid payment amount in qəpik");
  }
  const amountAzn = (input.amountQepik / 100).toFixed(2);
  const rows = await prisma.$queryRaw<{
    payment_id: string;
    booking_status: BookingStatus;
    commission_amount: Prisma.Decimal;
    net_venue_amount: Prisma.Decimal;
    already_processed: boolean;
  }[]>(Prisma.sql`
    SELECT * FROM istag_confirm_payment(
      ${input.reservationId}::uuid,
      ${input.provider}::varchar,
      ${input.providerTransactionId}::varchar,
      ${input.idempotencyKey}::varchar,
      ${amountAzn}::numeric,
      ${JSON.stringify(input.rawPayload)}::jsonb
    )
  `);
  return rows[0];
}
