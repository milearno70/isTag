import type { components } from "@/lib/api/schema";

export type AdminVenue = components["schemas"]["AdminVenue"];
export type AdminVenueView = AdminVenue & { profileCompleteness?: { percent: number; completeFields: number; totalFields: number; missingFields: string[] }; coverUrl?: string | null; coverImagePendingUrl?: string | null; coverImageStatus?: "PENDING" | "APPROVED" | "REJECTED"; coverImageRejectionReason?: string | null };
export type VenueMediaAudit = { id: string; action: string; imageUrl: string; previousStatus: string; newStatus: string; reason: string | null; createdAt: string; actor: { id: string; name: string } };
export type VenueVerificationAudit = { id: string; previousStatus: string; newStatus: string; reason: string | null; createdAt: string; actor: { id: string; name: string } };
export type Payment = components["schemas"]["Payment"] & { refundableAmount?: number };
export type Refund = components["schemas"]["Refund"] & {
  provider?: string;
  providerRefundId?: string | null;
  processing?: "MANUAL_REQUIRED" | "AUTOMATIC";
};

export interface PartnerApplication {
  id: string;
  venueName: string;
  phone: string;
  status: "NEW" | "REVIEWED";
  createdAt: string;
}

export type DeliveryStatus = "PENDING" | "PROCESSING" | "DELIVERED" | "DEAD" | "CANCELLED";

export interface NotificationDelivery {
  id: string;
  channel: "SMS";
  recipient: string;
  status: DeliveryStatus;
  attempts: number;
  availableAt: string;
  lockedAt: string | null;
  deliveredAt: string | null;
  providerMessageId: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  notification: { id: string; type: string; title: string; createdAt: string };
  auditEvents: Array<{ id: string; action: string; reason: string; previousStatus: DeliveryStatus; previousAttempts: number; createdAt: string; actor: { name: string } }>;
}

export const VENUE_STATUS_BADGE: Record<AdminVenue["status"], string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800",
};

export const PAYMENT_STATUS_BADGE: Record<Payment["status"], string> = {
  PAID: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  FAILED: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800",
  REFUNDED: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
};

export const REFUND_STATUS_BADGE: Record<Refund["status"], string> = {
  DONE: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  FAILED: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800",
};

export const APPLICATION_STATUS_BADGE: Record<PartnerApplication["status"], string> = {
  NEW: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  REVIEWED: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
};

export type DangerModal =
  | { type: "APPROVE_VENUE"; venue: AdminVenue }
  | { type: "REJECT_VENUE"; venue: AdminVenue }
  | { type: "SET_COMMISSION"; venue: AdminVenue; bps: number }
  | { type: "CREATE_REFUND"; payment: Payment };
