import type { components } from "@/lib/api/schema";

export type Reservation = components["schemas"]["Reservation"];

export type ActiveDrawer = null | "edit" | "favorites" | "notifications" | "rewards" | "settings" | "help" | "partnerAccess";

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "IS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}
