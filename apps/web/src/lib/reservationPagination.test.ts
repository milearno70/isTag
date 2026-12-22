import { describe, expect, it } from "vitest";
import { decodeReservationCursor, encodeReservationCursor, reservationCursorWhere } from "./reservationPagination";

describe("reservation cursor pagination", () => {
  const cursor = { reservationDate: "2027-02-03", startsAt: "2027-02-03T18:30:00.000Z", id: "reservation-123" };

  it("round-trips a stable date/time/id cursor", () => {
    expect(decodeReservationCursor(encodeReservationCursor(cursor))).toEqual(cursor);
  });

  it("rejects malformed, incomplete and invalid-date cursors", () => {
    expect(decodeReservationCursor("not-base64-json")).toBeUndefined();
    expect(decodeReservationCursor(Buffer.from(JSON.stringify({ ...cursor, reservationDate: "2027-02-30" })).toString("base64url"))).toBeUndefined();
    expect(decodeReservationCursor(Buffer.from(JSON.stringify({ reservationDate: cursor.reservationDate })).toString("base64url"))).toBeUndefined();
    expect(decodeReservationCursor(null)).toBeNull();
  });

  it("builds strict ascending and descending tuple boundaries", () => {
    expect(reservationCursorWhere(cursor, "asc").OR).toEqual([
      { reservationDate: { gt: new Date("2027-02-03T00:00:00.000Z") } },
      { reservationDate: new Date("2027-02-03T00:00:00.000Z"), startsAt: { gt: new Date(cursor.startsAt) } },
      { reservationDate: new Date("2027-02-03T00:00:00.000Z"), startsAt: new Date(cursor.startsAt), id: { gt: cursor.id } },
    ]);
    expect(reservationCursorWhere(cursor, "desc").OR[0]).toEqual({ reservationDate: { lt: new Date("2027-02-03T00:00:00.000Z") } });
  });
});
