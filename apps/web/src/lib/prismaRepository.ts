import { Prisma, type BookingStatus } from "@prisma/client";
import crypto from "node:crypto";
import type { Availability, Menu, Quote, Reservation, Selection, User, VenueQuery } from "./mockStore";
import { prisma } from "./prisma";
import { getVenueProfileCompleteness } from "./venueProfileCompleteness";
import { createStripeRefund, getStripeRefundStatus } from "./paymentGateway";

// API money is in qəpik (integer); the database stores AZN DECIMAL(12,2).
const DEPOSIT_PCT = 20; // must match computePrismaQuote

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

// Phone number is the stable cross-adapter identity used to resolve the PostgreSQL user row.
async function ensureDatabaseUser(user: User) {
  // Authorization roles are database-owned. Never promote a user from a request/session object.
  return prisma.user.upsert({
    where: { phone: user.phone },
    update: { name: user.name ?? `Host ${user.phone.slice(-4)}`, isVerified: true },
    create: { phone: user.phone, name: user.name ?? `Host ${user.phone.slice(-4)}`, isVerified: true, role: "CUSTOMER" },
  });
}

type QuoteDish = { id: string; pricePerPerson: number; available: boolean };

function readMenuDishes(value: Prisma.JsonValue): QuoteDish[] {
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

export async function computePrismaQuote(selection: Selection): Promise<{ status: 200; quote: Quote } | { status: 404 | 422; message: string }> {
  if (
    !selection ||
    typeof selection.hallId !== "string" ||
    typeof selection.packageId !== "string" ||
    !Number.isInteger(selection.guests) ||
    !Array.isArray(selection.swaps) ||
    !Array.isArray(selection.extraDishIds) ||
    selection.swaps.some((swap) => !swap || typeof swap.removeDishId !== "string" || typeof swap.addDishId !== "string") ||
    selection.extraDishIds.some((id) => typeof id !== "string")
  ) {
    return { status: 422, message: "Menyu seçimi natamamdır." };
  }
  const hall = await prisma.hall.findUnique({
    where: { id: selection.hallId },
    select: { id: true, venueId: true, maxCapacity: true },
  });
  if (!hall) return { status: 404, message: "Seçilmiş zal tapılmadı." };
  if (!Number.isInteger(selection.guests) || selection.guests < 1 || selection.guests > hall.maxCapacity) {
    return { status: 422, message: `Qonaq sayı 1 ilə ${hall.maxCapacity} arasında olmalıdır.` };
  }
  const menuPackage = await prisma.menuItem.findFirst({
    where: { id: selection.packageId, venueId: hall.venueId, kind: "MENU_SET", active: true },
  });
  if (!menuPackage || menuPackage.pricePerPerson === null) return { status: 404, message: "Seçilmiş menyu paketi tapılmadı." };

  const extraRows = await prisma.menuItem.findMany({
    where: { venueId: hall.venueId, kind: "EXTRA", active: true },
  });
  const packageDishes = readMenuDishes(menuPackage.items);
  const extras = extraRows.flatMap((row) => readMenuDishes(row.items).map((dish) => ({
    ...dish,
    id: row.id,
    pricePerPerson: Math.round(Number(row.pricePerPerson ?? row.fixedPrice ?? 0) * 100),
    available: row.active && dish.available,
  })));
  const allDishes = new Map<string, QuoteDish>();
  for (const dish of packageDishes) allDishes.set(dish.id, dish);
  for (const dish of extras) allDishes.set(dish.id, dish);

  let perPerson = Math.round(Number(menuPackage.pricePerPerson) * 100);
  for (const swap of selection.swaps) {
    const removed = packageDishes.find((dish) => dish.id === swap.removeDishId);
    const added = allDishes.get(swap.addDishId);
    if (!removed || !added || !added.available) return { status: 422, message: "Yemək dəyişimi düzgün deyil." };
    perPerson += added.pricePerPerson - removed.pricePerPerson;
  }
  for (const extraId of new Set(selection.extraDishIds)) {
    const extra = extras.find((dish) => dish.id === extraId && dish.available);
    if (!extra) return { status: 422, message: "Əlavə yemək əlçatan deyil." };
    perPerson += extra.pricePerPerson;
  }
  perPerson = Math.max(0, perPerson);
  const total = perPerson * selection.guests;
  const quote: Quote = { perPerson, total, deposit: Math.round(total * 0.2), currency: "AZN" };
  return { status: 200, quote };
}

export async function createPrismaReservation(input: {
  user: User;
  idempotencyKey: string;
  date: string;
  selection: Selection;
  slot: "DAY" | "EVENING" | "FULL_DAY";
}): Promise<Reservation> {
  const priced = await computePrismaQuote(input.selection);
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
  await prisma.$queryRaw`SELECT istag_complete_past_bookings()`;
  const statuses: BookingStatus[] = scope === "active" ? ["HELD", "CONFIRMED"] : ["COMPLETED", "CANCELLED", "EXPIRED"];
  const rows = await prisma.booking.findMany({
    where: { user: { is: { phone: user.phone } }, status: { in: statuses } },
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
  await prisma.$queryRaw`SELECT istag_complete_past_bookings()`;
  const refreshed = await prisma.booking.findUniqueOrThrow({
    where: { id: reservationId },
    include: { venue: { select: { name: true } } },
  });
  return { status: 200 as const, reservation: toApiReservation(refreshed) };
}

export async function cancelPrismaReservation(user: User, reservationId: string) {
  const databaseUser = await ensureDatabaseUser(user);
  const booking = await prisma.booking.findUnique({
    where: { id: reservationId },
    include: { venue: { select: { name: true, cancellationPolicy: true } } },
  });
  if (!booking) throw new Error("P0002: booking not found");
  if (booking.userId !== databaseUser.id) throw new Error("P0002: booking not found");

  const policy = booking.venue.cancellationPolicy ?? {
    freeCancellationDays: 7,
    refundBeforeDeadlinePct: 100,
    refundAfterDeadlinePct: 0,
    noShowRefundPct: 0,
  };
  const localDateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const todayBaku = `${localDateParts.find((part) => part.type === "year")?.value}-${localDateParts.find((part) => part.type === "month")?.value}-${localDateParts.find((part) => part.type === "day")?.value}`;
  const today = new Date(`${todayBaku}T00:00:00.000Z`);
  const daysBeforeEvent = Math.floor((booking.eventDate.getTime() - today.getTime()) / 86400000);
  const refundPct = daysBeforeEvent >= policy.freeCancellationDays
    ? policy.refundBeforeDeadlinePct
    : policy.refundAfterDeadlinePct;
  const refundIds: string[] = [];
  const reason = `Cancellation policy: ${refundPct}% refund; ${daysBeforeEvent} day(s) before event.`;

  await prisma.$transaction(async (tx) => {
    // This SQL function locks the hall and booking. Read captured payments only
    // after that lock so a webhook cannot commit between the payment snapshot
    // and cancellation/refund reservation.
    await tx.$queryRaw`SELECT istag_cancel_booking(${reservationId}::uuid, ${databaseUser.id}::uuid)`;
    const payments = await tx.payment.findMany({
      where: { bookingId: booking.id, status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } },
      include: { refunds: true },
      orderBy: { createdAt: "asc" },
    });
    const paidQepik = payments.reduce((sum, payment) => sum + Math.round(Number(payment.grossAmount) * 100), 0);
    const alreadyReservedQepik = payments.reduce((sum, payment) => sum + payment.refunds
      .filter((refund) => refund.status !== "REJECTED")
      .reduce((refundSum, refund) => refundSum + Math.round(Number(refund.amount) * 100), 0), 0);
    let refundRemainingQepik = Math.max(0, Math.floor(paidQepik * refundPct / 100) - alreadyReservedQepik);

    for (const payment of payments) {
      if (refundRemainingQepik <= 0) break;
      const paymentPaidQepik = Math.round(Number(payment.grossAmount) * 100);
      const paymentRefundedQepik = payment.refunds
        .filter((refund) => refund.status !== "REJECTED")
        .reduce((sum, refund) => sum + Math.round(Number(refund.amount) * 100), 0);
      const availableQepik = Math.max(0, paymentPaidQepik - paymentRefundedQepik);
      const amountQepik = Math.min(refundRemainingQepik, availableQepik);
      if (amountQepik <= 0) continue;
      const refund = await tx.refund.create({
        data: {
          paymentId: payment.id,
          bookingId: booking.id,
          amount: (amountQepik / 100).toFixed(2),
          reason,
          status: "REQUESTED",
          idempotencyKey: `cancel:${booking.id}:${payment.id}`,
        },
        select: { id: true },
      });
      refundIds.push(refund.id);
      refundRemainingQepik -= amountQepik;
    }
  });

  const processedRefunds = [];
  for (const refundId of refundIds) {
    processedRefunds.push(await processPrismaRefund(refundId));
  }
  const row = await prisma.booking.findUniqueOrThrow({
    where: { id: reservationId },
    include: { venue: { select: { name: true } } },
  });
  return {
    ...toApiReservation(row),
    cancellation: {
      daysBeforeEvent,
      refundPercent: refundPct,
      policySource: booking.venue.cancellationPolicy ? "venue" : "default",
      refundRequests: processedRefunds.map((result) => result.status === 200 || result.status === 202
        ? result.refund
        : { status: "PENDING", message: "Refund manual yoxlama tələb edir." }),
    },
  };
}


export async function confirmPrismaPayment(input: {
  reservationId: string;
  provider: string;
  providerTransactionId: string;
  idempotencyKey: string;
  amountQepik: number;
  rawPayload: Record<string, unknown>;
}) {
  if (!Number.isSafeInteger(input.amountQepik) || input.amountQepik <= 0) {
    throw new Error("Invalid payment amount in qəpik");
  }
  if (!input.provider.trim() || input.provider.length > 60 || !input.providerTransactionId.trim() || !input.idempotencyKey.trim()) {
    throw new Error("Invalid payment provider or transaction identifiers");
  }
  const providerTransactionId = input.providerTransactionId.length <= 160
    ? input.providerTransactionId
    : crypto.createHash("sha256").update(input.providerTransactionId).digest("hex");
  const idempotencyKey = input.idempotencyKey.length <= 128
    ? input.idempotencyKey
    : "sha256:" + crypto.createHash("sha256").update(input.idempotencyKey).digest("hex");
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
      ${providerTransactionId}::varchar,
      ${idempotencyKey}::varchar,
      ${amountAzn}::numeric,
      ${JSON.stringify(input.rawPayload)}::jsonb
    )
  `);
  const payment = rows[0];
  const pendingRefund = await prisma.refund.findFirst({
    where: { paymentId: payment.payment_id, status: "REQUESTED" },
    select: { id: true },
  });
  return { ...payment, refund_requested: Boolean(pendingRefund) };
}


async function findPartnerOwnedVenue(user: User, venueId: string) {
  return prisma.venue.findFirst({
    where: {
      id: venueId,
      OR: [
        { owner: { is: { phone: user.phone } } },
        { staff: { some: { phone: user.phone } } },
      ],
    },
    select: { id: true },
  });
}

export async function getPrismaPartnerCalendar(user: User, hallId: string, from: string, to: string) {
  const hall = await prisma.hall.findUnique({ where: { id: hallId }, select: { venueId: true } });
  if (!hall) return { status: 404 as const, items: [], message: "Zal tapılmadı." };
  if (!(await findPartnerOwnedVenue(user, hall.venueId))) return { status: 403 as const, items: [], message: "Bu zal üzərində icazəniz yoxdur." };
  await prisma.$queryRaw`SELECT istag_expire_held_bookings()`;
  await prisma.$queryRaw`SELECT istag_complete_past_bookings()`;

  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start > end) {
    return { status: 200 as const, items: [] };
  }
  const [calendar, bookings] = await Promise.all([
    prisma.availabilityCalendar.findMany({ where: { hallId, date: { gte: start, lte: end } } }),
    prisma.booking.findMany({
      where: { hallId, eventDate: { gte: start, lte: end }, status: { in: ["HELD", "CONFIRMED", "COMPLETED"] } },
      select: { eventDate: true, status: true },
    }),
  ]);
  const byDate = new Map<string, string>();
  for (const row of calendar) {
    const date = row.date.toISOString().slice(0, 10);
    if (row.status === "BLOCKED") byDate.set(date, "BLOCKED");
    else if (row.status === "BOOKED" && byDate.get(date) !== "BLOCKED") byDate.set(date, "BOOKED");
    else if (row.status === "HELD" && !byDate.has(date)) byDate.set(date, "HELD");
  }
  for (const booking of bookings) {
    const date = booking.eventDate.toISOString().slice(0, 10);
    if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") byDate.set(date, "BOOKED");
    else if (!byDate.has(date)) byDate.set(date, "HELD");
  }
  const items: { date: string; status: "FREE" | "HELD" | "BOOKED" | "BLOCKED" }[] = [];
  const cursor = new Date(start);
  for (let guard = 0; cursor <= end && guard < 90; guard += 1) {
    const date = cursor.toISOString().slice(0, 10);
    items.push({ date, status: (byDate.get(date) ?? "FREE") as "FREE" | "HELD" | "BOOKED" | "BLOCKED" });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return { status: 200 as const, items };
}

export async function createPrismaPartnerBlock(user: User, hallId: string, date: string) {
  const hall = await prisma.hall.findUnique({ where: { id: hallId }, select: { venueId: true } });
  if (!hall) return { status: 404 as const, code: "NOT_FOUND", message: "Zal tapılmadı." };
  if (!(await findPartnerOwnedVenue(user, hall.venueId))) return { status: 403 as const, code: "FORBIDDEN", message: "Bu zalı idarə etmək icazəniz yoxdur." };
  await prisma.$queryRaw`SELECT istag_expire_held_bookings()`;
  await prisma.$queryRaw`SELECT istag_complete_past_bookings()`;
  const eventDate = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(eventDate.getTime()) || eventDate.toISOString().slice(0, 10) !== date) {
    return { status: 400 as const, code: "INVALID_DATE", message: "Tarix YYYY-MM-DD formatında olmalıdır." };
  }
  const active = await prisma.booking.findFirst({
    where: { hallId, eventDate, status: { in: ["HELD", "CONFIRMED", "COMPLETED"] } },
    select: { id: true },
  });
  if (active) return { status: 409 as const, code: "DATE_RESERVED", message: "Bu tarixdə aktiv rezervasiya var." };
  try {
    await prisma.$transaction(async (tx) => {
      for (const slot of ["FULL_DAY", "DAY", "EVENING"] as const) {
        await tx.availabilityCalendar.upsert({
          where: { hallId_date_slot: { hallId, date: eventDate, slot } },
          create: { hallId, date: eventDate, slot, status: "BLOCKED", note: "partner-manual-block" },
          update: { status: "BLOCKED", note: "partner-manual-block" },
        });
      }
    });
    return { status: 201 as const, block: { id: `${hallId}__${date}`, hallId, date } };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return { status: 409 as const, code: "DATE_RESERVED", message: message || "Tarixi bloklamaq mümkün olmadı." };
  }
}

export async function deletePrismaPartnerBlock(user: User, blockId: string) {
  const [hallId, date] = blockId.split("__");
  if (!hallId || !date) return { status: 404 as const, code: "NOT_FOUND", message: "Blok tapılmadı." };
  const hall = await prisma.hall.findUnique({ where: { id: hallId }, select: { venueId: true } });
  if (!hall) return { status: 404 as const, code: "NOT_FOUND", message: "Zal tapılmadı." };
  if (!(await findPartnerOwnedVenue(user, hall.venueId))) return { status: 403 as const, code: "FORBIDDEN", message: "Bu zal üzərində icazəniz yoxdur." };
  const eventDate = new Date(`${date}T00:00:00.000Z`);
  await prisma.availabilityCalendar.updateMany({
    where: { hallId, date: eventDate, note: "partner-manual-block", status: "BLOCKED" },
    data: { status: "FREE", note: null },
  });
  return { status: 204 as const };
}

export async function createPrismaPartnerDish(user: User, venueId: string, input: { name: string; category: string; pricePerPerson: number; available: boolean }) {
  if (!(await findPartnerOwnedVenue(user, venueId))) return { status: 403 as const, code: "FORBIDDEN", message: "Bu məkan üzərində icazəniz yoxdur." };
  if (!input.name.trim() || !Number.isFinite(input.pricePerPerson) || input.pricePerPerson < 0) return { status: 400 as const, code: "INVALID_DISH", message: "Yemək məlumatları yanlışdır." };
  const id = crypto.randomUUID();
  const item = await prisma.menuItem.create({
    data: {
      id, venueId, name: input.name.trim(), kind: "EXTRA",
      pricePerPerson: input.pricePerPerson / 100, currency: "AZN", active: input.available,
      items: [{ id, name: input.name.trim(), category: input.category, pricePerPerson: input.pricePerPerson, available: input.available }],
    },
  });
  return { status: 201 as const, dish: { id: item.id, name: item.name, category: input.category, pricePerPerson: Math.round(Number(item.pricePerPerson ?? 0) * 100), available: item.active } };
}

export async function updatePrismaPartnerDish(user: User, dishId: string, input: { name: string; category: string; pricePerPerson: number; available: boolean }) {
  if (!input.name.trim() || !Number.isFinite(input.pricePerPerson) || input.pricePerPerson < 0) return { status: 400 as const, code: "INVALID_DISH", message: "Yemək məlumatları yanlışdır." };
  const item = await prisma.menuItem.findUnique({ where: { id: dishId }, select: { venueId: true, kind: true } });
  if (!item) return { status: 404 as const, code: "NOT_FOUND", message: "Yemək tapılmadı." };
  if (item.kind !== "EXTRA" || !(await findPartnerOwnedVenue(user, item.venueId))) return { status: 403 as const, code: "FORBIDDEN", message: "Bu yeməyi dəyişmək icazəniz yoxdur." };
  const updated = await prisma.menuItem.update({
    where: { id: dishId },
    data: {
      name: input.name.trim(), pricePerPerson: input.pricePerPerson / 100, active: input.available,
      items: [{ id: dishId, name: input.name.trim(), category: input.category, pricePerPerson: input.pricePerPerson, available: input.available }],
    },
  });
  return { status: 200 as const, dish: { id: updated.id, name: updated.name, category: input.category, pricePerPerson: Math.round(Number(updated.pricePerPerson ?? 0) * 100), available: updated.active } };
}

export async function createPrismaPartnerPackage(user: User, venueId: string, input: { name: string; type: "STANDARD" | "BIRTHDAY"; pricePerPerson: number; dishIds: string[] }) {
  if (!(await findPartnerOwnedVenue(user, venueId))) return { status: 403 as const, code: "FORBIDDEN", message: "Bu məkan üzərində icazəniz yoxdur." };
  if (!input.name.trim() || !Number.isFinite(input.pricePerPerson) || input.pricePerPerson < 0) return { status: 400 as const, code: "INVALID_PACKAGE", message: "Paket məlumatları yanlışdır." };
  const dishes = await prisma.menuItem.findMany({ where: { id: { in: input.dishIds }, venueId, kind: "EXTRA" }, select: { id: true, name: true, pricePerPerson: true, items: true, active: true } });
  if (dishes.length !== new Set(input.dishIds).size || dishes.some((dish) => !dish.active)) return { status: 400 as const, code: "INVALID_DISH", message: "Paketdə başqa məkana aid və ya aktiv olmayan yemək var." };
  const dishPayload = dishes.map((dish) => ({
    id: dish.id, name: dish.name,
    category: String((Array.isArray(dish.items) && dish.items[0] && typeof dish.items[0] === "object" ? (dish.items[0] as Record<string, unknown>).category : "") ?? ""),
    pricePerPerson: Math.round(Number(dish.pricePerPerson ?? 0) * 100),
    available: dish.active,
  }));
  const item = await prisma.menuItem.create({
    data: { venueId, name: input.name.trim(), kind: "MENU_SET", pricePerPerson: input.pricePerPerson / 100, currency: "AZN", active: true, items: { type: input.type, dishes: dishPayload } },
  });
  return { status: 201 as const, pkg: { id: item.id, name: item.name, type: input.type, pricePerPerson: Math.round(Number(item.pricePerPerson ?? 0) * 100), dishes: dishPayload } };
}

export async function listPrismaAdminVenues(status?: "PENDING" | "APPROVED" | "REJECTED") {
  const rows = await prisma.venue.findMany({
    where: status ? { status } : { status: { in: ["PENDING", "APPROVED", "REJECTED"] } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((venue) => ({
    id: venue.id,
    name: venue.name,
    category: venue.category,
    status: venue.status as "PENDING" | "APPROVED" | "REJECTED",
    commissionBps: Math.round(Number(venue.commissionRate) * 100),
    coverUrl: venue.coverUrl,
    coverImagePendingUrl: venue.coverImagePendingUrl,
    coverImageStatus: venue.coverImageStatus,
    coverImageRejectionReason: venue.coverImageRejectionReason,
    profileCompleteness: getVenueProfileCompleteness({
      name: venue.name,
      description: venue.description,
      district: venue.district,
      address: venue.address,
      phone: venue.phone,
      coverUrl: venue.coverUrl,
      cuisineTags: venue.cuisineTags,
    }),
    ...(venue.rejectionReason ? { rejectionReason: venue.rejectionReason } : {}),
  }));
}

export async function listPrismaAdminRefunds(input: { skip: number; take: number }) {
  const [rows, total] = await Promise.all([
    prisma.refund.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: input.skip,
      take: input.take,
      include: { payment: { select: { provider: true } } },
    }),
    prisma.refund.count(),
  ]);
  const items = rows.map((refund) => ({
    id: refund.id,
    paymentId: refund.paymentId,
    provider: refund.payment.provider,
    providerRefundId: refund.providerRefundId,
    amount: Math.round(Number(refund.amount) * 100),
    status: refund.status === "PROCESSED" ? "DONE" as const : refund.status === "REJECTED" ? "FAILED" as const : "PENDING" as const,
    processing: refund.status === "REQUESTED" && refund.payment.provider !== "stripe" ? "MANUAL_REQUIRED" as const : "AUTOMATIC" as const,
    createdAt: refund.createdAt.toISOString(),
  }));
  return { items, total };
}

export async function listPrismaPartnerApplications() {
  const rows = await prisma.partnerApplication.findMany({ orderBy: { createdAt: "desc" } });
  return rows.map((app) => ({
    id: app.id,
    venueName: app.venueName,
    phone: app.phone,
    status: app.status === "PENDING" || app.status === "UNDER_REVIEW" ? "NEW" as const : "REVIEWED" as const,
    createdAt: app.createdAt.toISOString(),
  }));
}

export async function reviewPrismaPartnerApplication(admin: User, applicationId: string) {
  const databaseAdmin = await ensureDatabaseUser(admin);
  const existing = await prisma.partnerApplication.findUnique({ where: { id: applicationId } });
  if (!existing) return { status: 404 as const, code: "NOT_FOUND", message: "Müraciət tapılmadı." };
  if (existing.status !== "PENDING") return { status: 409 as const, code: "ALREADY_REVIEWED", message: "Müraciət artıq nəzərdən keçirilib." };
  const updated = await prisma.partnerApplication.update({
    where: { id: applicationId },
    data: { status: "UNDER_REVIEW", reviewedBy: databaseAdmin.id, reviewedAt: new Date() },
  });
  return { status: 200 as const, application: { id: updated.id, venueName: updated.venueName, phone: updated.phone, status: "REVIEWED" as const, createdAt: updated.createdAt.toISOString() } };
}

export async function verifyPrismaAdminVenue(
  venueId: string,
  decision: "APPROVE" | "REJECT",
  reason: string | undefined,
  actorUserId: string,
) {
  if (decision === "REJECT" && !reason?.trim()) return { status: 400 as const, code: "REASON_REQUIRED", message: "Rədd qərarı üçün səbəb yazılmalıdır." };
  if (reason && reason.trim().length > 500) return { status: 400 as const, code: "REASON_TOO_LONG", message: "Qərar qeydi maksimum 500 simvol ola bilər." };

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "venues" WHERE "id" = ${venueId}::uuid FOR UPDATE`;
    if (!locked.length) return { status: 404 as const, code: "NOT_FOUND", message: "Məkan tapılmadı." };
    const existing = await tx.venue.findUnique({ where: { id: venueId } });
    if (!existing) return { status: 404 as const, code: "NOT_FOUND", message: "Məkan tapılmadı." };
    const nextStatus = decision === "APPROVE" ? "APPROVED" as const : "REJECTED" as const;
    if (existing.status === nextStatus) return { status: 409 as const, code: "ALREADY_DECIDED", message: `Məkan artıq "${nextStatus}" statusundadır.` };

    const updated = await tx.venue.update({
      where: { id: venueId },
      data: {
        status: nextStatus,
        rejectionReason: decision === "REJECT" ? reason!.trim() : null,
        isVerified: decision === "APPROVE",
        verifiedAt: decision === "APPROVE" ? new Date() : null,
      },
    });
    await tx.venueVerificationAudit.create({
      data: {
        venueId,
        actorUserId,
        previousStatus: existing.status,
        newStatus: nextStatus,
        reason: reason?.trim() || null,
      },
    });
    return {
      status: 200 as const,
      venue: {
        id: updated.id,
        name: updated.name,
        category: updated.category,
        status: updated.status as "PENDING" | "APPROVED" | "REJECTED",
        commissionBps: Math.round(Number(updated.commissionRate) * 100),
      },
    };
  });
}

