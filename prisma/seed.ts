import {
  PrismaClient,
  UserRole,
  VenueCategory,
  VenueStatus,
  MenuItemKind,
  BookingSlot,
  AvailabilityStatus,
  BookingStatus,
  PaymentStatus,
  PartnerApplicationStatus,
} from "@prisma/client";

const prisma = new PrismaClient();

const BAKU_VENUES = [
  {
    name: "Buta Palace",
    slug: "buta-palace",
    category: VenueCategory.WEDDING_HALL,
    district: "Suraxanı",
    address: "Hava Limanı şossesi, Bakı",
    lat: 40.44321,
    lng: 50.01542,
    coverImage: "https://images.unsplash.com/photo-1519167758481-83f550bb49b3",
    description: "Bakının ən möhtəşəm toy və ziyafət saraylarından biri.",
    pricePerPerson: 95,
    halls: [
      { name: "Böyük Tac Zalı", minCapacity: 150, maxCapacity: 600, baseRentFee: 1500 },
      { name: "VIP Banket Zalı", minCapacity: 50, maxCapacity: 150, baseRentFee: 700 },
    ],
  },
  {
    name: "Gülüstan Sarayı",
    slug: "gulustan-sarayi",
    category: VenueCategory.WEDDING_HALL,
    district: "Səbail",
    address: "İstiqlaliyyət küçəsi 1, Bakı",
    lat: 40.36312,
    lng: 49.83215,
    coverImage: "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3",
    description: "Xəzər dənizinə panoramalı tarixi və prestijli tədbir məkanı.",
    pricePerPerson: 110,
    halls: [
      { name: "Panoramalı Böyük Zal", minCapacity: 120, maxCapacity: 450, baseRentFee: 1800 },
    ],
  },
  {
    name: "Nərgiz Restaurant & Hall",
    slug: "nergiz-restaurant-hall",
    category: VenueCategory.RESTAURANT,
    district: "Nəsimi",
    address: "28 May küçəsi 14, Bakı",
    lat: 40.37745,
    lng: 49.84891,
    coverImage: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4",
    description: "Milli və Avropa mətbəxi ilə ailəvi şənliklər və ad günləri üçün ideal məkan.",
    pricePerPerson: 55,
    halls: [
      { name: "Ailəvi Ziyafət Zalı", minCapacity: 30, maxCapacity: 120, baseRentFee: 500 },
    ],
  },
  {
    name: "Caspian Breeze Lounge",
    slug: "caspian-breeze-lounge",
    category: VenueCategory.LOUNGE,
    district: "Xətai",
    address: "Ağ Şəhər Bulvarı, Bakı",
    lat: 40.37681,
    lng: 49.89234,
    coverImage: "https://images.unsplash.com/photo-1514933651103-005eec06c04b",
    description: "Dəniz kənarında müasir terras və ad günü/nişan məclisləri üçün lounge.",
    pricePerPerson: 65,
    halls: [
      { name: "Dəniz Terrası", minCapacity: 25, maxCapacity: 100, baseRentFee: 600 },
    ],
  },
  {
    name: "Şahdağ Bakı Ziyafət Evi",
    slug: "sahdag-baki-ziyafet-evi",
    category: VenueCategory.WEDDING_HALL,
    district: "Nərimanov",
    address: "Heydər Əliyev prospekti 88, Bakı",
    lat: 40.40215,
    lng: 49.86912,
    coverImage: "https://images.unsplash.com/photo-1505236858219-8359eb29e329",
    description: "Geniş avtodayanacaqlı və yüksək xidmət keyfiyyətli toy və nişan məkanı.",
    pricePerPerson: 75,
    halls: [
      { name: "Kristal Zal", minCapacity: 100, maxCapacity: 350, baseRentFee: 1000 },
    ],
  },
  {
    name: "İçərişəhər Terrace & Restaurant",
    slug: "iceriseher-terrace",
    category: VenueCategory.RESTAURANT,
    district: "Səbail",
    address: "Kiçik Qala küçəsi 22, Bakı",
    lat: 40.36695,
    lng: 49.83541,
    coverImage: "https://images.unsplash.com/photo-1559339352-11d035aa65de",
    description: "Qədim şəhər mənzərəli butik restoran və kiçik tədbir zalı.",
    pricePerPerson: 60,
    halls: [
      { name: "Qala Panoramalı Zal", minCapacity: 20, maxCapacity: 80, baseRentFee: 550 },
    ],
  },
];

