import crypto from "node:crypto";
import type { components, operations } from "./api/schema";
import { todayInBaku } from "./format";
import { getMockVenueById, getMockVenueMenu, getMockVenues, venues, VENUE_META } from "./mockData";
import { isValidAzPhone, isValidOtpCode } from "./reservation";
import { hashOtpValue, verifyHashedOtp } from "./smsGateway";

type VenueQuery = NonNullable<operations["listVenues"]["parameters"]["query"]>;
type VenuePage = operations["listVenues"]["responses"][200]["content"]["application/json"];

export interface VenueReview {
  id: string;
  venueId: string;
  authorName: string;
  rating: number;
  comment: string;
  eventType: string;
  createdAt: string;
}

export type User = components["schemas"]["User"];
export type Reservation = components["schemas"]["Reservation"];
export type Availability = components["schemas"]["Availability"];
export type Selection = components["schemas"]["Selection"];
export type Venue = components["schemas"]["Venue"];
export type Menu = components["schemas"]["Menu"];
export type Dish = components["schemas"]["Dish"];
export type MenuPackage = components["schemas"]["MenuPackage"];
export type Block = components["schemas"]["Block"];
export type Quote = components["schemas"]["Quote"];
export type AdminVenue = components["schemas"]["AdminVenue"];
export type Payment = components["schemas"]["Payment"];
export type Refund = components["schemas"]["Refund"];

interface OtpChallenge {
  codeHash: string;
  externalVerify?: boolean;
  expiresAt: number;
  resendAllowedAt: number;
  attempts: number;
}

interface StoredReservation extends Reservation {
  userId: string;
  idempotencyKey?: string;
}

interface MockStore {
  usersByPhone: Map<string, User>;
  sessions: Map<string, string>; // token -> userId
  otps: Map<string, OtpChallenge>;
  reservations: Map<string, StoredReservation>;
  idempotencyIndex: Map<string, string>; // `${userId}:${key}` -> reservationId
  blocks: Block[];
  partnerVenueIds: Map<string, string[]>; // partnerUserId -> venueIds[]
  menus: Map<string, Menu>; // venueId -> mutable Menu
  adminVenues: AdminVenue[];
  rejectionReasons: Map<string, string>; // venueId -> reason
  payments: Payment[];
  refunds: Refund[];
  reviews: Map<string, VenueReview[]>; // venueId -> reviews
}

const g = globalThis as unknown as { __istagStore?: MockStore };

function cloneMenu(menu: Menu): Menu {
  return {
    packages: menu.packages.map((p) => ({
      ...p,
      dishes: p.dishes.map((d) => ({ ...d })),
    })),
    extras: menu.extras.map((d) => ({ ...d })),
  };
}

