export type ReservationCursor = { reservationDate: string; startsAt: string; id: string };

const DATE_PATTERN = /^\\d{4}-\\d{2}-\\d{2}$/;

export function encodeReservationCursor(value: ReservationCursor): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodeReservationCursor(value: string | null): ReservationCursor | null | undefined {
  if (value === null) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<ReservationCursor>;
    if (typeof parsed.reservationDate !== "string" || !DATE_PATTERN.test(parsed.reservationDate) ||
        new Date(parsed.reservationDate + "T00:00:00.000Z").toISOString().slice(0, 10) !== parsed.reservationDate ||
        typeof parsed.startsAt !== "string" || Number.isNaN(Date.parse(parsed.startsAt)) ||
        typeof parsed.id !== "string" || parsed.id.length < 1 || parsed.id.length > 80) return undefined;
    return { reservationDate: parsed.reservationDate, startsAt: new Date(parsed.startsAt).toISOString(), id: parsed.id };
  } catch {
    return undefined;
  }
}

export function reservationCursorWhere(cursor: ReservationCursor, direction: "asc" | "desc") {
  const operator = direction === "asc" ? "gt" : "lt";
  const date = new Date(cursor.reservationDate + "T00:00:00.000Z");
  const startsAt = new Date(cursor.startsAt);
  return {
    OR: [
      { reservationDate: { [operator]: date } },
      { reservationDate: date, startsAt: { [operator]: startsAt } },
      { reservationDate: date, startsAt, id: { [operator]: cursor.id } },
    ],
  };
}