export async function listPrismaVenueVerificationAudits(venueId: string) {
  const venue = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true } });
  if (!venue) return null;
  const rows = await prisma.venueVerificationAudit.findMany({
    where: { venueId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
    include: { actor: { select: { id: true, name: true } } },
  });
  return rows.map((event) => ({
    id: event.id,
    previousStatus: event.previousStatus,
    newStatus: event.newStatus,
    reason: event.reason,
    createdAt: event.createdAt.toISOString(),
    actor: { id: event.actor.id, name: event.actor.name },
  }));
}


export async function reviewPrismaVenueCoverImage(
  venueId: string,
  decision: "APPROVE" | "REJECT",
  reason: string | undefined,
  actorUserId: string,
) {
  if (decision === "REJECT" && !reason?.trim()) return { status: 400 as const, code: "REASON_REQUIRED", message: "Şəkli rədd etmək üçün səbəb yazılmalıdır." };
  if (reason && reason.trim().length > 500) return { status: 400 as const, code: "REASON_TOO_LONG", message: "Qərar qeydi maksimum 500 simvol ola bilər." };

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "venues" WHERE "id" = ${venueId}::uuid FOR UPDATE`;
    if (!locked.length) return { status: 404 as const, code: "NOT_FOUND", message: "Məkan tapılmadı." };
    const existing = await tx.venue.findUnique({
      where: { id: venueId },
      select: { id: true, coverUrl: true, coverImagePendingUrl: true, coverImageStatus: true },
    });
    if (!existing) return { status: 404 as const, code: "NOT_FOUND", message: "Məkan tapılmadı." };
    if (!existing.coverImagePendingUrl || existing.coverImageStatus !== "PENDING") return { status: 409 as const, code: "NOT_PENDING", message: "Yalnız yoxlama gözləyən şəkillər üzrə qərar verilə bilər." };
    const nextStatus = decision === "APPROVE" ? "APPROVED" as const : "REJECTED" as const;

    const updated = await tx.venue.update({
      where: { id: venueId },
      data: {
        ...(decision === "APPROVE" ? { coverUrl: existing.coverImagePendingUrl } : {}),
        coverImagePendingUrl: null,
        coverImageStatus: nextStatus,
        coverImageRejectionReason: decision === "REJECT" ? reason!.trim() : null,
        coverImageReviewedAt: new Date(),
        coverImageReviewer: { connect: { id: actorUserId } },
      },
      select: { id: true, coverUrl: true, coverImagePendingUrl: true, coverImageStatus: true, coverImageRejectionReason: true },
    });
    await tx.venueMediaAudit.create({
      data: {
        venueId,
        actorUserId,
        action: decision === "APPROVE" ? "APPROVED" : "REJECTED",
        imageUrl: existing.coverImagePendingUrl,
        previousStatus: existing.coverImageStatus,
        newStatus: nextStatus,
        reason: reason?.trim() || null,
      },
    });
    return { status: 200 as const, venue: updated };
  });
}

export async function listPrismaVenueMediaAudits(venueId: string) {
  const venue = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true } });
  if (!venue) return null;
  const rows = await prisma.venueMediaAudit.findMany({
    where: { venueId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
    include: { actor: { select: { id: true, name: true } } },
  });
  return rows.map((event) => ({
    id: event.id,
    action: event.action,
    imageUrl: event.imageUrl,
    previousStatus: event.previousStatus,
    newStatus: event.newStatus,
    reason: event.reason,
    createdAt: event.createdAt.toISOString(),
    actor: { id: event.actor.id, name: event.actor.name },
  }));
}

export async function listPrismaVenueReviews(venueId: string) {
  const rows = await prisma.review.findMany({
    where: { venueId, venue: { is: { status: "APPROVED" } } },
    include: { user: { select: { name: true, phone: true } } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((review) => ({
    id: review.id,
    venueId: review.venueId,
    authorName: review.user.name || `Host ${review.user.phone.slice(-4)}`,
    rating: review.overallScore,
    eventType: "Tədbir",
    comment: review.comment ?? "",
    createdAt: review.createdAt.toISOString(),
    verified: true,
  }));
}

export async function addPrismaVenueReview(venueId: string, user: User, input: { rating: number; eventType?: string; comment: string }) {
  await prisma.$queryRaw`SELECT istag_complete_past_bookings()`;
  const venue = await prisma.venue.findFirst({ where: { id: venueId, status: "APPROVED" }, select: { id: true } });
  if (!venue) return { status: 404 as const, code: "NOT_FOUND", message: "Təsdiqlənmiş məkan tapılmadı." };
  const rating = Math.round(input.rating);
  const comment = input.comment.trim();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { status: 400 as const, code: "INVALID_RATING", message: "Qiymət 1 ilə 5 arasında olmalıdır." };
  if (comment.length < 5 || comment.length > 500) return { status: 400 as const, code: "INVALID_COMMENT", message: "Rəy mətni 5 ilə 500 simvol arasında olmalıdır." };
  const databaseUser = await ensureDatabaseUser(user);
  const [booking, tableReservation] = await Promise.all([
    prisma.booking.findFirst({
      where: { venueId, userId: databaseUser.id, status: "COMPLETED", review: null },
      orderBy: { eventDate: "desc" },
      select: { id: true, eventDate: true },
    }),
    prisma.tableReservation.findFirst({
      where: { venueId, userId: databaseUser.id, status: "COMPLETED", review: null },
      orderBy: { endsAt: "desc" },
      select: { id: true, endsAt: true },
    }),
  ]);
  const useTableVisit = Boolean(tableReservation && (!booking || tableReservation.endsAt > booking.eventDate));
  if (!booking && !tableReservation) {
    return { status: 409 as const, code: "COMPLETED_BOOKING_REQUIRED", message: "Təsdiqlənmiş rəy üçün bu məkanda tamamlanmış rezervasiyanız olmalıdır." };
  }
  const review = await prisma.review.create({
    data: {
      ...(useTableVisit ? { tableReservationId: tableReservation!.id } : { bookingId: booking!.id }),
      userId: databaseUser.id,
      venueId,
      overallScore: rating,
      foodScore: rating,
      serviceScore: rating,
      cleanlinessScore: rating,
      valueScore: rating,
      comment,
    },
    include: { user: { select: { name: true, phone: true } } },
  });
  return {
    status: 201 as const,
    review: {
      id: review.id, venueId: review.venueId,
      authorName: review.user.name || `Host ${review.user.phone.slice(-4)}`,
      rating: review.overallScore, eventType: input.eventType?.trim() || (useTableVisit ? "Restoran ziyarəti" : "Tədbir"),
      comment: review.comment ?? "", createdAt: review.createdAt.toISOString(), verified: true,
    },
  };
}


export async function createPrismaPartnerApplication(input: {
  venueName: string;
  category: "WEDDING_HALL" | "RESTAURANT" | "LOUNGE";
  contactPhone: string;
  applicantName?: string;
  email?: string;
  district?: string;
  address?: string;
  capacityEstimate?: number;
  notes?: string;
}) {
  const venueName = input.venueName.trim();
  const phone = input.contactPhone.replace(/\s+/g, "");
  if (venueName.length < 2) return { status: 400 as const, code: "INVALID_NAME", message: "Məkan adı ən azı 2 simvol olmalıdır." };
  if (!/^\+994\d{9}$/.test(phone)) return { status: 400 as const, code: "INVALID_PHONE", message: "Əlaqə nömrəsi +994XXXXXXXXX formatında olmalıdır." };
  const application = await prisma.partnerApplication.create({
    data: {
      applicantName: input.applicantName?.trim() || "Məkan nümayəndəsi",
      phone,
      email: input.email?.trim() || null,
      venueName,
      category: input.category,
      district: input.district?.trim() || null,
      address: input.address?.trim() || null,
      capacityEstimate: typeof input.capacityEstimate === "number" && Number.isInteger(input.capacityEstimate) && input.capacityEstimate > 0 ? input.capacityEstimate : null,
      notes: input.notes?.trim() || null,
    },
  });
  return {
    status: 201 as const,
    application: {
      id: application.id, venueName: application.venueName, phone: application.phone,
      status: "NEW" as const, createdAt: application.createdAt.toISOString(),
    },
  };
}


export async function updatePrismaUserName(user: User, name: string) {
  const databaseUser = await ensureDatabaseUser(user);
  const updated = await prisma.user.update({ where: { id: databaseUser.id }, data: { name } });
  return { id: updated.id, phone: updated.phone, name: updated.name, role: user.role };
}


function parseApiDish(value: unknown): Menu["extras"][number] | null {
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

export async function getPrismaVenueMenu(venueId: string): Promise<Menu | null> {
  const venue = await prisma.venue.findFirst({ where: { id: venueId, status: "APPROVED" }, select: { id: true } });
  if (!venue) return null;
  const rows = await prisma.menuItem.findMany({
    where: { venueId, active: true },
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });
  const packages: Menu["packages"] = [];
  const extras: Menu["extras"] = [];
  for (const row of rows) {
    const rawItems = Array.isArray(row.items)
      ? row.items
      : row.items && typeof row.items === "object" && "dishes" in row.items
        ? (row.items as { dishes?: unknown }).dishes
        : [];
    const dishes = Array.isArray(rawItems) ? rawItems.map(parseApiDish).filter((dish): dish is Menu["extras"][number] => dish !== null) : [];
    if (row.kind === "MENU_SET") {
      const raw = row.items && typeof row.items === "object" && !Array.isArray(row.items) ? row.items as Record<string, unknown> : {};
      packages.push({
        id: row.id,
        name: row.name,
        type: raw.type === "BIRTHDAY" ? "BIRTHDAY" : "STANDARD",
        pricePerPerson: Math.round(Number(row.pricePerPerson ?? 0) * 100),
        dishes,
      });
    } else {
      const first = dishes[0];
      if (first) extras.push({ ...first, id: row.id, name: row.name, pricePerPerson: Math.round(Number(row.pricePerPerson ?? row.fixedPrice ?? 0) * 100), available: row.active });
    }
  }
  return { packages, extras };
}


export async function listPrismaPartnerVenues(user: User) {
  const rows = await prisma.venue.findMany({
    where: { OR: [{ owner: { is: { phone: user.phone } } }, { staff: { some: { phone: user.phone } } }] },
    include: { halls: { orderBy: { name: "asc" } } },
    orderBy: { name: "asc" },
  });
  return rows.map((venue) => ({
    id: venue.id,
    name: venue.name,
    category: venue.category,
    district: venue.district,
    address: venue.address,
    description: venue.description,
    rating: Number(venue.ratingAverage),
    reviewCount: venue.reviewCount,
    halls: venue.halls.map((hall) => ({
      id: hall.id,
      name: hall.name,
      capacity: hall.maxCapacity,
      photos: Array.isArray(hall.photos) ? hall.photos.filter((photo): photo is string => typeof photo === "string") : [],
    })),
  }));
}

export async function getPrismaPartnerVenueMenu(user: User, venueId: string) {
  if (!(await findPartnerOwnedVenue(user, venueId))) return { status: 403 as const, code: "FORBIDDEN", message: "Bu məkan üzərində icazəniz yoxdur." };
  const menu = await getPrismaVenueMenu(venueId);
  if (!menu) return { status: 404 as const, code: "NOT_FOUND", message: "Məkan menyusu tapılmadı." };
  return { status: 200 as const, menu };
}

export async function updatePrismaPartnerPackage(user: User, packageId: string, input: { name: string; type: "STANDARD" | "BIRTHDAY"; pricePerPerson: number; dishIds: string[] }) {
  if (!input.name.trim() || !Number.isFinite(input.pricePerPerson) || input.pricePerPerson < 0) return { status: 400 as const, code: "INVALID_PACKAGE", message: "Paket məlumatları yanlışdır." };
  const existing = await prisma.menuItem.findUnique({ where: { id: packageId }, select: { venueId: true, kind: true } });
  if (!existing) return { status: 404 as const, code: "NOT_FOUND", message: "Paket tapılmadı." };
  if (existing.kind !== "MENU_SET" || !(await findPartnerOwnedVenue(user, existing.venueId))) return { status: 403 as const, code: "FORBIDDEN", message: "Bu paketi dəyişmək icazəniz yoxdur." };
  const dishes = await prisma.menuItem.findMany({ where: { id: { in: input.dishIds }, venueId: existing.venueId, kind: "EXTRA" }, select: { id: true, name: true, pricePerPerson: true, items: true, active: true } });
  if (dishes.length !== new Set(input.dishIds).size || dishes.some((dish) => !dish.active)) return { status: 400 as const, code: "INVALID_DISH", message: "Paketdə başqa məkana aid və ya aktiv olmayan yemək var." };
  const dishPayload = dishes.map((dish) => {
    const raw = Array.isArray(dish.items) && dish.items[0] && typeof dish.items[0] === "object" ? dish.items[0] as Record<string, unknown> : {};
    return { id: dish.id, name: dish.name, category: String(raw.category ?? ""), pricePerPerson: Math.round(Number(dish.pricePerPerson ?? 0) * 100), available: dish.active };
  });
  const updated = await prisma.menuItem.update({
    where: { id: packageId },
    data: { name: input.name.trim(), pricePerPerson: input.pricePerPerson / 100, active: true, items: { type: input.type, dishes: dishPayload } },
  });
  return { status: 200 as const, pkg: { id: updated.id, name: updated.name, type: input.type, pricePerPerson: Math.round(Number(updated.pricePerPerson ?? 0) * 100), dishes: dishPayload } };
}


export async function listPrismaAdminPayments(input: { skip: number; take: number }) {
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: input.skip,
      take: input.take,
      include: { refunds: { select: { amount: true, status: true } } },
    }),
    prisma.payment.count(),
  ]);
  const items = rows.map((payment) => {
    const reservedRefunds = payment.refunds
      .filter((refund) => refund.status !== "REJECTED")
      .reduce((sum, refund) => sum + Number(refund.amount), 0);
    return {
      id: payment.id,
      reservationId: payment.bookingId,
      amount: Math.round(Number(payment.grossAmount) * 100),
      refundableAmount: Math.max(0, Math.round((Number(payment.grossAmount) - reservedRefunds) * 100)),
      status: payment.status === "SUCCEEDED" || payment.status === "PARTIALLY_REFUNDED" ? "PAID" as const : payment.status === "REFUNDED" ? "REFUNDED" as const : payment.status === "FAILED" ? "FAILED" as const : "PENDING" as const,
      createdAt: payment.createdAt.toISOString(),
    };
  });
  return { items, total };
}

export async function processPrismaRefund(refundId: string) {
  const refund = await prisma.refund.findUnique({
    where: { id: refundId },
    include: { payment: { select: { provider: true, providerTxId: true } } },
  });
  if (!refund) return { status: 404 as const, code: "NOT_FOUND", message: "Geri ödəniş tapılmadı." };
  if (refund.status === "PROCESSED") {
    return { status: 200 as const, refund: { id: refund.id, status: "PROCESSED" as const, providerRefundId: refund.providerRefundId } };
  }
  if (refund.status !== "REQUESTED") {
    return { status: 409 as const, code: "NOT_PENDING", message: "Yalnız gözləyən geri ödəniş yenidən emal edilə bilər." };
  }
  if (refund.payment.provider !== "stripe") {
    return { status: 409 as const, code: "MANUAL_PROVIDER_REFUND", message: "Bu provayder üçün avtomatik refund adapteri yoxdur; Epoint əməliyyatı manual yoxlanmalıdır." };
  }
  if (!refund.payment.providerTxId) {
    return { status: 409 as const, code: "PROVIDER_TRANSACTION_MISSING", message: "Stripe PaymentIntent identifikatoru yoxdur." };
  }

  try {
    const result = refund.providerRefundId
      ? await getStripeRefundStatus(refund.providerRefundId)
      : await createStripeRefund({
          paymentIntentId: refund.payment.providerTxId,
          amountQepik: Math.round(Number(refund.amount) * 100),
          idempotencyKey: `istag-refund:${refund.id}`,
          refundId: refund.id,
        });
    const status = result.status === "succeeded" ? "PROCESSED" : result.status === "failed" || result.status === "canceled" ? "REJECTED" : "REQUESTED";
    const updated = await prisma.refund.update({
      where: { id: refund.id },
      data: {
        providerRefundId: result.id,
        status,
        processedAt: status === "PROCESSED" ? new Date() : null,
      },
    });
    return {
      status: 200 as const,
      refund: {
        id: updated.id,
        status: status === "PROCESSED" ? "PROCESSED" as const : status === "REJECTED" ? "REJECTED" as const : "PENDING" as const,
        providerRefundId: updated.providerRefundId,
      },
    };
  } catch {
    // A timeout can occur after Stripe accepted the refund. Keep the same refund row
    // and idempotency key so an administrator can safely retry/reconcile it.
    return {
      status: 202 as const,
      refund: { id: refund.id, status: "PENDING" as const, providerRefundId: refund.providerRefundId },
    };
  }
}

export async function createPrismaAdminRefund(paymentId: string, amountQepik: number, idempotencyKey: string) {
  const key = idempotencyKey.trim();
  if (!Number.isSafeInteger(amountQepik) || amountQepik < 1) {
    return { status: 400 as const, code: "INVALID_AMOUNT", message: "Geri ödəniş məbləği müsbət tam ədəd olmalıdır." };
  }
  if (key.length < 8 || key.length > 128) {
    return { status: 400 as const, code: "INVALID_IDEMPOTENCY_KEY", message: "Idempotency-Key 8-128 simvol olmalıdır." };
  }

  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) return { status: 404 as const, code: "NOT_FOUND", message: "Ödəniş tapılmadı." };

  const existing = await prisma.refund.findUnique({ where: { idempotencyKey: key } });
  if (existing) {
    if (existing.paymentId !== paymentId || Math.round(Number(existing.amount) * 100) !== amountQepik) {
      return { status: 409 as const, code: "IDEMPOTENCY_CONFLICT", message: "Bu Idempotency-Key fərqli refund məlumatları ilə artıq istifadə olunub." };
    }
    if (existing.status === "REQUESTED" && payment.provider === "stripe") {
      const retried = await processPrismaRefund(existing.id);
      if (retried.status === 200 || retried.status === 202) {
        return { status: 200 as const, refund: { id: existing.id, paymentId, amount: amountQepik, status: retried.refund.status, provider: payment.provider, createdAt: existing.createdAt.toISOString() } };
      }
    }
    return {
      status: 200 as const,
      refund: {
        id: existing.id,
        paymentId,
        amount: amountQepik,
        status: existing.status === "PROCESSED" ? "PROCESSED" as const : existing.status === "REJECTED" ? "REJECTED" as const : "PENDING" as const,
        provider: payment.provider,
        createdAt: existing.createdAt.toISOString(),
      },
    };
  }

  if (payment.status !== "SUCCEEDED" && payment.status !== "PARTIALLY_REFUNDED") {
    return { status: 409 as const, code: "NOT_REFUNDABLE", message: "Yalnız uğurlu və qismən geri qaytarılmış ödənişlər geri qaytarıla bilər." };
  }
  if (payment.provider === "stripe" && !payment.providerTxId) {
    return { status: 409 as const, code: "PROVIDER_TRANSACTION_MISSING", message: "Stripe PaymentIntent identifikatorı yoxdur; avtomatik refund təhlükəsiz deyil." };
  }

  let refund;
  try {
    refund = await prisma.refund.create({
      data: {
        paymentId: payment.id,
        bookingId: payment.bookingId,
        amount: amountQepik / 100,
        reason: "Admin tərəfindən başladılmış geri ödəniş",
        status: "REQUESTED",
        idempotencyKey: key,
      },
    });
  } catch (error) {
    const existingAfterRace = await prisma.refund.findUnique({ where: { idempotencyKey: key } });
    if (existingAfterRace) {
      if (existingAfterRace.paymentId !== paymentId || Math.round(Number(existingAfterRace.amount) * 100) !== amountQepik) {
        return { status: 409 as const, code: "IDEMPOTENCY_CONFLICT", message: "Bu Idempotency-Key fərqli refund məlumatları ilə artıq istifadə olunub." };
      }
      return { status: 200 as const, refund: { id: existingAfterRace.id, paymentId, amount: amountQepik, status: existingAfterRace.status === "PROCESSED" ? "PROCESSED" as const : existingAfterRace.status === "REJECTED" ? "REJECTED" as const : "PENDING" as const, provider: payment.provider, createdAt: existingAfterRace.createdAt.toISOString() } };
    }
    const message = error instanceof Error ? error.message : "";
    if (/geri qaytarıla bilməz|Refund başqa bronun|Refund məbləği|23514|P2004/i.test(message)) {
      return { status: 422 as const, code: "AMOUNT_EXCEEDS_PAYMENT", message: "Geri ödəniş məbləği qalan ödənişdən böyük ola bilməz." };
    }
    throw error;
  }

  if (payment.provider === "stripe") {
    const processed = await processPrismaRefund(refund.id);
    if (processed.status === 200 || processed.status === 202) {
      return { status: 201 as const, refund: { id: refund.id, paymentId: refund.paymentId, amount: amountQepik, status: processed.refund.status, provider: payment.provider, createdAt: refund.createdAt.toISOString() } };
    }
  }

  return {
    status: 201 as const,
    refund: {
      id: refund.id,
      paymentId: refund.paymentId,
      amount: amountQepik,
      status: "PENDING" as const,
      provider: payment.provider,
      processing: payment.provider === "stripe" ? "AUTOMATIC" as const : "MANUAL_REQUIRED" as const,
      createdAt: refund.createdAt.toISOString(),
    },
  };
}

export async function setPrismaAdminVenueCommission(venueId: string, commissionBps: number) {
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10000) return { status: 400 as const, code: "INVALID_COMMISSION", message: "Komissiya 0 ilə 10000 bps arasında olmalıdır." };
  const venue = await prisma.venue.findUnique({ where: { id: venueId } });
  if (!venue) return { status: 404 as const, code: "NOT_FOUND", message: "Məkan tapılmadı." };
  const updated = await prisma.venue.update({ where: { id: venueId }, data: { commissionRate: commissionBps / 100 } });
  return { status: 200 as const, venue: { id: updated.id, name: updated.name, category: updated.category, status: updated.status === "ARCHIVED" ? "REJECTED" as const : updated.status as "PENDING" | "APPROVED" | "REJECTED", commissionBps } };
}

export async function listPrismaPartnerOrders(user: User) {
  const rows = await prisma.booking.findMany({
    where: {
      venue: { is: { OR: [{ owner: { is: { phone: user.phone } } }, { staff: { some: { phone: user.phone } } }] } },
    },
    include: { venue: { select: { name: true } } },
    orderBy: [{ eventDate: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(toApiReservation);
}


export async function listPrismaCatalogVenues(query: VenueQuery = {}) {
  if (query.date) await prisma.$queryRaw`SELECT istag_expire_held_bookings()`;
  await prisma.$queryRaw`SELECT istag_complete_past_bookings()`;
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 12;
  const where: Prisma.VenueWhereInput = {
    status: "APPROVED",
    ...(query.category ? { category: query.category } : {}),
    ...(query.district && !["all", "baku, azerbaijan"].includes(query.district.toLocaleLowerCase("en"))
      ? { district: { contains: query.district, mode: "insensitive" } }
      : {}),
    ...(query.guests ? { halls: { some: { maxCapacity: { gte: query.guests } } } } : {}),
  };
  const rows = await prisma.venue.findMany({
    where,
    include: { halls: true, menuItems: { where: { kind: "MENU_SET", active: true }, select: { pricePerPerson: true } } },
    orderBy: { name: "asc" },
  });
  let found = rows;
  if (query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)) {
    const date = new Date(query.date + "T00:00:00.000Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== query.date) return { items: [], page, pageSize, total: 0 };
    const hallIds = rows.flatMap((venue) => venue.halls.filter((hall) => !query.guests || hall.maxCapacity >= query.guests).map((hall) => hall.id));
    const [blocked, bookings] = await Promise.all([
      prisma.availabilityCalendar.findMany({ where: { hallId: { in: hallIds }, date, status: "BLOCKED" }, select: { hallId: true } }),
      prisma.booking.findMany({ where: { hallId: { in: hallIds }, eventDate: date, status: { in: ["HELD", "CONFIRMED", "COMPLETED"] } }, select: { hallId: true } }),
    ]);
    const unavailable = new Set([...blocked.map((row) => row.hallId), ...bookings.map((row) => row.hallId)]);
    found = rows.filter((venue) => venue.halls.some((hall) => (!query.guests || hall.maxCapacity >= query.guests) && !unavailable.has(hall.id)));
  }
  const items = found.slice((page - 1) * pageSize, page * pageSize).map((venue) => ({
    id: venue.id,
    name: venue.name,
    category: venue.category,
    district: venue.district,
    coverUrl: venue.coverUrl ?? "",
    rating: Number(venue.ratingAverage),
    reviewCount: venue.reviewCount,
    minPerPerson: venue.menuItems.length ? Math.min(...venue.menuItems.map((item) => Math.round(Number(item.pricePerPerson ?? 0) * 100))) : 0,
    maxCapacity: venue.halls.reduce((max, hall) => Math.max(max, hall.maxCapacity), 0),
  }));
  return { items, page, pageSize, total: found.length };
}

export async function getPrismaVenue(venueId: string) {
  const venue = await prisma.venue.findFirst({
    where: { id: venueId, status: "APPROVED" },
    include: { halls: { orderBy: { name: "asc" } } },
  });
  if (!venue) return null;
  return {
    id: venue.id, name: venue.name, category: venue.category, district: venue.district,
    address: venue.address, description: venue.description,
    rating: Number(venue.ratingAverage), reviewCount: venue.reviewCount,
    halls: venue.halls.map((hall) => ({
      id: hall.id, name: hall.name, capacity: hall.maxCapacity,
      photos: Array.isArray(hall.photos) ? hall.photos.filter((photo): photo is string => typeof photo === "string") : [],
    })),
  };
}

export async function getPrismaHallAvailability(hallId: string, from: string, to: string): Promise<Availability[] | null> {
  await prisma.$queryRaw`SELECT istag_expire_held_bookings()`;
  await prisma.$queryRaw`SELECT istag_complete_past_bookings()`;
  const hall = await prisma.hall.findFirst({
    where: { id: hallId, venue: { is: { status: "APPROVED" } } },
    select: { id: true },
  });
  if (!hall) return null;
  const start = new Date(from + "T00:00:00.000Z");
  const end = new Date(to + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start.toISOString().slice(0, 10) !== from || end.toISOString().slice(0, 10) !== to || start > end) return [];
  const [calendar, bookings] = await Promise.all([
    prisma.availabilityCalendar.findMany({ where: { hallId, date: { gte: start, lte: end } }, select: { date: true, status: true } }),
    prisma.booking.findMany({ where: { hallId, eventDate: { gte: start, lte: end }, status: { in: ["HELD", "CONFIRMED", "COMPLETED"] } }, select: { eventDate: true, status: true } }),
  ]);
  const statusByDate = new Map<string, Availability["status"]>();
  for (const row of calendar) {
    const date = row.date.toISOString().slice(0, 10);
    if (row.status === "BLOCKED") statusByDate.set(date, "BLOCKED");
    else if (row.status === "BOOKED" && statusByDate.get(date) !== "BLOCKED") statusByDate.set(date, "BOOKED");
    else if (row.status === "HELD" && !statusByDate.has(date)) statusByDate.set(date, "HELD");
  }
  for (const booking of bookings) {
    const date = booking.eventDate.toISOString().slice(0, 10);
    if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") statusByDate.set(date, "BOOKED");
    else if (!statusByDate.has(date)) statusByDate.set(date, "HELD");
  }
  const result: Availability[] = [];
  const cursor = new Date(start);
  for (let guard = 0; cursor <= end && guard < 90; guard += 1) {
    const date = cursor.toISOString().slice(0, 10);
    result.push({ date, status: statusByDate.get(date) ?? "FREE" });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}
