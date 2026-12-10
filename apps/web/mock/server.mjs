// Yalnız development üçün saxta API. Bütün məlumat uydurmadır.
import { createServer } from "node:http";
import { filterVenues } from "./venue-filter.mjs";

const port = Number(process.env.MOCK_PORT || 4010);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const photo = "/placeholder.svg";
const venues = [
  ["Nümunə Şadlıq Sarayı", "WEDDING_HALL", "Nərimanov", 4.7, 132, 4500, 600],
  ["Nümunə Restoranı", "RESTAURANT", "Səbail", 4.5, 87, 3500, 150],
  ["Nümunə Lounge", "LOUNGE", "Yasamal", 4.2, 41, 2500, 60],
  ["Sınaq Sarayı", "WEDDING_HALL", "Xətai", 4.0, 19, 5500, 400],
].map(([name, category, district, rating, reviewCount, minPerPerson, maxCapacity], i) => ({
  id: id(i + 1), name, category, district, coverUrl: photo, rating, reviewCount, minPerPerson, maxCapacity,
}));

const unavailableDatesByVenue = new Map([
  // Bu nümunə məkan 2026-12-20 tarixində dolu hesab olunur.
  [id(2), new Set(["2026-12-20"])],
]);

const detail = (v) => ({
  id: v.id, name: v.name, category: v.category, district: v.district,
  address: `${v.district} rayonu, nümunə ünvan`, description: "Development üçün nümunə təsvir.",
  rating: v.rating, reviewCount: v.reviewCount,
  halls: [{ id: id(100 + Number(v.id.slice(-2))), name: "Əsas zal", capacity: v.maxCapacity, photos: [photo, photo, photo] }],
});

const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
};
const fail = (res, status, code, message) => send(res, status, { code, message, details: [] });

createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method !== "GET") return fail(res, 404, "NOT_MOCKED", "Bu əməliyyat hələ mock edilməyib.");

  if (url.pathname === "/api/v1/venues") {
    const q = url.searchParams;
    const page = Number(q.get("page") ?? 1);
    const pageSize = Number(q.get("pageSize") ?? 12);
    const found = filterVenues(
      venues,
      {
        category: q.get("category"),
        district: q.get("district"),
        date: q.get("date"),
        guests: q.get("guests"),
      },
      unavailableDatesByVenue,
    );
    return send(res, 200, { items: found.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: found.length });
  }
  const venue = venues.find((v) => url.pathname === `/api/v1/venues/${v.id}`);
  if (venue) return send(res, 200, detail(venue));
  return fail(res, 404, "NOT_FOUND", "Tapılmadı.");
}).listen(port, () => console.log(`Mock API: http://localhost:${port}/api/v1`));