function createInitialStore(): MockStore {
  const demoCustomer: User = {
    id: "00000000-0000-4000-9000-000000000001",
    phone: "+994501234567",
    name: "Əli Məmmədov",
    role: "CUSTOMER",
  };
  const demoPartner: User = {
    id: "00000000-0000-4000-9000-000000000002",
    phone: "+994502223344",
    name: "Buta Palace (Partnyor)",
    role: "PARTNER",
  };
  const demoAdmin: User = {
    id: "00000000-0000-4000-9000-000000000003",
    phone: "+994509990000",
    name: "İS-TAG Admin",
    role: "ADMIN",
  };

  const now = Date.now();
  const initialReservations = new Map<string, StoredReservation>([
    [
      "00000000-0000-4000-9200-000000000001",
      {
        id: "00000000-0000-4000-9200-000000000001",
        userId: demoCustomer.id,
        venueId: "00000000-0000-4000-8000-000000000001",
        venueName: "Buta Palace",
        hallId: "00000000-0000-4000-8000-000000000101",
        date: "2026-12-20",
        guests: 220,
        quote: {
          perPerson: 8500,
          total: 1870000,
          deposit: 374000,
          currency: "AZN",
        },
        status: "CONFIRMED",
        createdAt: new Date(now - 3600 * 1000).toISOString(),
      },
    ],
    [
      "00000000-0000-4000-9200-000000000002",
      {
        id: "00000000-0000-4000-9200-000000000002",
        userId: demoCustomer.id,
        venueId: "00000000-0000-4000-8000-000000000002",
        venueName: "Shirvanshah Garden",
        hallId: "00000000-0000-4000-8000-000000000201",
        date: "2026-12-22",
        guests: 140,
        quote: {
          perPerson: 6500,
          total: 910000,
          deposit: 182000,
          currency: "AZN",
        },
        status: "HELD",
        expiresAt: new Date(now + 15 * 60 * 1000).toISOString(),
        createdAt: new Date(now - 60 * 1000).toISOString(),
      },
    ],
  ]);

  return {
    usersByPhone: new Map([
      [demoCustomer.phone, demoCustomer],
      [demoPartner.phone, demoPartner],
      [demoAdmin.phone, demoAdmin],
    ]),
    sessions: new Map(),
    otps: new Map(),
    reservations: initialReservations,
    idempotencyIndex: new Map(),
    blocks: [
      {
        id: "00000000-0000-4000-9100-000000000001",
        hallId: "00000000-0000-4000-8000-000000000101",
        date: "2026-12-25",
      },
    ],
    partnerVenueIds: new Map([
      [
        demoPartner.id,
        [
          "00000000-0000-4000-8000-000000000001",
          "00000000-0000-4000-8000-000000000002",
        ],
      ],
    ]),
    menus: new Map(),
    adminVenues: [
      ...venues.map((v, idx) => ({
        id: v.id,
        name: v.name,
        category: v.category,
        status: "APPROVED" as const,
        commissionBps: idx % 2 === 0 ? 800 : 1000,
      })),
      {
        id: "00000000-0000-4000-8000-000000000007",
        name: "Boulevard Grand Hall",
        category: "WEDDING_HALL",
        status: "PENDING",
        commissionBps: 800,
      },
      {
        id: "00000000-0000-4000-8000-000000000008",
        name: "Xəzər Sahil Restoranı",
        category: "RESTAURANT",
        status: "PENDING",
        commissionBps: 1000,
      },
      {
        id: "00000000-0000-4000-8000-000000000009",
        name: "Köhnə Şəhər Lounge",
        category: "LOUNGE",
        status: "REJECTED",
        commissionBps: 1200,
      },
    ],
    rejectionReasons: new Map([
      ["00000000-0000-4000-8000-000000000009", "Sənədlərdə VÖEN məlumatı natamamdır."],
    ]),
    payments: [
      {
        id: "00000000-0000-4000-9300-000000000001",
        reservationId: "00000000-0000-4000-9200-000000000001",
        amount: 374000,
        status: "PAID",
        createdAt: new Date(now - 3500 * 1000).toISOString(),
      },
      {
        id: "00000000-0000-4000-9300-000000000002",
        reservationId: "00000000-0000-4000-9200-000000000002",
        amount: 182000,
        status: "PENDING",
        createdAt: new Date(now - 50 * 1000).toISOString(),
      },
      {
        id: "00000000-0000-4000-9300-000000000003",
        reservationId: "00000000-0000-4000-9200-000000000091",
        amount: 420000,
        status: "PAID",
        createdAt: new Date(now - 86400 * 1000 * 2).toISOString(),
      },
      {
        id: "00000000-0000-4000-9300-000000000004",
        reservationId: "00000000-0000-4000-9200-000000000092",
        amount: 215000,
        status: "REFUNDED",
        createdAt: new Date(now - 86400 * 1000 * 4).toISOString(),
      },
      {
        id: "00000000-0000-4000-9300-000000000005",
        reservationId: "00000000-0000-4000-9200-000000000093",
        amount: 145000,
        status: "FAILED",
        createdAt: new Date(now - 86400 * 1000 * 5).toISOString(),
      },
    ],
    refunds: [
      {
        id: "00000000-0000-4000-9400-000000000001",
        paymentId: "00000000-0000-4000-9300-000000000004",
        amount: 215000,
        status: "DONE",
        createdAt: new Date(now - 86400 * 1000 * 3).toISOString(),
      },
    ],
    reviews: new Map<string, VenueReview[]>([
      [
        "00000000-0000-4000-8000-000000000001",
        [
          {
            id: "rev-1",
            venueId: "00000000-0000-4000-8000-000000000001",
            authorName: "Nigar & Kamran",
            rating: 5,
            eventType: "Toy mərasimi · 350 qonaq",
            comment: "Zalın akustikası, işıqlandırması və Şah Plovun təqdimatı möhtəşəm idi. Qonaqların hamısı çox razı qaldı.",
            createdAt: "2026-11-18T18:30:00.000Z",
          },
          {
            id: "rev-2",
            venueId: "00000000-0000-4000-8000-000000000001",
            authorName: "Rəşad Əliyev",
            rating: 5,
            eventType: "Nişan · 160 qonaq",
            comment: "Chamber Salon ailəvi tədbirimiz üçün ideal ölçüdə idi. Menyu kalkulyatorundakı qiymətlə yekun hesab tam üst-üstə düşdü.",
            createdAt: "2026-10-29T14:15:00.000Z",
          },
        ],
      ],
      [
        "00000000-0000-4000-8000-000000000002",
        [
          {
            id: "rev-3",
            venueId: "00000000-0000-4000-8000-000000000002",
            authorName: "Səbinə Həsənova",
            rating: 5,
            eventType: "Açıq hava toyu · 180 qonaq",
            comment: "Zeytun ağacları altındakı axşam işıqlandırması nağıl kimi idi. Açıq mərasim sahəsi də xüsusi gözəllik qatdı.",
            createdAt: "2026-10-12T19:00:00.000Z",
          },
        ],
      ],
      [
        "00000000-0000-4000-8000-000000000003",
        [
          {
            id: "rev-4",
            venueId: "00000000-0000-4000-8000-000000000003",
            authorName: "Tural Məmmədli",
            rating: 5,
            eventType: "Korporativ qala · 280 qonaq",
            comment: "Bakı buxtasına açılan panorama və 5 ulduzlu xidmət səviyyəsi qonaqlarımızı heyran etdi.",
            createdAt: "2026-11-05T20:10:00.000Z",
          },
        ],
      ],
    ]),
  };
}

export function getStore(): MockStore {
  if (!g.__istagStore) {
    g.__istagStore = createInitialStore();
  }
  return g.__istagStore;
}

const RUNTIME_WEBHOOK_FALLBACK = crypto.randomBytes(32).toString("hex");
export const DEMO_OTP_CODE = "123456";
export const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET?.trim() || RUNTIME_WEBHOOK_FALLBACK;

export function getWebhookSecret(): string {
  return process.env.PAYMENT_WEBHOOK_SECRET?.trim() || WEBHOOK_SECRET;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function checkOtpRequestAllowed(phone: string):
  | { ok: true }
  | { ok: false; status: 400 | 429; code: string; message: string } {
  if (!isValidAzPhone(phone)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PHONE",
      message: "Telefon nömrəsi +994XXXXXXXXX formatında olmalıdır.",
    };
  }
  const store = getStore();
  const now = Date.now();
  const existing = store.otps.get(phone);
  if (existing && now < existing.resendAllowedAt) {
    const wait = Math.ceil((existing.resendAllowedAt - now) / 1000);
    return {
      ok: false,
      status: 429,
      code: "TOO_MANY_REQUESTS",
      message: `Yeni kod üçün ${wait} saniyə gözləyin.`,
    };
  }
  return { ok: true };
}

