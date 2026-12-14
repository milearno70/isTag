"use client";

import type { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import type { components } from "./api/schema";
import { db } from "./firebase";
import { handleFirestoreError, OperationType } from "./firestoreErrors";
import type { VenueReview } from "./mockStore";
import type { Menu } from "./quote";
import { getRemainingSeconds } from "./reservation";

type AppUser = components["schemas"]["User"];
type Reservation = components["schemas"]["Reservation"];
type AdminVenue = components["schemas"]["AdminVenue"];
type Payment = components["schemas"]["Payment"];
type Refund = components["schemas"]["Refund"];

export const BOOTSTRAPPED_ADMIN_EMAIL = "amemmedli28@std.beu.edu.az";

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  return typeof email === "string" && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === "string" && val.length > 0) return val;
  return new Date().toISOString();
}

export interface StoredUserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  role: "CUSTOMER" | "PARTNER" | "ADMIN";
}

export async function syncFirebaseUserProfile(fbUser: FirebaseUser): Promise<AppUser> {
  const path = `users/${fbUser.uid}`;
  const ref = doc(db, "users", fbUser.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const safeName = (fbUser.displayName || fbUser.email?.split("@")[0] || "Host").trim().slice(0, 80) || "Host";
      const safeEmail = (fbUser.email || "user@istag.az").trim().slice(0, 160);
      await setDoc(ref, {
        uid: fbUser.uid,
        name: safeName,
        email: safeEmail,
        role: "CUSTOMER",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const role: AppUser["role"] = isBootstrappedAdminEmail(fbUser.email) ? "ADMIN" : "CUSTOMER";
      return {
        id: fbUser.uid,
        name: safeName,
        phone: fbUser.phoneNumber || safeEmail,
        role,
      };
    }

    const data = snap.data() as Partial<StoredUserProfile>;
    const role: AppUser["role"] = isBootstrappedAdminEmail(fbUser.email)
      ? "ADMIN"
      : data.role === "PARTNER" || data.role === "ADMIN"
        ? data.role
        : "CUSTOMER";

    return {
      id: fbUser.uid,
      name: typeof data.name === "string" && data.name.trim() ? data.name : fbUser.displayName ?? "Host",
      phone:
        typeof data.phone === "string" && data.phone.trim()
          ? data.phone
          : fbUser.phoneNumber || fbUser.email || "—",
      role,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getFirestoreUserEmail(uid: string): Promise<string | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<StoredUserProfile>;
    return typeof data.email === "string" ? data.email : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateFirestoreUserProfile(
  uid: string,
  updates: { name: string; phone?: string },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      name: updates.name.trim().slice(0, 80) || "Host",
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.phone === "string" && updates.phone.trim()) {
      payload.phone = updates.phone.trim().slice(0, 25);
    }
    await updateDoc(doc(db, "users", uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserPreferences(
  uid: string,
): Promise<{ favoriteIds: string[]; compareIds: string[] } | null> {
  const path = `userPreferences/${uid}`;
  try {
    const snap = await getDoc(doc(db, "userPreferences", uid));
    if (!snap.exists()) return null;
    const data = snap.data() as { favoriteIds?: unknown; compareIds?: unknown };
    const favoriteIds = Array.isArray(data.favoriteIds)
      ? data.favoriteIds.filter((x): x is string => typeof x === "string" && x.length <= 64).slice(0, 30)
      : [];
    const compareIds = Array.isArray(data.compareIds)
      ? data.compareIds.filter((x): x is string => typeof x === "string" && x.length <= 64).slice(0, 3)
      : [];
    return { favoriteIds, compareIds };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(
  uid: string,
  favoriteIds: string[],
  compareIds: string[],
): Promise<void> {
  const path = `userPreferences/${uid}`;
  try {
    await setDoc(doc(db, "userPreferences", uid), {
      ownerId: uid,
      favoriteIds: favoriteIds.filter((x) => typeof x === "string" && x.length <= 64).slice(0, 30),
      compareIds: compareIds.filter((x) => typeof x === "string" && x.length <= 64).slice(0, 3),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface HallBlockDoc {
  id: string;
  ownerId: string;
  venueId: string;
  hallId: string;
  date: string;
  kind: "PARTNER_BLOCK" | "BOOKING";
}

export async function listFirestoreHallBlocks(hallId: string): Promise<HallBlockDoc[]> {
  const path = "hallBlocks";
  try {
    const q = query(collection(db, "hallBlocks"), where("hallId", "==", hallId), limit(90));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as HallBlockDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listFirestoreHallBlocksByDate(date: string): Promise<HallBlockDoc[]> {
  const path = "hallBlocks";
  try {
    const q = query(collection(db, "hallBlocks"), where("date", "==", date), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as HallBlockDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFirestoreHallBlock(input: {
  ownerId: string;
  venueId: string;
  hallId: string;
  date: string;
  kind: "PARTNER_BLOCK" | "BOOKING";
}): Promise<HallBlockDoc> {
  const blockId = `${input.hallId}__${input.date}`.slice(0, 128);
  const path = `hallBlocks/${blockId}`;
  try {
    await setDoc(doc(db, "hallBlocks", blockId), {
      id: blockId,
      ownerId: input.ownerId,
      venueId: input.venueId,
      hallId: input.hallId,
      date: input.date,
      kind: input.kind,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: blockId,
      ownerId: input.ownerId,
      venueId: input.venueId,
      hallId: input.hallId,
      date: input.date,
      kind: input.kind,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteFirestoreHallBlock(hallId: string, date: string): Promise<void> {
  const blockId = `${hallId}__${date}`.slice(0, 128);
  const path = `hallBlocks/${blockId}`;
  try {
    await deleteDoc(doc(db, "hallBlocks", blockId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

interface FirestoreReservationDoc {
  id: string;
  ownerId: string;
  venueId: string;
  venueName: string;
  hallId: string;
  date: string;
  guests: number;
  perPerson: number;
  total: number;
  deposit: number;
  currency: "AZN";
  status: Reservation["status"];
  expiresAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

function mapReservationDoc(d: FirestoreReservationDoc): Reservation {
  return {
    id: d.id,
    venueId: d.venueId,
    venueName: d.venueName,
    hallId: d.hallId,
    date: d.date,
    guests: d.guests,
    quote: {
      perPerson: d.perPerson,
      total: d.total,
      deposit: d.deposit,
      currency: "AZN",
    },
    status: d.status,
    ...(d.expiresAt ? { expiresAt: d.expiresAt } : {}),
    createdAt: toIsoString(d.createdAt),
  };
}

export async function createFirestoreReservation(input: {
  ownerId: string;
  venueId: string;
  venueName: string;
  hallId: string;
  date: string;
  guests: number;
  perPerson: number;
  total: number;
  deposit: number;
}): Promise<Reservation> {
  const reservationId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const blockId = `${input.hallId}__${input.date}`.slice(0, 128);

  const blockPath = `hallBlocks/${blockId}`;
  const resPath = `reservations/${reservationId}`;
  try {
    await runTransaction(db, async (tx) => {
      const blockRef = doc(db, "hallBlocks", blockId);
      const resRef = doc(db, "reservations", reservationId);
      const existingBlock = await tx.get(blockRef);
      if (existingBlock.exists()) {
        throw new Error("HALL_DATE_TAKEN");
      }

      tx.set(resRef, {
        id: reservationId,
        ownerId: input.ownerId,
        venueId: input.venueId,
        venueName: input.venueName.slice(0, 120),
        hallId: input.hallId,
        date: input.date,
        guests: Math.round(input.guests),
        perPerson: Math.round(input.perPerson),
        total: Math.round(input.total),
        deposit: Math.round(input.deposit),
        currency: "AZN",
        status: "HELD",
        expiresAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(blockRef, {
        id: blockId,
        ownerId: input.ownerId,
        venueId: input.venueId,
        hallId: input.hallId,
        date: input.date,
        kind: "BOOKING",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "HALL_DATE_TAKEN") {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${resPath}|${blockPath}`);
  }

  return {
    id: reservationId,
    venueId: input.venueId,
    venueName: input.venueName,
    hallId: input.hallId,
    date: input.date,
    guests: Math.round(input.guests),
    quote: {
      perPerson: Math.round(input.perPerson),
      total: Math.round(input.total),
      deposit: Math.round(input.deposit),
      currency: "AZN",
    },
    status: "HELD",
    expiresAt,
    createdAt: new Date().toISOString(),
  };
}

export async function listFirestoreReservations(ownerId: string): Promise<Reservation[]> {
  const path = "reservations";
  try {
    const q = query(collection(db, "reservations"), where("ownerId", "==", ownerId), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapReservationDoc(d.data() as FirestoreReservationDoc))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getFirestoreReservation(reservationId: string): Promise<Reservation | null> {
  const path = `reservations/${reservationId}`;
  try {
    const snap = await getDoc(doc(db, "reservations", reservationId));
    if (!snap.exists()) return null;
    return mapReservationDoc(snap.data() as FirestoreReservationDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateFirestoreReservationStatus(
  reservationId: string,
  nextStatus: "CONFIRMED" | "CANCELLED" | "EXPIRED",
  releaseBlock?: { hallId: string; date: string },
): Promise<void> {
  const path = `reservations/${reservationId}`;
  try {
    await updateDoc(doc(db, "reservations", reservationId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if ((nextStatus === "CANCELLED" || nextStatus === "EXPIRED") && releaseBlock) {
    const blockId = `${releaseBlock.hallId}__${releaseBlock.date}`.slice(0, 128);
    try {
      await deleteDoc(doc(db, "hallBlocks", blockId));
    } catch {
      // Non-fatal if block already removed or owned elsewhere
    }
  }
}

interface FirestoreReviewDoc {
  id: string;
  venueId: string;
  ownerId: string;
  authorName: string;
  rating: number;
  eventType: string;
  comment: string;
  createdAt?: unknown;
}

export async function listFirestoreReviews(venueId: string): Promise<VenueReview[]> {
  const path = "reviews";
  try {
    const q = query(collection(db, "reviews"), where("venueId", "==", venueId), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data() as FirestoreReviewDoc;
        return {
          id: raw.id,
          venueId: raw.venueId,
          authorName: raw.authorName,
          rating: raw.rating,
          eventType: raw.eventType,
          comment: raw.comment,
          createdAt: toIsoString(raw.createdAt),
        } satisfies VenueReview;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFirestoreReview(input: {
  venueId: string;
  ownerId: string;
  authorName: string;
  rating: number;
  eventType: string;
  comment: string;
}): Promise<VenueReview> {
  const id = `rev_${crypto.randomUUID().slice(0, 12)}`;
  const path = `reviews/${id}`;
  const cleanAuthor = input.authorName.trim().slice(0, 80) || "Host";
  const cleanEvent = input.eventType.trim().slice(0, 80) || "Tədbir";
  const cleanComment = input.comment.trim().slice(0, 500);
  const safeRating = Math.min(5, Math.max(1, Math.round(input.rating)));

  try {
    await setDoc(doc(db, "reviews", id), {
      id,
      venueId: input.venueId,
      ownerId: input.ownerId,
      authorName: cleanAuthor,
      rating: safeRating,
      eventType: cleanEvent,
      comment: cleanComment,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      venueId: input.venueId,
      authorName: cleanAuthor,
      rating: safeRating,
      eventType: cleanEvent,
      comment: cleanComment,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface PartnerApplicationDoc {
  id: string;
  ownerId: string;
  venueName: string;
  category: "WEDDING_HALL" | "RESTAURANT" | "LOUNGE";
  contactPhone: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  commissionBps: number;
  rejectionReason?: string;
  createdAt?: unknown;
}

export async function createFirestorePartnerApplication(input: {
  ownerId: string;
  venueName: string;
  category: "WEDDING_HALL" | "RESTAURANT" | "LOUNGE";
  contactPhone: string;
}): Promise<PartnerApplicationDoc> {
  const id = `app_${crypto.randomUUID().slice(0, 12)}`;
  const path = `partnerApplications/${id}`;
  const cleanName = input.venueName.trim().slice(0, 120);
  const cleanPhone = input.contactPhone.trim().slice(0, 25);

  try {
    await setDoc(doc(db, "partnerApplications", id), {
      id,
      ownerId: input.ownerId,
      venueName: cleanName,
      category: input.category,
      contactPhone: cleanPhone,
      status: "PENDING",
      commissionBps: 800,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: input.ownerId,
      venueName: cleanName,
      category: input.category,
      contactPhone: cleanPhone,
      status: "PENDING",
      commissionBps: 800,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listFirestorePartnerApplications(
  uid: string,
  isAdmin: boolean,
): Promise<AdminVenue[]> {
  const path = "partnerApplications";
  try {
    const q = isAdmin
      ? query(collection(db, "partnerApplications"), limit(50))
      : query(collection(db, "partnerApplications"), where("ownerId", "==", uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data() as PartnerApplicationDoc;
      return {
        id: raw.id,
        name: raw.venueName,
        category: raw.category,
        status: raw.status,
        commissionBps: raw.commissionBps,
      } satisfies AdminVenue;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateFirestorePartnerApplication(
  applicationId: string,
  patch: {
    status?: "PENDING" | "APPROVED" | "REJECTED";
    commissionBps?: number;
    rejectionReason?: string;
  },
): Promise<void> {
  const path = `partnerApplications/${applicationId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.status) payload.status = patch.status;
    if (typeof patch.commissionBps === "number") payload.commissionBps = Math.round(patch.commissionBps);
    if (typeof patch.rejectionReason === "string" && patch.rejectionReason.trim()) {
      payload.rejectionReason = patch.rejectionReason.trim().slice(0, 300);
    }
    await updateDoc(doc(db, "partnerApplications", applicationId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllFirestoreReservations(): Promise<Reservation[]> {
  const path = "reservations";
  try {
    const q = query(collection(db, "reservations"), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapReservationDoc(d.data() as FirestoreReservationDoc))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getFirestoreVenueMenu(venueId: string): Promise<Menu | null> {
  const path = `venueMenus/${venueId}`;
  try {
    const snap = await getDoc(doc(db, "venueMenus", venueId));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<Menu>;
    if (!Array.isArray(data.packages) || !Array.isArray(data.extras)) return null;
    return {
      packages: data.packages,
      extras: data.extras,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveFirestoreVenueMenu(
  venueId: string,
  updatedBy: string,
  menu: Menu,
): Promise<void> {
  const path = `venueMenus/${venueId}`;
  try {
    await setDoc(doc(db, "venueMenus", venueId), {
      venueId,
      packages: menu.packages.slice(0, 30),
      extras: menu.extras.slice(0, 100),
      updatedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export type CompletePaymentResult =
  | { outcome: "CONFIRMED" | "ALREADY_CONFIRMED" | "FAILED" | "LATE_PAYMENT_REFUND_QUEUED"; paymentId: string };

export async function completeFirestorePayment(input: {
  reservationId: string;
  ownerId: string;
  outcome: "PAID" | "FAILED";
}): Promise<CompletePaymentResult> {
  const paymentId = `pay_${input.reservationId}`.slice(0, 128);
  const resPath = `reservations/${input.reservationId}`;
  const payPath = `payments/${paymentId}`;

  const resSnap = await getDoc(doc(db, "reservations", input.reservationId)).catch((err) =>
    handleFirestoreError(err, OperationType.GET, resPath),
  );
  if (!resSnap.exists()) {
    throw new Error("RESERVATION_NOT_FOUND");
  }
  const r = resSnap.data() as FirestoreReservationDoc;

  if (r.status === "CONFIRMED" || r.status === "COMPLETED") {
    return { outcome: "ALREADY_CONFIRMED", paymentId };
  }

  if (input.outcome === "FAILED") {
    const existingPay = await getDoc(doc(db, "payments", paymentId)).catch(() => null);
    if (!existingPay?.exists()) {
      await setDoc(doc(db, "payments", paymentId), {
        id: paymentId,
        ownerId: input.ownerId,
        reservationId: input.reservationId,
        amount: Math.round(r.deposit),
        status: "FAILED",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, payPath));
    }
    return { outcome: "FAILED", paymentId };
  }

  const expired = r.status === "EXPIRED" || (r.status === "HELD" && getRemainingSeconds(r.expiresAt) <= 0);
  if (expired || r.status === "CANCELLED") {
    if (r.status === "HELD") {
      await updateFirestoreReservationStatus(input.reservationId, "EXPIRED", {
        hallId: r.hallId,
        date: r.date,
      });
    }
    const existingPay = await getDoc(doc(db, "payments", paymentId)).catch(() => null);
    if (!existingPay?.exists()) {
      await setDoc(doc(db, "payments", paymentId), {
        id: paymentId,
        ownerId: input.ownerId,
        reservationId: input.reservationId,
        amount: Math.round(r.deposit),
        status: "PAID",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, payPath));
    }
    const refundId = `ref_${input.reservationId}`.slice(0, 128);
    const existingRefund = await getDoc(doc(db, "refunds", refundId)).catch(() => null);
    if (!existingRefund?.exists()) {
      await setDoc(doc(db, "refunds", refundId), {
        id: refundId,
        ownerId: input.ownerId,
        paymentId,
        amount: Math.max(1, Math.round(r.deposit)),
        status: "PENDING",
        reason: "Late payment received after 15-min hold expiry",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `refunds/${refundId}`));
    }
    return { outcome: "LATE_PAYMENT_REFUND_QUEUED", paymentId };
  }

  await updateDoc(doc(db, "reservations", input.reservationId), {
    status: "CONFIRMED",
    updatedAt: serverTimestamp(),
  }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, resPath));

  const existingPay = await getDoc(doc(db, "payments", paymentId)).catch(() => null);
  if (!existingPay?.exists()) {
    await setDoc(doc(db, "payments", paymentId), {
      id: paymentId,
      ownerId: input.ownerId,
      reservationId: input.reservationId,
      amount: Math.round(r.deposit),
      status: "PAID",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch((err) => handleFirestoreError(err, OperationType.CREATE, payPath));
  }

  return { outcome: "CONFIRMED", paymentId };
}

export interface FirestorePaymentWithOwner extends Payment {
  ownerId: string;
}

export async function listFirestorePayments(): Promise<FirestorePaymentWithOwner[]> {
  const path = "payments";
  try {
    const q = query(collection(db, "payments"), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data() as {
          id: string;
          ownerId: string;
          reservationId: string;
          amount: number;
          status: Payment["status"];
          createdAt?: unknown;
        };
        return {
          id: raw.id,
          ownerId: raw.ownerId,
          reservationId: raw.reservationId,
          amount: raw.amount,
          status: raw.status,
          createdAt: toIsoString(raw.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listFirestoreRefunds(): Promise<Refund[]> {
  const path = "refunds";
  try {
    const q = query(collection(db, "refunds"), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data() as {
          id: string;
          paymentId: string;
          amount: number;
          status: Refund["status"];
          createdAt?: unknown;
        };
        return {
          id: raw.id,
          paymentId: raw.paymentId,
          amount: raw.amount,
          status: raw.status,
          createdAt: toIsoString(raw.createdAt),
        } satisfies Refund;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFirestoreRefund(input: {
  paymentId: string;
  ownerId: string;
  amount: number;
}): Promise<void> {
  const refundId = `ref_${crypto.randomUUID().slice(0, 12)}`;
  const payPath = `payments/${input.paymentId}`;
  const refPath = `refunds/${refundId}`;
  try {
    await updateDoc(doc(db, "payments", input.paymentId), {
      status: "REFUNDED",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, payPath);
  }

  try {
    await setDoc(doc(db, "refunds", refundId), {
      id: refundId,
      ownerId: input.ownerId,
      paymentId: input.paymentId,
      amount: Math.max(1, Math.round(input.amount)),
      status: "DONE",
      reason: "Admin processed refund",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, refPath);
  }
}

export async function updateFirestoreRefundStatus(
  refundId: string,
  status: "DONE" | "FAILED",
): Promise<void> {
  const path = `refunds/${refundId}`;
  try {
    await updateDoc(doc(db, "refunds", refundId), {
      status,
      reason: status === "DONE" ? "Admin completed refund" : "Admin marked refund failed",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listFirestoreUsers(): Promise<StoredUserProfile[]> {
  const path = "users";
  try {
    const q = query(collection(db, "users"), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StoredUserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateFirestoreUserRole(
  uid: string,
  role: "CUSTOMER" | "PARTNER" | "ADMIN",
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, "users", uid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (role === "ADMIN") {
    await setDoc(doc(db, "admins", uid), {
      uid,
      grantedAt: serverTimestamp(),
    }).catch(() => {});
  } else {
    await deleteDoc(doc(db, "admins", uid)).catch(() => {});
  }
}

