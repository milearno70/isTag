import type { components, operations } from "./api/schema";

type VenueCard = components["schemas"]["VenueCard"];
type Venue = components["schemas"]["Venue"];
type VenueQuery = NonNullable<operations["listVenues"]["parameters"]["query"]>;
type VenuePage = operations["listVenues"]["responses"][200]["content"]["application/json"];

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const photo = "/placeholder.svg";

const venues: VenueCard[] = (
  [
    ["Nümunə Şadlıq Sarayı", "WEDDING_HALL", "Nərimanov", 4.7, 132, 4500, 600],
    ["Nümunə Restoranı", "RESTAURANT", "Səbail", 4.5, 87, 3500, 150],
    ["Nümunə Lounge", "LOUNGE", "Yasamal", 4.2, 41, 2500, 60],
    ["Sınaq Sarayı", "WEDDING_HALL", "Xətai", 4.0, 19, 5500, 400],
  ] as const
).map(([name, category, district, rating, reviewCount, minPerPerson, maxCapacity], i) => ({
  id: id(i + 1),
  name,
  category,
  district,
  coverUrl: photo,
  rating,
  reviewCount,
  minPerPerson,
  maxCapacity,
}));

function toDetail(v: VenueCard): Venue {
  return {
    id: v.id,
    name: v.name,
    category: v.category,
    district: v.district,
    address: `${v.district} rayonu, nümunə ünvan`,
    description: "Development üçün nümunə təsvir.",
    rating: v.rating,
    reviewCount: v.reviewCount,
    halls: [
      {
        id: id(100 + Number(v.id.slice(-2))),
        name: "Əsas zal",
        capacity: v.maxCapacity,
        photos: [photo, photo, photo],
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
      (!query.district || v.district.toLocaleLowerCase("az") === query.district.toLocaleLowerCase("az")) &&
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