export function requestOtpCode(
  phone: string,
  options?: { customCodeHash?: string; externalVerify?: boolean },
):
  | { status: 202; resendAfterSeconds: number }
  | { status: 400 | 429; code: string; message: string } {
  const check = checkOtpRequestAllowed(phone);
  if (!check.ok) {
    return {
      status: check.status,
      code: check.code,
      message: check.message,
    };
  }

  const now = Date.now();
  const codeHash = options?.customCodeHash ?? hashOtpValue(phone, DEMO_OTP_CODE);
  getStore().otps.set(phone, {
    codeHash,
    externalVerify: options?.externalVerify,
    expiresAt: now + 5 * 60 * 1000,
    resendAllowedAt: now + 60 * 1000,
    attempts: 0,
  });

  return { status: 202, resendAfterSeconds: 60 };
}

export function getActiveOtpChallenge(phone: string): {
  status: 200;
  externalVerify: boolean;
} | { status: 400 | 429; code: string; message: string } {
  if (!isValidAzPhone(phone)) {
    return {
      status: 400,
      code: "INVALID_INPUT",
      message: "Telefon və ya 6 rəqəmli kod formatı yanlışdır.",
    };
  }
  const store = getStore();
  const challenge = store.otps.get(phone);
  if (!challenge) {
    return {
      status: 400,
      code: "OTP_NOT_FOUND",
      message: "Bu nömrə üçün aktiv OTP sorğusu yoxdur. Yenidən kod göndərin.",
    };
  }
  if (Date.now() > challenge.expiresAt) {
    store.otps.delete(phone);
    return {
      status: 400,
      code: "OTP_EXPIRED",
      message: "Kodun vaxtı bitib. Zəhmət olmasa yeni kod göndərin.",
    };
  }
  if (challenge.attempts >= 5) {
    return {
      status: 429,
      code: "TOO_MANY_ATTEMPTS",
      message: "Çox sayda yanlış cəhd. Yeni kod istəyin.",
    };
  }
  return { status: 200, externalVerify: Boolean(challenge.externalVerify) };
}

export function verifyOtpCode(
  phone: string,
  code: string,
  options?: { externalVerified?: boolean },
):
  | { status: 200; user: User; sessionToken: string }
  | { status: 400 | 429; code: string; message: string } {
  if (!isValidAzPhone(phone) || !isValidOtpCode(code)) {
    return {
      status: 400,
      code: "INVALID_INPUT",
      message: "Telefon və ya 6 rəqəmli kod formatı yanlışdır.",
    };
  }

  const store = getStore();
  const challenge = store.otps.get(phone);
  if (!challenge) {
    return {
      status: 400,
      code: "OTP_NOT_FOUND",
      message: "Bu nömrə üçün aktiv OTP sorğusu yoxdur. Yenidən kod göndərin.",
    };
  }

  if (Date.now() > challenge.expiresAt) {
    store.otps.delete(phone);
    return {
      status: 400,
      code: "OTP_EXPIRED",
      message: "Kodun vaxtı bitib. Zəhmət olmasa yeni kod göndərin.",
    };
  }

  if (challenge.attempts >= 5) {
    return {
      status: 429,
      code: "TOO_MANY_ATTEMPTS",
      message: "Çox sayda yanlış cəhd. Yeni kod istəyin.",
    };
  }

  const matched = challenge.externalVerify
    ? Boolean(options?.externalVerified)
    : verifyHashedOtp(phone, code, challenge.codeHash);

  if (!matched) {
    challenge.attempts += 1;
    return {
      status: 400,
      code: "INVALID_OTP",
      message: `Kod yanlışdır (${5 - challenge.attempts} cəhd qalıb).`,
    };
  }

  store.otps.delete(phone);

  let user = store.usersByPhone.get(phone);
  if (!user) {
    user = {
      id: crypto.randomUUID(),
      phone,
      name: `Host ${phone.slice(-4)}`,
      role: "CUSTOMER",
    };
    store.usersByPhone.set(phone, user);
  }

  const sessionToken = crypto.randomUUID();
  store.sessions.set(sessionToken, user.id);

  return { status: 200, user, sessionToken };
}

export function getUserBySession(sessionToken: string | undefined): User | null {
  if (!sessionToken) return null;
  const store = getStore();
  const userId = store.sessions.get(sessionToken);
  if (!userId) return null;
  for (const user of store.usersByPhone.values()) {
    if (user.id === userId) return user;
  }
  return null;
}

export function destroySession(sessionToken: string | undefined) {
  if (!sessionToken) return;
  getStore().sessions.delete(sessionToken);
}

export function updateUserName(userId: string, name: string): User | null {
  const cleaned = name.trim();
  if (!cleaned) return null;
  const store = getStore();
  for (const user of store.usersByPhone.values()) {
    if (user.id === userId) {
      user.name = cleaned.slice(0, 80);
      return { ...user };
    }
  }
  return null;
}

export function isHallFreeOnDate(hallId: string, date: string): boolean {
  refreshExpiredReservations();
  const store = getStore();
  if (store.blocks.some((b) => b.hallId === hallId && b.date === date)) {
    return false;
  }
  for (const r of store.reservations.values()) {
    if (
      r.hallId === hallId &&
      r.date === date &&
      (r.status === "HELD" || r.status === "CONFIRMED" || r.status === "COMPLETED")
    ) {
      return false;
    }
  }
  return true;
}

