import { PrismaClient, Prisma, UserRole, VenueStatus, MenuItemKind, AvailabilityStatus, BookingSlot } from "@prisma/client";
import { getMockVenueMenu, VENUE_META, venues } from "../apps/web/src/lib/mockData";

const prisma = new PrismaClient();

const toAzm = (qepik: number) => Number((qepik / 100).toFixed(2));
const asDateOnly = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
const slugify = (value: string) =>
  value
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

async function main() {
  const customer = await prisma.user.upsert({
    where: { phone: "+994501234567" },
    update: { name: "IS-TAG Test Customer", role: UserRole.CUSTOMER, isVerified: true },
    create: { phone: "+994501234567", name: "IS-TAG Test Customer", role: UserRole.CUSTOMER, isVerified: true },
  });
  const venueAdmin = await prisma.user.upsert({
    where: { phone: "+994502223344" },
    update: { name: "IS-TAG Venue Admin", role: UserRole.VENUE_ADMIN, isVerified: true },
    create: { phone: "+994502223344", name: "IS-TAG Venue Admin", role: UserRole.VENUE_ADMIN, isVerified: true },
  });
  const venueStaff = await prisma.user.upsert({
    where: { phone: "+994503334455" },
    update: { name: "IS-TAG Venue Staff", role: UserRole.VENUE_STAFF, isVerified: true },
    create: { phone: "+994503334455", name: "IS-TAG Venue Staff", role: UserRole.VENUE_STAFF, isVerified: true },
  });
  const superAdmin = await prisma.user.upsert({
    where: { phone: "+994509990000" },
    update: { name: "IS-TAG Super Admin", role: UserRole.SUPER_ADMIN, isVerified: true },
    create: { phone: "+994509990000", name: "IS-TAG Super Admin", role: UserRole.SUPER_ADMIN, isVerified: true },
  });

  const hallIds: string[] = [];
  for (const venueCard of venues) {
    const meta = VENUE_META[venueCard.id];
    if (!meta) continue;

    const venue = await prisma.venue.upsert({
      where: { id: venueCard.id },
      update: {
        ownerId: venueCard.id === venues[0].id ? venueAdmin.id : null,
        name: venueCard.name,
        slug: slugify(venueCard.name),
        category: venueCard.category,
        status: VenueStatus.APPROVED,
        district: venueCard.district,
        address: meta.address,
        latitude: meta.lat,
        longitude: meta.lng,
        coverUrl: venueCard.coverUrl,
        description: meta.description,
        ratingAverage: venueCard.rating,
        reviewCount: venueCard.reviewCount,
      },
      create: {
        id: venueCard.id,
        ownerId: venueCard.id === venues[0].id ? venueAdmin.id : null,
        name: venueCard.name,
        slug: slugify(venueCard.name),
        category: venueCard.category,
        status: VenueStatus.APPROVED,
        district: venueCard.district,
        address: meta.address,
        latitude: meta.lat,
        longitude: meta.lng,
        coverUrl: venueCard.coverUrl,
        description: meta.description,
        ratingAverage: venueCard.rating,
        reviewCount: venueCard.reviewCount,
      },
    });

    if (venueCard.id === venues[0].id) {
      await prisma.user.update({ where: { id: venueStaff.id }, data: { staffVenue: { connect: { id: venue.id } } } });
    }

    for (const hall of meta.halls) {
      const savedHall = await prisma.hall.upsert({
        where: { id: hall.id },
        update: {
          venueId: venue.id,
          name: hall.name,
          minCapacity: 1,
          maxCapacity: hall.capacity,
          baseRentFee: new Prisma.Decimal(0),
          photos: hall.photos,
        },
        create: {
          id: hall.id,
          venueId: venue.id,
          name: hall.name,
          minCapacity: 1,
          maxCapacity: hall.capacity,
          baseRentFee: new Prisma.Decimal(0),
          photos: hall.photos,
        },
      });
      hallIds.push(savedHall.id);
    }

    const menu = getMockVenueMenu(venueCard.id);
    if (!menu) continue;
    for (const menuSet of menu.packages) {
      await prisma.menuItem.upsert({
        where: { id: menuSet.id },
        update: {
          venueId: venue.id,
          name: menuSet.name,
          kind: MenuItemKind.MENU_SET,
          pricePerPerson: toAzm(menuSet.pricePerPerson),
          fixedPrice: null,
          currency: "AZN",
          discountPct: 0,
          items: menuSet.dishes as unknown as Prisma.InputJsonValue,
          active: true,
        },
        create: {
          id: menuSet.id,
          venueId: venue.id,
          name: menuSet.name,
          kind: MenuItemKind.MENU_SET,
          pricePerPerson: toAzm(menuSet.pricePerPerson),
          currency: "AZN",
          discountPct: 0,
          items: menuSet.dishes as unknown as Prisma.InputJsonValue,
          active: true,
        },
      });
    }
    for (const extra of menu.extras) {
      await prisma.menuItem.upsert({
        where: { id: extra.id },
        update: {
          venueId: venue.id,
          name: extra.name,
          kind: MenuItemKind.EXTRA,
          pricePerPerson: toAzm(extra.pricePerPerson),
          fixedPrice: null,
          currency: "AZN",
          discountPct: 0,
          items: [extra] as unknown as Prisma.InputJsonValue,
          active: extra.available,
        },
        create: {
          id: extra.id,
          venueId: venue.id,
          name: extra.name,
          kind: MenuItemKind.EXTRA,
          pricePerPerson: toAzm(extra.pricePerPerson),
          currency: "AZN",
          discountPct: 0,
          items: [extra] as unknown as Prisma.InputJsonValue,
          active: extra.available,
        },
      });
    }
  }

  const start = asDateOnly(new Date());
  const availabilityRows: Prisma.AvailabilityCalendarCreateManyInput[] = [];
  for (const hallId of hallIds) {
    for (let offset = 0; offset < 120; offset += 1) {
      const date = new Date(start);
      date.setUTCDate(date.getUTCDate() + offset);
      for (const slot of [BookingSlot.FULL_DAY, BookingSlot.DAY, BookingSlot.EVENING]) {
        availabilityRows.push({
          hallId,
          date,
          slot,
          status: AvailabilityStatus.FREE,
          note: null,
        });
      }
    }
  }
  await prisma.availabilityCalendar.createMany({ data: availabilityRows, skipDuplicates: true });

  console.log(
    `Seeded ${venues.length} venues, ${hallIds.length} halls, ${await prisma.menuItem.count()} menu items, ` +
      `${availabilityRows.length} availability slots, and users ${[customer, venueAdmin, venueStaff, superAdmin].map((user) => user.role).join(", ")}.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
