// Development/test-only seed. Catalogue IDs are the ones the HTTP API serves
// (apps/web/src/lib/mockData.ts), so API bookings resolve to real rows. Idempotent.
import { PrismaClient, Prisma, UserRole, VenueStatus, MenuItemKind, BookingSlot } from "../apps/web/src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getMockVenueMenu, VENUE_META, venues } from "../apps/web/src/lib/mockData";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL ?? "",
  max: 5,
  connectionTimeoutMillis: 5_000,
});
const prisma = new PrismaClient({ adapter });

const toAzn = (qepik: number) => Number((qepik / 100).toFixed(2));
const slugify = (value: string) => value.toLocaleLowerCase("en").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function upsertUser(phone: string, name: string, role: UserRole) {
  return prisma.user.upsert({
    where: { phone },
    update: { name, role, isVerified: true },
    create: { phone, name, role, isVerified: true },
  });
}

async function main() {
  // Keep both guards before every database query/upsert: this script writes demo users,
  // catalogue rows, ratings and a synthetic paid booking into the configured database.
  if (process.env.NODE_ENV === "production") {
    throw new Error("The demo seed is forbidden when NODE_ENV=production.");
  }
  if (process.env.ALLOW_DEMO_SEED !== "true") {
    throw new Error("Demo seed blocked. Set ALLOW_DEMO_SEED=true only for a disposable local or CI database.");
  }

  // Phones match the demo accounts in mockStore.
  const customer = await upsertUser("+994501234567", "Əli Məmmədov", UserRole.CUSTOMER);
  const venueAdmin = await upsertUser("+994502223344", "Buta Palace (Partnyor)", UserRole.VENUE_ADMIN);
  const venueStaff = await upsertUser("+994503334455", "IS-TAG Venue Staff", UserRole.VENUE_STAFF);
  await upsertUser("+994509990000", "İS-TAG Admin", UserRole.SUPER_ADMIN);

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  for (const [index, card] of venues.entries()) {
    const meta = VENUE_META[card.id];
    if (!meta) continue;

    // A database seeded by the previous script may already own the same slug.
    const base = slugify(card.name);
    const taken = await prisma.venue.findUnique({ where: { slug: base }, select: { id: true } });
    const slug = taken && taken.id !== card.id ? `${base}-catalog` : base;

    const data = {
      ownerId: index === 0 ? venueAdmin.id : null,
      name: card.name,
      slug,
      category: card.category,
      status: VenueStatus.APPROVED,
      district: card.district,
      address: meta.address,
      latitude: meta.lat,
      longitude: meta.lng,
      coverUrl: card.coverUrl,
      coverImageStatus: "APPROVED",
      description: meta.description,
    };
    await prisma.venue.upsert({
      where: { id: card.id },
      update: data,
      // demo rating shown until real reviews exist (review triggers then own these columns)
      create: { id: card.id, ...data, ratingAverage: card.rating, reviewCount: card.reviewCount },
    });

    if (index === 0) {
      await prisma.user.update({ where: { id: venueStaff.id }, data: { venueId: card.id } });
    }

    for (const hall of meta.halls) {
      // The API price is per person only, so catalogue halls carry no rent.
      const hallData = {
        venueId: card.id,
        name: hall.name,
        minCapacity: 1,
        maxCapacity: hall.capacity,
        baseRentFee: 0,
        photos: hall.photos,
      };
      await prisma.hall.upsert({ where: { id: hall.id }, update: hallData, create: { id: hall.id, ...hallData } });

      const rows = [];
      for (let offset = 0; offset < 120; offset += 1) {
        const date = new Date(today);
        date.setUTCDate(date.getUTCDate() + offset);
        for (const slot of [BookingSlot.FULL_DAY, BookingSlot.DAY, BookingSlot.EVENING]) {
          rows.push({ hallId: hall.id, date, slot });
        }
      }
      await prisma.availabilityCalendar.createMany({ data: rows, skipDuplicates: true });
    }

    const menu = getMockVenueMenu(card.id);
    if (!menu) continue;
    const items = [
      ...menu.packages.map((p) => ({ id: p.id, name: p.name, kind: MenuItemKind.MENU_SET, price: p.pricePerPerson, items: p.dishes, active: true })),
      ...menu.extras.map((e) => ({ id: e.id, name: e.name, kind: MenuItemKind.EXTRA, price: e.pricePerPerson, items: [e], active: e.available })),
    ];
    for (const item of items) {
      const itemData = {
        venueId: card.id,
        name: item.name,
        kind: item.kind,
        pricePerPerson: toAzn(item.price),
        items: item.items as unknown as Prisma.InputJsonValue,
        active: item.active,
      };
      await prisma.menuItem.upsert({ where: { id: item.id }, update: itemData, create: { id: item.id, ...itemData } });
    }
  }

  // One completed, paid booking for the history and admin screens.
  const venueId = venues[0].id;
  const hallId = VENUE_META[venueId].halls[0].id;
  const booking = await prisma.booking.upsert({
    where: { bookingCode: "IST-2026-DEMO" },
    update: {},
    create: {
      bookingCode: "IST-2026-DEMO",
      userId: customer.id,
      venueId,
      hallId,
      eventDate: new Date("2026-11-20T00:00:00.000Z"),
      slot: BookingSlot.EVENING,
      guests: 50,
      pricePerPerson: 85,
      totalAmount: 4250,
      depositAmount: 850,
      status: "COMPLETED",
      idempotencyKey: "seed-demo-booking",
    },
  });
  await prisma.payment.upsert({
    where: { idempotencyKey: "seed-demo-payment" },
    update: {},
    create: {
      bookingId: booking.id,
      venueId,
      providerTxId: "SEED-DEMO-TX",
      idempotencyKey: "seed-demo-payment",
      grossAmount: 850,
      commissionAmount: 85,
      netVenueAmount: 765,
      status: "SUCCEEDED",
      paidAt: new Date("2026-11-01T12:00:00.000Z"),
    },
  });

  if (!(await prisma.partnerApplication.findFirst({ where: { phone: "+994557778899" } }))) {
    await prisma.partnerApplication.create({
      data: {
        applicantName: "Test Müraciətçi",
        phone: "+994557778899",
        venueName: "Test Banquet Hall",
        category: "WEDDING_HALL",
        district: "Xətai",
        address: "Test ünvanı",
      },
    });
  }

  console.log("Seed completed.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