async function main() {
  console.log("Seeding isTag PostgreSQL database...");

  const superAdmin = await prisma.user.upsert({
    where: { phone: "+994501000001" },
    update: { name: "isTag Super Admin", role: UserRole.SUPER_ADMIN, isVerified: true },
    create: {
      phone: "+994501000001",
      name: "isTag Super Admin",
      role: UserRole.SUPER_ADMIN,
      isVerified: true,
    },
  });

  const partnerAdmin = await prisma.user.upsert({
    where: { phone: "+994502000001" },
    update: { name: "Rəşad Məmmədov (Partner Admin)", role: UserRole.VENUE_ADMIN, isVerified: true },
    create: {
      phone: "+994502000001",
      name: "Rəşad Məmmədov (Partner Admin)",
      role: UserRole.VENUE_ADMIN,
      isVerified: true,
    },
  });

  const customer = await prisma.user.upsert({
    where: { phone: "+994503000001" },
    update: { name: "Leyla Əliyeva (Müştəri)", role: UserRole.CUSTOMER, isVerified: true },
    create: {
      phone: "+994503000001",
      name: "Leyla Əliyeva (Müştəri)",
      role: UserRole.CUSTOMER,
      isVerified: true,
    },
  });

  let firstVenueId: string | null = null;
  let firstHallId: string | null = null;

  for (let i = 0; i < BAKU_VENUES.length; i++) {
    const v = BAKU_VENUES[i];
    const commissionRate = i % 2 === 0 ? 10.0 : 12.5;

    const venue = await prisma.venue.upsert({
      where: { slug: v.slug },
      update: {
        ownerId: partnerAdmin.id,
        name: v.name,
        category: v.category,
        status: VenueStatus.APPROVED,
        commissionRate,
        district: v.district,
        address: v.address,
        latitude: v.lat,
        longitude: v.lng,
        coverUrl: v.coverImage,
        description: v.description,
      },
      create: {
        ownerId: partnerAdmin.id,
        name: v.name,
        slug: v.slug,
        category: v.category,
        status: VenueStatus.APPROVED,
        commissionRate,
        district: v.district,
        address: v.address,
        latitude: v.lat,
        longitude: v.lng,
        coverUrl: v.coverImage,
        description: v.description,
      },
    });

    if (!firstVenueId) firstVenueId = venue.id;

    for (const h of v.halls) {
      const hall = await prisma.hall.upsert({
        where: { venueId_name: { venueId: venue.id, name: h.name } },
        update: {
          minCapacity: h.minCapacity,
          maxCapacity: h.maxCapacity,
          baseRentFee: h.baseRentFee,
          photos: [v.coverImage],
        },
        create: {
          venueId: venue.id,
          name: h.name,
          minCapacity: h.minCapacity,
          maxCapacity: h.maxCapacity,
          baseRentFee: h.baseRentFee,
          photos: [v.coverImage],
        },
      });

      if (!firstHallId) firstHallId = hall.id;

      for (let offsetDays = 1; offsetDays <= 120; offsetDays++) {
        const targetDate = new Date();
        targetDate.setUTCHours(0, 0, 0, 0);
        targetDate.setUTCDate(targetDate.getUTCDate() + offsetDays);
        const discountPct = offsetDays % 7 === 3 ? 10 : offsetDays % 17 === 0 ? 15 : 0;
        const note = discountPct === 15 ? "Erkən rezervasiya 15% endirim" : discountPct === 10 ? "Həftəiçi xüsusi 10% endirim" : null;

        for (const slot of [BookingSlot.FULL_DAY, BookingSlot.DAY, BookingSlot.EVENING]) {
          await prisma.availabilityCalendar.upsert({
            where: { hallId_date_slot: { hallId: hall.id, date: targetDate, slot } },
            update: { status: AvailabilityStatus.FREE, discountPct, note },
            create: { hallId: hall.id, date: targetDate, slot, status: AvailabilityStatus.FREE, discountPct, note },
          });
        }
      }
    }

    await prisma.menuItem.upsert({
      where: { venueId_name: { venueId: venue.id, name: "Standart Ziyafət Menyusu" } },
      update: {
        kind: MenuItemKind.MENU_SET,
        pricePerPerson: v.pricePerPerson,
        fixedPrice: null,
        discountPct: 0,
        items: ["Soyuq qəlyanaltılar", "Milli isti yeməklər", "Şah Plov", "Çay və şirniyyat"],
        active: true,
      },
      create: {
        venueId: venue.id,
        name: "Standart Ziyafət Menyusu",
        kind: MenuItemKind.MENU_SET,
        pricePerPerson: v.pricePerPerson,
        fixedPrice: null,
        discountPct: 0,
        items: ["Soyuq qəlyanaltılar", "Milli isti yeməklər", "Şah Plov", "Çay və şirniyyat"],
        active: true,
      },
    });

    await prisma.menuItem.upsert({
      where: { venueId_name: { venueId: venue.id, name: "Ad Günü Seti (Sabit Paket)" } },
      update: {
        kind: MenuItemKind.MENU_SET,
        pricePerPerson: null,
        fixedPrice: 450,
        discountPct: 0,
        items: ["Ad günü tortu", "Canlı DJ müşayiəti", "Masa dekorasiyası", "Meyvə və çərəz assorti"],
        active: true,
      },
      create: {
        venueId: venue.id,
        name: "Ad Günü Seti (Sabit Paket)",
        kind: MenuItemKind.MENU_SET,
        pricePerPerson: null,
        fixedPrice: 450,
        discountPct: 0,
        items: ["Ad günü tortu", "Canlı DJ müşayiəti", "Masa dekorasiyası", "Meyvə və çərəz assorti"],
        active: true,
      },
    });

    for (const extra of [
      { name: "Canlı musiqi", price: 250 },
      { name: "Masa dekorasiyası", price: 180 },
    ]) {
      await prisma.menuItem.upsert({
        where: { venueId_name: { venueId: venue.id, name: extra.name } },
        update: { kind: MenuItemKind.EXTRA, pricePerPerson: null, fixedPrice: extra.price, discountPct: 0, items: [], active: true },
        create: { venueId: venue.id, name: extra.name, kind: MenuItemKind.EXTRA, pricePerPerson: null, fixedPrice: extra.price, items: [], active: true },
      });
    }
  }

  if (firstVenueId) {
    await prisma.user.upsert({
      where: { phone: "+994502000002" },
      update: {
        name: "Kamran Həsənov (Zal Meneceri)",
        role: UserRole.VENUE_STAFF,
        isVerified: true,
        venueId: firstVenueId,
      },
      create: {
        phone: "+994502000002",
        name: "Kamran Həsənov (Zal Meneceri)",
        role: UserRole.VENUE_STAFF,
        isVerified: true,
        venueId: firstVenueId,
      },
    });
  }

  if (firstVenueId && firstHallId) {
    const pastEventDate = new Date("2026-11-20T00:00:00.000Z");

    const completedBooking = await prisma.booking.upsert({
      where: { bookingCode: "IST-2026-SEED" },
      update: {
        status: BookingStatus.COMPLETED,
        totalAmount: 6250.0,
        depositAmount: 1875.0,
      },
      create: {
        bookingCode: "IST-2026-SEED",
        userId: customer.id,
        venueId: firstVenueId,
        hallId: firstHallId,
        eventDate: pastEventDate,
        slot: BookingSlot.EVENING,
        guests: 50,
        baseRentFee: 1500.0,
        pricePerPerson: 95.0,
        totalAmount: 6250.0,
        depositAmount: 1875.0,
        discountPct: 0,
        currency: "AZN",
        status: BookingStatus.COMPLETED,
        idempotencyKey: "seed-completed-booking-001",
      },
    });

    await prisma.payment.upsert({
      where: { idempotencyKey: "seed-payment-001" },
      update: { status: PaymentStatus.SUCCEEDED },
      create: {
        bookingId: completedBooking.id,
        venueId: firstVenueId,
        provider: "kapital_bank",
        providerTxId: "KB-TX-2026-SEED-001",
        idempotencyKey: "seed-payment-001",
        grossAmount: 1875.0,
        commissionAmount: 187.5,
        netVenueAmount: 1687.5,
        currency: "AZN",
        status: PaymentStatus.SUCCEEDED,
        paidAt: new Date("2026-11-01T12:00:00.000Z"),
      },
    });

    await prisma.review.upsert({
      where: { bookingId: completedBooking.id },
      update: { overallScore: 5, foodScore: 5, serviceScore: 4, cleanlinessScore: 5, valueScore: 4, comment: "Seed review" },
      create: {
        bookingId: completedBooking.id,
        userId: customer.id,
        venueId: firstVenueId,
        overallScore: 5,
        foodScore: 5,
        serviceScore: 4,
        cleanlinessScore: 5,
        valueScore: 4,
        comment: "Seed review",
      },
    });
  }

  const existingApp = await prisma.partnerApplication.findFirst({
    where: { phone: "+994557778899" },
  });
  if (!existingApp) {
    await prisma.partnerApplication.create({
      data: {
        applicantName: "Elvin Quliyev",
        phone: "+994557778899",
        email: "elvin@bakupearl.az",
        venueName: "Baku Pearl Banquet Hall",
        district: "Xətai",
        address: "8 Noyabr prospekti 45, Bakı",
        capacityEstimate: 350,
        notes: "Yeni təmirdən çıxmış 2 zallı şadlıq sarayı",
        status: PartnerApplicationStatus.PENDING,
        reviewedBy: superAdmin.id,
      },
    });
  }

  console.log("Seed completed successfully!");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    throw err;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
