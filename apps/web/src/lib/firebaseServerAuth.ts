import firebaseConfig from "../../../../firebase-applet-config.json";
import type { NextRequest } from "next/server";
import { getUserBySessionAsync } from "./authSession";
import { getOrCreateUserByPhone } from "./mockStore";
import { isPrismaPersistenceEnabled, prisma } from "./prisma";
import type { User } from "./mockStore";

export interface VerifiedFirebaseCaller {
  uid: string;
  email: string | null;
  phone: string | null;
  displayName: string | null;
  idToken: string;
}

export interface ServerFirestoreReservation {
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
  status: "HELD" | "CONFIRMED" | "CANCELLED" | "EXPIRED" | "COMPLETED";
  expiresAt?: string;
}

interface FirestoreField {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
}

function readString(fields: Record<string, FirestoreField>, key: string): string {
  const val = fields[key]?.stringValue;
  return typeof val === "string" ? val : "";
}

function readInt(fields: Record<string, FirestoreField>, key: string): number {
  const field = fields[key];
  if (!field) return 0;
  if (typeof field.integerValue === "string") {
    const parsed = Number.parseInt(field.integerValue, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof field.doubleValue === "number" && Number.isFinite(field.doubleValue)) {
    return Math.round(field.doubleValue);
  }
  return 0;
}

export async function verifyFirebaseBearerToken(authHeader: string | null): Promise<VerifiedFirebaseCaller | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
      cache: "no-store",
    },
  ).catch(() => null);

  if (!res || !res.ok) return null;
  const data = (await res.json().catch(() => null)) as {
    users?: Array<{ localId?: string; email?: string; phoneNumber?: string; displayName?: string }>;
  } | null;

  const account = data?.users?.[0];
  if (!account?.localId) return null;

  return {
    uid: account.localId,
    email: account.email ?? null,
    phone: account.phoneNumber ?? null,
    displayName: account.displayName ?? null,
    idToken,
  };
}

export async function getFirestoreReservationAsCaller(
  idToken: string,
  reservationId: string,
): Promise<ServerFirestoreReservation | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(reservationId)) return null;

  const projectId = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/reservations/${encodeURIComponent(reservationId)}`;

  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    cache: "no-store",
  }).catch(() => null);

  if (!res || !res.ok) return null;
  const docData = (await res.json().catch(() => null)) as {
    fields?: Record<string, FirestoreField>;
  } | null;

  const fields = docData?.fields;
  if (!fields) return null;

  const status = readString(fields, "status") as ServerFirestoreReservation["status"];
  if (!["HELD", "CONFIRMED", "CANCELLED", "EXPIRED", "COMPLETED"].includes(status)) {
    return null;
  }

  return {
    id: readString(fields, "id") || reservationId,
    ownerId: readString(fields, "ownerId"),
    venueId: readString(fields, "venueId"),
    venueName: readString(fields, "venueName"),
    hallId: readString(fields, "hallId"),
    date: readString(fields, "date"),
    guests: readInt(fields, "guests"),
    perPerson: readInt(fields, "perPerson"),
    total: readInt(fields, "total"),
    deposit: readInt(fields, "deposit"),
    status,
    expiresAt: readString(fields, "expiresAt") || undefined,
  };
}


function mapDatabaseRoleToAppRole(role: string): User["role"] {
  if (role === "SUPER_ADMIN") return "ADMIN";
  if (role === "VENUE_ADMIN" || role === "VENUE_STAFF") return "PARTNER";
  return "CUSTOMER";
}

export async function getRequestAppUser(request: NextRequest): Promise<User | null> {
  const sessionUser = await getUserBySessionAsync(request.cookies.get("session")?.value);
  if (sessionUser) {
    // PostgreSQL is the authorization source of truth; Redis sessions may outlive role changes.
    if (!isPrismaPersistenceEnabled()) return sessionUser;
    const databaseUser = await prisma.user.findUnique({
      where: { phone: sessionUser.phone },
      select: { id: true, phone: true, name: true, role: true },
    });
    if (!databaseUser) return null;
    return { id: databaseUser.id, phone: databaseUser.phone, name: databaseUser.name, role: mapDatabaseRoleToAppRole(databaseUser.role) };
  }
  const firebaseCaller = await verifyFirebaseBearerToken(request.headers.get("authorization"));
  if (!firebaseCaller?.phone) return null;
  if (isPrismaPersistenceEnabled()) {
    const databaseUser = await prisma.user.findUnique({
      where: { phone: firebaseCaller.phone },
      select: { id: true, phone: true, name: true, role: true },
    });
    if (!databaseUser) return { id: firebaseCaller.uid, phone: firebaseCaller.phone, name: firebaseCaller.displayName ?? "Host", role: "CUSTOMER" };
    return { id: databaseUser.id, phone: databaseUser.phone, name: databaseUser.name, role: mapDatabaseRoleToAppRole(databaseUser.role) };
  }
  return getOrCreateUserByPhone(firebaseCaller.phone);
}