export function queryCatalogVenues(query: VenueQuery = {}): VenuePage {
  if (!query.date) {
    return getMockVenues(query);
  }
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 12;
  const minGuests = query.guests ?? 1;
  const allMatching = getMockVenues({ ...query, page: 1, pageSize: 100 }).items;
  const availableOnDate = allMatching.filter((v) => {
    const halls = VENUE_META[v.id]?.halls ?? [];
    return halls.some((h) => h.capacity >= minGuests && isHallFreeOnDate(h.id, query.date!));
  });
  return {
    items: availableOnDate.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total: availableOnDate.length,
  };
}

/** Reconcile expired HELD reservations automatically. */
export function refreshExpiredReservations() {
  const store = getStore();
  const now = Date.now();
  for (const r of store.reservations.values()) {
    if (r.status === "HELD" && r.expiresAt && now > Date.parse(r.expiresAt)) {
      r.status = "EXPIRED";
    }
  }
}

export function getHallAvailabilityRange(hallId: string, from: string, to: string): Availability[] | null {
  refreshExpiredReservations();
  let hallExists = false;
  for (const v of venues) {
    if (VENUE_META[v.id]?.halls.some((h) => h.id === hallId)) {
      hallExists = true;
      break;
    }
  }
  if (!hallExists) return null;

  const store = getStore();
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }

  const result: Availability[] = [];
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 90) {
    guard += 1;
    const dateStr = cursor.toISOString().slice(0, 10);
    let status: Availability["status"] = "FREE";

    if (store.blocks.some((b) => b.hallId === hallId && b.date === dateStr)) {
      status = "BLOCKED";
    } else {
      for (const r of store.reservations.values()) {
        if (r.hallId === hallId && r.date === dateStr) {
          if (r.status === "CONFIRMED" || r.status === "COMPLETED") {
            status = "BOOKED";
            break;
          }
          if (r.status === "HELD") {
            status = "HELD";
          }
        }
      }
    }

    result.push({ date: dateStr, status });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

export function createUserReservation(
  user: User,
  idempotencyKey: string,
  date: string,
  selection: Selection,
):
  | { status: 201; reservation: Reservation }
  | { status: 400 | 404 | 409 | 422; code: string; message: string } {
  refreshExpiredReservations();
  const store = getStore();

  const idemComposite = `${user.id}:${idempotencyKey}`;
  const existingId = store.idempotencyIndex.get(idemComposite);
  if (existingId) {
    const existing = store.reservations.get(existingId);
    if (existing) {
      return { status: 201, reservation: stripInternal(existing) };
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayInBaku()) {
    return {
      status: 400,
      code: "INVALID_DATE",
      message: "Keçmiş tarix üçün rezervasiya yaratmaq olmaz. Zəhmət olmasa gələcək tarix seçin.",
    };
  }

  // Locate venue for hallId
  let matchedVenue: (typeof venues)[number] | null = null;
  for (const v of venues) {
    if (VENUE_META[v.id]?.halls.some((h) => h.id === selection.hallId)) {
      matchedVenue = v;
      break;
    }
  }
  if (!matchedVenue) {
    return { status: 404, code: "NOT_FOUND", message: "Seçilmiş zal tapılmadı." };
  }

  // Check date conflict (BLOCKED, HELD, CONFIRMED)
  if (store.blocks.some((b) => b.hallId === selection.hallId && b.date === date)) {
    return {
      status: 409,
      code: "DATE_UNAVAILABLE",
      message: "Seçilmiş tarix tərəfdaş tərəfindən bağlanıb.",
    };
  }
  for (const r of store.reservations.values()) {
    if (
      r.hallId === selection.hallId &&
      r.date === date &&
      (r.status === "HELD" || r.status === "CONFIRMED" || r.status === "COMPLETED")
    ) {
      return {
        status: 409,
        code: "DATE_CONFLICT",
        message: "Bu zal və tarix artıq tutulub. Zəhmət olmasa başqa tarix seçin.",
      };
    }
  }

  // Compute server-authoritative quote from mutable store menu
  const quoteRes = computeStoreQuote(selection);
  if (quoteRes.status !== 200) {
    return {
      status: quoteRes.status,
      code: quoteRes.status === 404 ? "NOT_FOUND" : "UNPROCESSABLE",
      message: quoteRes.message,
    };
  }

  const now = Date.now();
  const reservation: StoredReservation = {
    id: crypto.randomUUID(),
    userId: user.id,
    venueId: matchedVenue.id,
    venueName: matchedVenue.name,
    hallId: selection.hallId,
    date,
    guests: selection.guests,
    quote: quoteRes.quote,
    status: "HELD",
    expiresAt: new Date(now + 15 * 60 * 1000).toISOString(),
    createdAt: new Date(now).toISOString(),
    idempotencyKey,
  };

  store.reservations.set(reservation.id, reservation);
  store.idempotencyIndex.set(idemComposite, reservation.id);

  return { status: 201, reservation: stripInternal(reservation) };
}

export function listUserReservations(userId: string, scope: "active" | "past"): Reservation[] {
  refreshExpiredReservations();
  const store = getStore();
  const list: Reservation[] = [];
  for (const r of store.reservations.values()) {
    if (r.userId !== userId) continue;
    const isActive = r.status === "HELD" || r.status === "CONFIRMED";
    if ((scope === "active" && isActive) || (scope === "past" && !isActive)) {
      list.push(stripInternal(r));
    }
  }
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getUserReservation(
  userId: string,
  reservationId: string,
): { status: 200; reservation: Reservation } | { status: 403 | 404; message: string } {
  refreshExpiredReservations();
  const r = getStore().reservations.get(reservationId);
  if (!r) return { status: 404, message: "Rezervasiya tapılmadı." };
  if (r.userId !== userId) return { status: 403, message: "Bu rezervasiyaya giriş icazəniz yoxdur." };
  return { status: 200, reservation: stripInternal(r) };
}

export function cancelUserReservation(
  userId: string,
  reservationId: string,
): { status: 200; reservation: Reservation } | { status: 403 | 404 | 409; message: string } {
  refreshExpiredReservations();
  const r = getStore().reservations.get(reservationId);
  if (!r) return { status: 404, message: "Rezervasiya tapılmadı." };
  if (r.userId !== userId) return { status: 403, message: "Bu rezervasiyaya giriş icazəniz yoxdur." };
  if (r.status === "CANCELLED" || r.status === "EXPIRED" || r.status === "COMPLETED") {
    return { status: 409, message: "Bu rezervasiya artıq ləğv edilə bilməz." };
  }
  r.status = "CANCELLED";
  return { status: 200, reservation: stripInternal(r) };
}

export function startReservationDeposit(
  userId: string,
  reservationId: string,
): { status: 200; paymentUrl: string } | { status: 403 | 404 | 409 | 410; message: string } {
  refreshExpiredReservations();
  const r = getStore().reservations.get(reservationId);
  if (!r) return { status: 404, message: "Rezervasiya tapılmadı." };
  if (r.userId !== userId) return { status: 403, message: "Bu rezervasiyaya giriş icazəniz yoxdur." };
  if (r.status === "EXPIRED") {
    return { status: 410, message: "15 dəqiqəlik hold müddəti bitib. Yenidən bron yaradın." };
  }
  if (r.status !== "HELD") {
    return { status: 409, message: "Yalnız gözləmədə olan bronlar üçün beh ödənilə bilər." };
  }
  return { status: 200, paymentUrl: `/payment/${r.id}` };
}

export function applyPaymentWebhook(
  signature: string | null,
  reservationId: string,
  outcome: "PAID" | "FAILED",
): { status: 204 } | { status: 400 | 401 | 404; message: string } {
  const expectedSecret = getWebhookSecret();
  if (!signature || !timingSafeStringEqual(signature, expectedSecret)) {
    return { status: 401, message: "Yanlış webhook imzası." };
  }
  refreshExpiredReservations();
  const store = getStore();
  const r = store.reservations.get(reservationId);
  if (!r) return { status: 404, message: "Rezervasiya tapılmadı." };

  if (outcome === "PAID" && r.status === "HELD") {
    r.status = "CONFIRMED";
    const alreadyPaid = store.payments.some((p) => p.reservationId === r.id && p.status === "PAID");
    if (!alreadyPaid) {
      store.payments.unshift({
        id: crypto.randomUUID(),
        reservationId: r.id,
        amount: r.quote.deposit,
        status: "PAID",
        createdAt: new Date().toISOString(),
      });
    }
  } else if (outcome === "PAID" && r.status === "EXPIRED") {
    const paymentId = `pay_${r.id}`;
    const existingPaid = store.payments.find((p) => p.id === paymentId || (p.reservationId === r.id && p.status === "PAID"));
    if (!existingPaid) {
      store.payments.unshift({
        id: paymentId,
        reservationId: r.id,
        amount: r.quote.deposit,
        status: "PAID",
        createdAt: new Date().toISOString(),
      });
    }
    const alreadyRefunded = store.refunds.some((ref) => ref.paymentId === (existingPaid?.id ?? paymentId));
    if (!alreadyRefunded) {
      store.refunds.unshift({
        id: crypto.randomUUID(),
        paymentId: existingPaid?.id ?? paymentId,
        amount: r.quote.deposit,
        status: "PENDING",
        createdAt: new Date().toISOString(),
      });
    }
  } else if (outcome === "FAILED" && r.status === "HELD") {
    store.payments.unshift({
      id: crypto.randomUUID(),
      reservationId: r.id,
      amount: r.quote.deposit,
      status: "FAILED",
      createdAt: new Date().toISOString(),
    });
  }
  return { status: 204 };
}

function stripInternal(r: StoredReservation): Reservation {
  const { userId: _u, idempotencyKey: _k, ...pub } = r;
  void _u;
  void _k;
  return pub;
}

// --- Mutable Menu & Store Quote Helpers ---

function ensureStoreMenu(venueId: string): Menu | null {
  const store = getStore();
  const existing = store.menus.get(venueId);
  if (existing) return existing;
  const seed = getMockVenueMenu(venueId);
  if (!seed) return null;
  const cloned = cloneMenu(seed);
  store.menus.set(venueId, cloned);
  return cloned;
}

export function getVenueMenuFromStore(venueId: string): Menu | null {
  const menu = ensureStoreMenu(venueId);
  return menu ? cloneMenu(menu) : null;
}

export function computeStoreQuote(
  selection: Selection,
): { status: 200; quote: Quote } | { status: 404 | 422; message: string } {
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

  const menu = ensureStoreMenu(matchedVenueId);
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

// --- Partner Operations (fe-5-partner) ---

function getOwnedVenueIds(partnerUserId: string): string[] {
  return getStore().partnerVenueIds.get(partnerUserId) ?? [];
}

function findVenueByHallId(hallId: string): string | null {
  for (const v of venues) {
    if (VENUE_META[v.id]?.halls.some((h) => h.id === hallId)) {
      return v.id;
    }
  }
  return null;
}

export function listPartnerVenues(partnerUserId: string): Venue[] {
  const owned = new Set(getOwnedVenueIds(partnerUserId));
  const result: Venue[] = [];
  for (const v of venues) {
    if (!owned.has(v.id)) continue;
    const full = getMockVenueById(v.id);
    if (full) result.push(full);
  }
  return result;
}

export function getPartnerCalendar(
  partnerUserId: string,
  hallId: string,
  from: string,
  to: string,
): { status: 200; items: Availability[] } | { status: 403 | 404; message: string } {
  const venueId = findVenueByHallId(hallId);
  if (!venueId) return { status: 404, message: "Zal tapılmadı." };
  if (!getOwnedVenueIds(partnerUserId).includes(venueId)) {
    return { status: 403, message: "Bu zal üzərində icazəniz yoxdur." };
  }
  const items = getHallAvailabilityRange(hallId, from, to) ?? [];
  return { status: 200, items };
}

export function createPartnerBlock(
  partnerUserId: string,
  hallId: string,
  date: string,
): { status: 201; block: Block } | { status: 400 | 403 | 404 | 409; code: string; message: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { status: 400, code: "INVALID_DATE", message: "Tarix YYYY-MM-DD formatında olmalıdır." };
  }

  const venueId = findVenueByHallId(hallId);
  if (!venueId) {
    return { status: 404, code: "NOT_FOUND", message: "Zal tapılmadı." };
  }
  if (!getOwnedVenueIds(partnerUserId).includes(venueId)) {
    return { status: 403, code: "FORBIDDEN", message: "Bu zalı idarə etmək icazəniz yoxdur." };
  }

  refreshExpiredReservations();
  const store = getStore();

  if (store.blocks.some((b) => b.hallId === hallId && b.date === date)) {
    return { status: 409, code: "ALREADY_BLOCKED", message: "Bu tarix artıq oflayn dolu kimi bloklanıb." };
  }

  for (const r of store.reservations.values()) {
    if (
      r.hallId === hallId &&
      r.date === date &&
      (r.status === "HELD" || r.status === "CONFIRMED" || r.status === "COMPLETED")
    ) {
      return {
        status: 409,
        code: "DATE_RESERVED",
        message: "Bu tarixdə aktiv rezervasiya var, bloklamaq mümkün deyil.",
      };
    }
  }

  const block: Block = {
    id: crypto.randomUUID(),
    hallId,
    date,
  };
  store.blocks.push(block);
  return { status: 201, block };
}

export function deletePartnerBlock(
  partnerUserId: string,
  blockIdOrComposite: string,
): { status: 204 } | { status: 403 | 404; code: string; message: string } {
  const store = getStore();
  let idx = store.blocks.findIndex((b) => b.id === blockIdOrComposite);
  if (idx === -1 && blockIdOrComposite.includes("__")) {
    const [hallId, date] = blockIdOrComposite.split("__");
    idx = store.blocks.findIndex((b) => b.hallId === hallId && b.date === date);
  }
  if (idx === -1) {
    return { status: 404, code: "NOT_FOUND", message: "Blok tapılmadı." };
  }

  const target = store.blocks[idx];
  const venueId = findVenueByHallId(target.hallId);
  if (!venueId || !getOwnedVenueIds(partnerUserId).includes(venueId)) {
    return { status: 403, code: "FORBIDDEN", message: "Bu bloku ləğv etmək icazəniz yoxdur." };
  }

  store.blocks.splice(idx, 1);
  return { status: 204 };
}

export function getPartnerVenueMenu(
  partnerUserId: string,
  venueId: string,
): { status: 200; menu: Menu } | { status: 403 | 404; code: string; message: string } {
  const exists = venues.some((v) => v.id === venueId);
  if (!exists) return { status: 404, code: "NOT_FOUND", message: "Məkan tapılmadı." };
  if (!getOwnedVenueIds(partnerUserId).includes(venueId)) {
    return { status: 403, code: "FORBIDDEN", message: "Bu məkanın menyusuna giriş icazəniz yoxdur." };
  }
  const menu = getVenueMenuFromStore(venueId);
  if (!menu) return { status: 404, code: "NOT_FOUND", message: "Menyu tapılmadı." };
  return { status: 200, menu };
}

export function createPartnerDish(
  partnerUserId: string,
  venueId: string,
  input: { name: string; category: string; pricePerPerson: number; available: boolean },
): { status: 201; dish: Dish } | { status: 400 | 403 | 404; code: string; message: string } {
  if (!input.name.trim() || !input.category.trim() || !Number.isInteger(input.pricePerPerson) || input.pricePerPerson < 0) {
    return { status: 400, code: "BAD_REQUEST", message: "Yemək məlumatları düzgün deyil." };
  }
  const exists = venues.some((v) => v.id === venueId);
  if (!exists) return { status: 404, code: "NOT_FOUND", message: "Məkan tapılmadı." };
  if (!getOwnedVenueIds(partnerUserId).includes(venueId)) {
    return { status: 403, code: "FORBIDDEN", message: "Bu məkana yemək əlavə etmək icazəniz yoxdur." };
  }

  const menu = ensureStoreMenu(venueId);
  if (!menu) return { status: 404, code: "NOT_FOUND", message: "Menyu tapılmadı." };

  const dish: Dish = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    category: input.category.trim(),
    pricePerPerson: input.pricePerPerson,
    available: input.available,
  };
  menu.extras.push(dish);
  return { status: 201, dish: { ...dish } };
}

export function updatePartnerDish(
  partnerUserId: string,
  dishId: string,
  input: { name: string; category: string; pricePerPerson: number; available: boolean },
): { status: 200; dish: Dish } | { status: 400 | 403 | 404; code: string; message: string } {
  if (!input.name.trim() || !input.category.trim() || !Number.isInteger(input.pricePerPerson) || input.pricePerPerson < 0) {
    return { status: 400, code: "BAD_REQUEST", message: "Yemək məlumatları düzgün deyil." };
  }

  const owned = new Set(getOwnedVenueIds(partnerUserId));
  for (const v of venues) {
    const menu = ensureStoreMenu(v.id);
    if (!menu) continue;
    let foundHere = false;
    for (const d of menu.extras) {
      if (d.id === dishId) foundHere = true;
    }
    for (const p of menu.packages) {
      if (p.dishes.some((d) => d.id === dishId)) foundHere = true;
    }
    if (!foundHere) continue;

    if (!owned.has(v.id)) {
      return { status: 403, code: "FORBIDDEN", message: "Bu yeməyi redaktə etmək icazəniz yoxdur." };
    }

    let updated: Dish | null = null;
    const apply = (d: Dish) => {
      d.name = input.name.trim();
      d.category = input.category.trim();
      d.pricePerPerson = input.pricePerPerson;
      d.available = input.available;
      updated = { ...d };
    };

    for (const d of menu.extras) {
      if (d.id === dishId) apply(d);
    }
    for (const p of menu.packages) {
      for (const d of p.dishes) {
        if (d.id === dishId) apply(d);
      }
    }
    if (updated) return { status: 200, dish: updated };
  }

  return { status: 404, code: "NOT_FOUND", message: "Yemək tapılmadı." };
}

function collectVenueDishes(menu: Menu): Map<string, Dish> {
  const map = new Map<string, Dish>();
  for (const p of menu.packages) {
    for (const d of p.dishes) map.set(d.id, d);
  }
  for (const d of menu.extras) map.set(d.id, d);
  return map;
}

export function createPartnerPackage(
  partnerUserId: string,
  venueId: string,
  input: { name: string; type: "STANDARD" | "BIRTHDAY"; pricePerPerson: number; dishIds: string[] },
): { status: 201; pkg: MenuPackage } | { status: 400 | 403 | 404; code: string; message: string } {
  if (!input.name.trim() || !Number.isInteger(input.pricePerPerson) || input.pricePerPerson < 0) {
    return { status: 400, code: "BAD_REQUEST", message: "Paket məlumatları düzgün deyil." };
  }
  const exists = venues.some((v) => v.id === venueId);
  if (!exists) return { status: 404, code: "NOT_FOUND", message: "Məkan tapılmadı." };
  if (!getOwnedVenueIds(partnerUserId).includes(venueId)) {
    return { status: 403, code: "FORBIDDEN", message: "Bu məkana paket əlavə etmək icazəniz yoxdur." };
  }

  const menu = ensureStoreMenu(venueId);
  if (!menu) return { status: 404, code: "NOT_FOUND", message: "Menyu tapılmadı." };

  const allDishes = collectVenueDishes(menu);
  const dishes: Dish[] = [];
  for (const id of new Set(input.dishIds)) {
    const found = allDishes.get(id);
    if (!found) {
      return { status: 400, code: "BAD_REQUEST", message: "Paketə seçilmiş yemək bu məkanda tapılmadı." };
    }
    dishes.push({ ...found });
  }

  const pkg: MenuPackage = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    type: input.type,
    pricePerPerson: input.pricePerPerson,
    dishes,
  };
  menu.packages.push(pkg);
  return { status: 201, pkg: { ...pkg, dishes: pkg.dishes.map((d) => ({ ...d })) } };
}

export function updatePartnerPackage(
  partnerUserId: string,
  packageId: string,
  input: { name: string; type: "STANDARD" | "BIRTHDAY"; pricePerPerson: number; dishIds: string[] },
): { status: 200; pkg: MenuPackage } | { status: 400 | 403 | 404; code: string; message: string } {
  if (!input.name.trim() || !Number.isInteger(input.pricePerPerson) || input.pricePerPerson < 0) {
    return { status: 400, code: "BAD_REQUEST", message: "Paket məlumatları düzgün deyil." };
  }

  const owned = new Set(getOwnedVenueIds(partnerUserId));
  for (const v of venues) {
    const menu = ensureStoreMenu(v.id);
    if (!menu) continue;
    const pkg = menu.packages.find((p) => p.id === packageId);
    if (!pkg) continue;

    if (!owned.has(v.id)) {
      return { status: 403, code: "FORBIDDEN", message: "Bu paketi redaktə etmək icazəniz yoxdur." };
    }

    const allDishes = collectVenueDishes(menu);
    const dishes: Dish[] = [];
    for (const id of new Set(input.dishIds)) {
      const found = allDishes.get(id);
      if (!found) {
        return { status: 400, code: "BAD_REQUEST", message: "Paketə seçilmiş yemək bu məkanda tapılmadı." };
      }
      dishes.push({ ...found });
    }

    pkg.name = input.name.trim();
    pkg.type = input.type;
    pkg.pricePerPerson = input.pricePerPerson;
    pkg.dishes = dishes;

    return { status: 200, pkg: { ...pkg, dishes: pkg.dishes.map((d) => ({ ...d })) } };
  }

  return { status: 404, code: "NOT_FOUND", message: "Paket tapılmadı." };
}

export function listPartnerOrders(partnerUserId: string): Reservation[] {
  refreshExpiredReservations();
  const owned = new Set(getOwnedVenueIds(partnerUserId));
  const items: Reservation[] = [];
  for (const r of getStore().reservations.values()) {
    if (owned.has(r.venueId)) {
      items.push(stripInternal(r));
    }
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// --- Super Admin Operations (fe-6-admin) ---

export function listAdminVenues(statusFilter?: AdminVenue["status"]): AdminVenue[] {
  const all = getStore().adminVenues;
  const filtered = statusFilter ? all.filter((v) => v.status === statusFilter) : all;
  return filtered.map((v) => ({ ...v }));
}

export function verifyAdminVenue(
  venueId: string,
  decision: "APPROVE" | "REJECT",
  reason?: string,
): { status: 200; venue: AdminVenue } | { status: 400 | 404 | 409; code: string; message: string } {
  if (decision === "REJECT" && (!reason || !reason.trim())) {
    return { status: 400, code: "REASON_REQUIRED", message: "Rədd qərarı üçün səbəb yazılmalıdır." };
  }

  const store = getStore();
  const venue = store.adminVenues.find((v) => v.id === venueId);
  if (!venue) {
    return { status: 404, code: "NOT_FOUND", message: "Məkan tapılmadı." };
  }

  const nextStatus: AdminVenue["status"] = decision === "APPROVE" ? "APPROVED" : "REJECTED";
  if (venue.status === nextStatus) {
    return {
      status: 409,
      code: "ALREADY_DECIDED",
      message: `Məkan artıq "${nextStatus}" statusundadır.`,
    };
  }

  venue.status = nextStatus;
  if (decision === "REJECT" && reason) {
    store.rejectionReasons.set(venueId, reason.trim());
  } else {
    store.rejectionReasons.delete(venueId);
  }

  return { status: 200, venue: { ...venue } };
}

export function setAdminVenueCommission(
  venueId: string,
  commissionBps: number,
): { status: 200; venue: AdminVenue } | { status: 400 | 404; code: string; message: string } {
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10000) {
    return {
      status: 400,
      code: "INVALID_COMMISSION",
      message: "Komissiya 0 ilə 10000 bps (0% – 100%) arasında tam ədəd olmalıdır.",
    };
  }

  const venue = getStore().adminVenues.find((v) => v.id === venueId);
  if (!venue) {
    return { status: 404, code: "NOT_FOUND", message: "Məkan tapılmadı." };
  }

  venue.commissionBps = commissionBps;
  return { status: 200, venue: { ...venue } };
}

export function listAdminPayments(): Payment[] {
  return [...getStore().payments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function listAdminRefunds(): Refund[] {
  return [...getStore().refunds].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createAdminRefund(
  paymentId: string,
  amount: number,
): { status: 201; refund: Refund } | { status: 400 | 404 | 409 | 422; code: string; message: string } {
  if (!Number.isInteger(amount) || amount < 1) {
    return { status: 400, code: "INVALID_AMOUNT", message: "Geri ödəniş məbləği müsbət tam ədəd olmalıdır." };
  }

  const store = getStore();
  const payment = store.payments.find((p) => p.id === paymentId);
  if (!payment) {
    return { status: 404, code: "NOT_FOUND", message: "Ödəniş tapılmadı." };
  }
  if (payment.status !== "PAID") {
    return {
      status: 409,
      code: "NOT_REFUNDABLE",
      message: "Yalnız ödənilmiş (PAID) əməliyyatlar geri qaytarıla bilər.",
    };
  }
  if (amount > payment.amount) {
    return {
      status: 422,
      code: "AMOUNT_EXCEEDS_PAYMENT",
      message: "Geri ödəniş məbləği ilkin ödənişdən böyük ola bilməz.",
    };
  }

  payment.status = "REFUNDED";
  const refund: Refund = {
    id: crypto.randomUUID(),
    paymentId: payment.id,
    amount,
    status: "DONE",
    createdAt: new Date().toISOString(),
  };
  store.refunds.unshift(refund);
  return { status: 201, refund: { ...refund } };
}

// --- Partner Applications & Venue Reviews ---

export function submitPartnerApplication(input: {
  venueName: string;
  category: "WEDDING_HALL" | "RESTAURANT" | "LOUNGE";
  contactPhone: string;
}): { status: 201; venue: AdminVenue } | { status: 400; code: string; message: string } {
  const venueName = input.venueName.trim();
  const contactPhone = input.contactPhone.trim();
  if (venueName.length < 2 || contactPhone.length < 7) {
    return {
      status: 400,
      code: "INVALID_APPLICATION",
      message: "Məkan adı və əlaqə nömrəsi düzgün daxil edilməlidir.",
    };
  }

  const venue: AdminVenue = {
    id: crypto.randomUUID(),
    name: venueName.slice(0, 120),
    category: input.category,
    status: "PENDING",
    commissionBps: 800,
  };
  getStore().adminVenues.unshift(venue);
  return { status: 201, venue: { ...venue } };
}

export function listVenueReviews(venueId: string): VenueReview[] {
  return [...(getStore().reviews.get(venueId) ?? [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export function addVenueReview(
  venueId: string,
  user: User,
  input: { rating: number; eventType?: string; comment: string },
): { status: 201; review: VenueReview } | { status: 400 | 404; code: string; message: string } {
  if (!venues.some((v) => v.id === venueId)) {
    return { status: 404, code: "NOT_FOUND", message: "Məkan tapılmadı." };
  }
  const comment = input.comment.trim();
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5 || comment.length < 5) {
    return {
      status: 400,
      code: "INVALID_REVIEW",
      message: "Reytinq 1–5 arası tam ədəd, rəy isə ən azı 5 simvol olmalıdır.",
    };
  }

  const store = getStore();
  const review: VenueReview = {
    id: crypto.randomUUID(),
    venueId,
    authorName: user.name?.trim() || `Qonaq ${user.phone.slice(-4)}`,
    rating: input.rating,
    eventType: input.eventType?.trim() || "Tədbir",
    comment: comment.slice(0, 500),
    createdAt: new Date().toISOString(),
  };
  const existing = store.reviews.get(venueId) ?? [];
  store.reviews.set(venueId, [review, ...existing]);
  return { status: 201, review: { ...review } };
}
