import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

const projectId = "demo-istag-firestore-rules";
let environment;

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8"),
      host: "127.0.0.1",
      port: 8080,
    },
  });

  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users", "partner-1"), {
      uid: "partner-1",
      name: "Partner",
      email: "partner@example.test",
      role: "PARTNER",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(db, "reservations", "booking-a"), {
      id: "booking-a", ownerId: "customer-1", venueId: "venue-a",
      venueName: "Venue A", hallId: "hall-a", date: "2027-01-15",
      guests: 4, perPerson: 5000, total: 20000, deposit: 4000,
      currency: "AZN", status: "CONFIRMED",
      createdAt: new Date(), updatedAt: new Date(),
    });
    await setDoc(doc(db, "reservations", "booking-b"), {
      id: "booking-b", ownerId: "customer-2", venueId: "venue-b",
      venueName: "Venue B", hallId: "hall-b", date: "2027-01-16",
      guests: 2, perPerson: 3000, total: 6000, deposit: 1200,
      currency: "AZN", status: "CONFIRMED",
      createdAt: new Date(), updatedAt: new Date(),
    });
  });
});

after(async () => {
  await environment?.cleanup();
});

const verified = (uid, claims = {}) => environment.authenticatedContext(uid, {
  email_verified: true,
  ...claims,
}).firestore();

test("customers can read their own reservation but not another customer's", async () => {
  const db = verified("customer-1");
  await assertSucceeds(getDoc(doc(db, "reservations", "booking-a")));
  await assertFails(getDoc(doc(db, "reservations", "booking-b")));
});

test("partners can read only reservations for their claimed venue", async () => {
  const db = verified("partner-1", { venueId: "venue-a" });
  await assertSucceeds(getDoc(doc(db, "reservations", "booking-a")));
  await assertFails(getDoc(doc(db, "reservations", "booking-b")));
});

test("admin custom claim grants privileged reservation access", async () => {
  const db = verified("admin-1", { admin: true });
  await assertSucceeds(getDoc(doc(db, "reservations", "booking-b")));
  await assertSucceeds(getDocs(collection(db, "reservations")));
});

test("customers cannot self-assign a privileged role", async () => {
  const db = verified("customer-3");
  await assertFails(setDoc(doc(db, "users", "customer-3"), {
    uid: "customer-3",
    name: "Escalation attempt",
    email: "customer3@example.test",
    role: "ADMIN",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(db, "admins", "customer-3"), {
    createdAt: serverTimestamp(),
  }));
});

test("customers cannot confirm their own reservation", async () => {
  const db = verified("customer-1");
  await assertFails(updateDoc(doc(db, "reservations", "booking-a"), {
    status: "CONFIRMED",
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(doc(db, "reservations", "booking-a"), {
    status: "CANCELLED",
    updatedAt: serverTimestamp(),
  }));
});
