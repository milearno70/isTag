import type { components, operations } from "./api/schema";

type VenueCard = components["schemas"]["VenueCard"];
type Venue = components["schemas"]["Venue"];
type VenueQuery = NonNullable<operations["listVenues"]["parameters"]["query"]>;
type VenuePage = operations["listVenues"]["responses"][200]["content"]["application/json"];

export type DisplayCategory =
  | "WEDDING"
  | "GARDEN"
  | "HOTEL"
  | "RESTAURANT"
  | "LOUNGE"
  | "SEASIDE";

export interface VenueRichMeta {
  id: string;
  badge: string;
  badgeAz: string;
  badgeRu: string;
  badgeIcon?: "sparkle";
  displayCategory: DisplayCategory;
  categoryLabelEn: string;
  categoryLabelAz: string;
  categoryLabelRu: string;
  lat: number;
  lng: number;
  mapX: number; // % coordinate on Absheron/Baku map viewport
  mapY: number;
  distanceKm: number;
  catering: string;
  parkingWifi: string;
  outdoorCeremony: string;
  address: string;
  description: string;
  halls: { id: string; name: string; capacity: number; photos: string[] }[];
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const VENUE_PHOTOS = {
  buta: "/images/venue_buta_palace_1797272970769.jpg",
  shirvanshah: "/images/venue_shirvanshah_garden_1797272970009.jpg",
  fairmont: "/images/venue_fairmont_flame_1797272969845.jpg",
  seabreeze: "/images/venue_sea_breeze_1797272972124.jpg",
  nizami: "/images/venue_nizami_terrace_1797272971571.jpg",
  caspian: "/images/venue_caspian_lounge_1797272970551.jpg",
};

export const VENUE_META: Record<string, VenueRichMeta> = {
  [id(1)]: {
    id: id(1),
    badge: "Guest favorite",
    badgeAz: "Qonaqların sevimlisi",
    badgeRu: "Выбор гостей",
    badgeIcon: "sparkle",
    displayCategory: "WEDDING",
    categoryLabelEn: "Wedding venue",
    categoryLabelAz: "Şadlıq sarayı",
    categoryLabelRu: "Банкетный дворец",
    lat: 40.341,
    lng: 49.805,
    mapX: 39,
    mapY: 69,
    distanceKm: 5.0,
    catering: "In-house menu",
    parkingWifi: "Included",
    outdoorCeremony: "On request",
    address: "Badamdar shossesi 36, Badamdar, Baku",
    description:
      "Grand architectural ballroom with soaring gilded arches, crystal chandeliers, and bespoke wedding dining for up to 600 guests.",
    halls: [
      {
        id: id(101),
        name: "Grand Imperial Hall",
        capacity: 600,
        photos: [VENUE_PHOTOS.buta, VENUE_PHOTOS.fairmont, VENUE_PHOTOS.shirvanshah],
      },
      {
        id: id(102),
        name: "Chamber Salon",
        capacity: 180,
        photos: [VENUE_PHOTOS.fairmont, VENUE_PHOTOS.buta],
      },
    ],
  },
  [id(2)]: {
    id: id(2),
    badge: "Outdoor elegance",
    badgeAz: "Açıq hava zərifliyi",
    badgeRu: "Садовая элегантность",
    displayCategory: "GARDEN",
    categoryLabelEn: "Garden & outdoor",
    categoryLabelAz: "Bağ və açıq məkan",
    categoryLabelRu: "Сад и открытая площадка",
    lat: 40.491,
    lng: 50.141,
    mapX: 69,
    mapY: 42,
    distanceKm: 28.4,
    catering: "In-house menu",
    parkingWifi: "Included",
    outdoorCeremony: "Included",
    address: "Mardakan Gardens Avenue 14, Mardakan, Baku",
    description:
      "Sun-dappled limestone courtyard beneath ancient olive trees and warm festoon lighting, tailored for open-air receptions.",
    halls: [
      {
        id: id(201),
        name: "Olive Courtyard",
        capacity: 250,
        photos: [VENUE_PHOTOS.shirvanshah, VENUE_PHOTOS.seabreeze, VENUE_PHOTOS.buta],
      },
    ],
  },
  [id(3)]: {
    id: id(3),
    badge: "Premium experience",
    badgeAz: "Premium təcrübə",
    badgeRu: "Премиум-уровень",
    displayCategory: "HOTEL",
    categoryLabelEn: "Hotel & ballroom",
    categoryLabelAz: "Otel və banket zalı",
    categoryLabelRu: "Отель и бальный зал",
    lat: 40.359,
    lng: 49.826,
    mapX: 43,
    mapY: 64,
    distanceKm: 3.0,
    catering: "In-house menu",
    parkingWifi: "Included",
    outdoorCeremony: "On request",
    address: "1A Mehdi Huseyn Street, Yasamal, Baku",
    description:
      "Panoramic five-star ballroom overlooking Baku Bay and the Flame Towers, combining five-star culinary artistry with effortless service.",
    halls: [
      {
        id: id(301),
        name: "Nizami Grand Ballroom",
        capacity: 400,
        photos: [VENUE_PHOTOS.fairmont, VENUE_PHOTOS.buta, VENUE_PHOTOS.caspian],
      },
    ],
  },
  [id(4)]: {
    id: id(4),
    badge: "By the sea",
    badgeAz: "Dəniz kənarında",
    badgeRu: "У берега моря",
    displayCategory: "SEASIDE",
    categoryLabelEn: "Seaside venue",
    categoryLabelAz: "Dənizkənarı məkan",
    categoryLabelRu: "Площадка у моря",
    lat: 40.579,
    lng: 50.008,
    mapX: 56,
    mapY: 22,
    distanceKm: 25.8,
    catering: "In-house menu",
    parkingWifi: "Included",
    outdoorCeremony: "Included",
    address: "Caspian Coastal Boulevard, Nardaran, Baku",
    description:
      "Breezy beachfront pavilion right on the Caspian shore with sunset ceremony arches and private coastal terrace.",
    halls: [
      {
        id: id(401),
        name: "Caspian Waterfront Pavilion",
        capacity: 350,
        photos: [VENUE_PHOTOS.seabreeze, VENUE_PHOTOS.shirvanshah, VENUE_PHOTOS.fairmont],
      },
    ],
  },
  [id(5)]: {
    id: id(5),
    badge: "Intimate gatherings",
    badgeAz: "Səmimi məclislər",
    badgeRu: "Камерные ужины",
    displayCategory: "RESTAURANT",
    categoryLabelEn: "Restaurant",
    categoryLabelAz: "Restoran",
    categoryLabelRu: "Ресторан",
    lat: 40.377,
    lng: 49.845,
    mapX: 46,
    mapY: 60,
    distanceKm: 0.6,
    catering: "In-house menu",
    parkingWifi: "Included",
    outdoorCeremony: "On request",
    address: "Nizami Street 68, Nasimi, Baku",
    description:
      "Warm candlelit fine-dining terrace in central Baku, crafted for intimate rehearsal dinners, anniversaries, and private family celebrations.",
    halls: [
      {
        id: id(501),
        name: "Candlelight Terrace",
        capacity: 80,
        photos: [VENUE_PHOTOS.nizami, VENUE_PHOTOS.caspian],
      },
    ],
  },
  [id(6)]: {
    id: id(6),
    badge: "City evenings",
    badgeAz: "Şəhər axşamları",
    badgeRu: "Городские вечера",
    displayCategory: "LOUNGE",
    categoryLabelEn: "Lounge",
    categoryLabelAz: "Lounge",
    categoryLabelRu: "Лаунж",
    lat: 40.382,
    lng: 49.878,
    mapX: 51,
    mapY: 59,
    distanceKm: 2.0,
    catering: "In-house menu",
    parkingWifi: "Included",
    outdoorCeremony: "On request",
    address: "8 November Avenue 24, Khatai, Baku",
    description:
      "Elevated rooftop lounge overlooking the illuminated Baku skyline, ideal for engagement after-parties, birthdays, and cocktail nights.",
    halls: [
      {
        id: id(601),
        name: "Skyline Rooftop",
        capacity: 100,
        photos: [VENUE_PHOTOS.caspian, VENUE_PHOTOS.nizami],
      },
    ],
  },
};

export const venues: VenueCard[] = [
  {
    id: id(1),
    name: "Buta Palace",
    category: "WEDDING_HALL",
    district: "Badamdar",
    coverUrl: VENUE_PHOTOS.buta,
    rating: 4.9,
    reviewCount: 128,
    minPerPerson: 8500,
    maxCapacity: 600,
  },
  {
    id: id(2),
    name: "Shirvanshah Garden",
    category: "WEDDING_HALL",
    district: "Mardakan",
    coverUrl: VENUE_PHOTOS.shirvanshah,
    rating: 4.8,
    reviewCount: 96,
    minPerPerson: 6500,
    maxCapacity: 250,
  },
  {
    id: id(3),
    name: "Fairmont Flame Towers",
    category: "WEDDING_HALL",
    district: "Yasamal",
    coverUrl: VENUE_PHOTOS.fairmont,
    rating: 4.9,
    reviewCount: 214,
    minPerPerson: 12000,
    maxCapacity: 400,
  },
  {
    id: id(4),
    name: "Sea Breeze Event Hall",
    category: "WEDDING_HALL",
    district: "Nardaran",
    coverUrl: VENUE_PHOTOS.seabreeze,
    rating: 4.7,
    reviewCount: 83,
    minPerPerson: 9500,
    maxCapacity: 350,
  },
  {
    id: id(5),
    name: "Nizami Terrace Restaurant",
    category: "RESTAURANT",
    district: "Nasimi",
    coverUrl: VENUE_PHOTOS.nizami,
    rating: 4.6,
    reviewCount: 42,
    minPerPerson: 4500,
    maxCapacity: 80,
  },
  {
    id: id(6),
    name: "Caspian Skyline Lounge",
    category: "LOUNGE",
    district: "Khatai",
    coverUrl: VENUE_PHOTOS.caspian,
    rating: 4.7,
    reviewCount: 57,
    minPerPerson: 5500,
    maxCapacity: 100,
  },
];

export const DEFAULT_COMPARE_IDS = [id(1), id(2), id(3)];

function toDetail(v: VenueCard): Venue {
  const meta = VENUE_META[v.id];
  return {
    id: v.id,
    name: v.name,
    category: v.category,
    district: v.district,
    address: meta?.address ?? `${v.district}, Baku`,
    description: meta?.description ?? "",
    rating: v.rating,
    reviewCount: v.reviewCount,
    halls: meta?.halls ?? [
      {
        id: id(900),
        name: "Main Hall",
        capacity: v.maxCapacity,
        photos: [v.coverUrl],
      },
    ],
  };
}

export function getMockVenues(query: VenueQuery = {}): VenuePage {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 12;
  const found = venues.filter(
    (v) =>
      (!query.category || v.category === query.category) &&
      (!query.district ||
        query.district.toLocaleLowerCase("en") === "baku, azerbaijan" ||
        query.district.toLocaleLowerCase("en") === "all" ||
        v.district.toLocaleLowerCase("az").includes(query.district.toLocaleLowerCase("az"))) &&
      (!query.guests || v.maxCapacity >= query.guests),
  );
  return {
    items: found.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: found.length,
  };
}

export function getMockVenueById(venueId: string): Venue | null {
  const venue = venues.find((v) => v.id === venueId);
  return venue ? toDetail(venue) : null;
}

type Dish = components["schemas"]["Dish"];
type Menu = components["schemas"]["Menu"];
type Selection = components["schemas"]["Selection"];
type Quote = components["schemas"]["Quote"];

const dishId = (venueIdx: number, n: number) =>
  `00000000-0000-4000-8100-${String(venueIdx * 100 + n).padStart(12, "0")}`;
const pkgId = (venueIdx: number, n: number) =>
  `00000000-0000-4000-8200-${String(venueIdx * 100 + n).padStart(12, "0")}`;

export function getMockVenueMenu(venueId: string): Menu | null {
  const idx = venues.findIndex((v) => v.id === venueId);
  if (idx === -1) return null;
  const v = venues[idx];
  const base = v.minPerPerson;
  const n = idx + 1;

  const coldStarters: Dish[] = [
    { id: dishId(n, 1), name: "Milli soyuq qəlyanaltılar və pendir çeşidi", category: "Qəlyanaltı", pricePerPerson: 900, available: true },
    { id: dishId(n, 2), name: "Paytaxt & Manqal salatı", category: "Salat", pricePerPerson: 700, available: true },
  ];
  const mains: Dish[] = [
    { id: dishId(n, 3), name: "Şah Plov (quru meyvə və şabalıd ilə)", category: "İsti yemək", pricePerPerson: 1800, available: true },
    { id: dishId(n, 4), name: "Lülə, Tikə və Antrikot kabab assortisi", category: "Kabab", pricePerPerson: 2200, available: true },
  ];
  const desserts: Dish[] = [
    { id: dishId(n, 5), name: "Mövsüm meyvələri, şirniyyat və çay dəstgahı", category: "Desert", pricePerPerson: 800, available: true },
  ];

  const birthdayDishes: Dish[] = [
    { id: dishId(n, 6), name: "Sezar salatı & Brusketta seti", category: "Qəlyanaltı", pricePerPerson: 800, available: true },
    { id: dishId(n, 7), name: "Qızardılmış qızılbalıq və tərəvəz qarniri", category: "İsti yemək", pricePerPerson: 2100, available: true },
    { id: dishId(n, 8), name: "Xüsusi tədbir tortu və şirniyyat barı", category: "Desert", pricePerPerson: 1000, available: true },
  ];

  const extras: Dish[] = [
    { id: dishId(n, 11), name: "Quzu Sac (özəl ədviyyatlarla)", category: "İsti yemək", pricePerPerson: 2400, available: true },
    { id: dishId(n, 12), name: "Nərə balığı manqalda", category: "İsti yemək", pricePerPerson: 2800, available: true },
    { id: dishId(n, 13), name: "Yunan & Ruccola burrata salatı", category: "Salat", pricePerPerson: 1100, available: true },
    { id: dishId(n, 14), name: "Şokolad fontanı və çiyələk", category: "Desert", pricePerPerson: 600, available: true },
    { id: dishId(n, 15), name: "Limitsiz qazsız/qazlı içkilər və limonad", category: "İçki", pricePerPerson: 500, available: true },
  ];

  return {
    packages: [
      {
        id: pkgId(n, 1),
        name: "Klassik Ziyafət (Standard)",
        type: "STANDARD",
        pricePerPerson: base,
        dishes: [...coldStarters, ...mains, ...desserts],
      },
      {
        id: pkgId(n, 2),
        name: "Özəl Gün & Ad Günü Seti",
        type: "BIRTHDAY",
        pricePerPerson: Math.max(2500, base - 1000),
        dishes: birthdayDishes,
      },
    ],
    extras,
  };
}

export function computeMockQuote(
  selection: Selection,
): { status: 200; quote: Quote } | { status: 404 | 422; message: string } {
  // Locate venue & hall
  let matchedVenueId: string | null = null;
  let hallCapacity = 0;

  for (const v of venues) {
    const meta = VENUE_META[v.id];
    const hall = meta?.halls.find((h) => h.id === selection.hallId);
    if (hall) {
      matchedVenueId = v.id;
      hallCapacity = hall.capacity;
      break;
    }
  }

  if (!matchedVenueId) {
    return { status: 404, message: "Seçilmiş zal tapılmadı." };
  }

  if (!Number.isInteger(selection.guests) || selection.guests < 1 || selection.guests > hallCapacity) {
    return {
      status: 422,
      message: `Qonaq sayı 1 ilə ${hallCapacity} arasında olmalıdır.`,
    };
  }

  const menu = getMockVenueMenu(matchedVenueId);
  const pkg = menu?.packages.find((p) => p.id === selection.packageId);
  if (!menu || !pkg) {
    return { status: 404, message: "Seçilmiş menyu paketi tapılmadı." };
  }

  const allDishes = new Map<string, Dish>();
  for (const d of pkg.dishes) allDishes.set(d.id, d);
  for (const d of menu.extras) allDishes.set(d.id, d);

  let perPerson = pkg.pricePerPerson;
  for (const swap of selection.swaps) {
    const removed = pkg.dishes.find((d) => d.id === swap.removeDishId);
    const added = allDishes.get(swap.addDishId);
    if (!removed || !added || !added.available) {
      return { status: 422, message: "Yemək dəyişimi düzgün deyil." };
    }
    perPerson += added.pricePerPerson - removed.pricePerPerson;
  }

  for (const extraId of new Set(selection.extraDishIds)) {
    const extra = menu.extras.find((d) => d.id === extraId && d.available);
    if (!extra) {
      return { status: 422, message: "Əlavə yemək əlçatan deyil." };
    }
    perPerson += extra.pricePerPerson;
  }

  perPerson = Math.max(0, perPerson);
  const total = perPerson * selection.guests;
  const deposit = Math.round(total * 0.2);

  return {
    status: 200,
    quote: {
      perPerson,
      total,
      deposit,
      currency: "AZN",
    },
  };
}
