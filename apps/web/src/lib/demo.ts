/** Demo sign-in hints are hidden unless explicitly enabled for local development. */
export const SHOW_DEMO_HINTS = process.env.NEXT_PUBLIC_SHOW_DEMO_HINTS === "true";
/** Seeded ratings are sample data; set to "true" only once ratings come from real reviews. */
export const RATINGS_ARE_DEMO = process.env.NEXT_PUBLIC_REAL_RATINGS !== "true";
