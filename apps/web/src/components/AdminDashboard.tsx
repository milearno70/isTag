"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { components } from "@/lib/api/schema";
import { categoryLabels, formatMoney } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { useApp } from "./AppProvider";
import { SHOW_DEMO_HINTS } from "@/lib/demo";

type AdminVenue = components["schemas"]["AdminVenue"];
type AdminVenueView = AdminVenue & { profileCompleteness?: { percent: number; completeFields: number; totalFields: number; missingFields: string[] }; coverUrl?: string | null; coverImagePendingUrl?: string | null; coverImageStatus?: "PENDING" | "APPROVED" | "REJECTED"; coverImageRejectionReason?: string | null };
type VenueMediaAudit = { id: string; action: string; imageUrl: string; previousStatus: string; newStatus: string; reason: string | null; createdAt: string; actor: { id: string; name: string } };
type VenueVerificationAudit = { id: string; previousStatus: string; newStatus: string; reason: string | null; createdAt: string; actor: { id: string; name: string } };
type Payment = components["schemas"]["Payment"] & { refundableAmount?: number };
type Refund = components["schemas"]["Refund"] & {
  provider?: string;
  providerRefundId?: string | null;
  processing?: "MANUAL_REQUIRED" | "AUTOMATIC";
};

interface PartnerApplication {
  id: string;
  venueName: string;
  phone: string;
  status: "NEW" | "REVIEWED";
  createdAt: string;
}

type DeliveryStatus = "PENDING" | "PROCESSING" | "DELIVERED" | "DEAD" | "CANCELLED";

interface NotificationDelivery {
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

const VENUE_STATUS_BADGE: Record<AdminVenue["status"], string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800",
};

const PAYMENT_STATUS_BADGE: Record<Payment["status"], string> = {
  PAID: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  FAILED: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800",
  REFUNDED: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
};

const REFUND_STATUS_BADGE: Record<Refund["status"], string> = {
  DONE: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  FAILED: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800",
};

const APPLICATION_STATUS_BADGE: Record<PartnerApplication["status"], string> = {
  NEW: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800",
  REVIEWED: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800",
};

type DangerModal =
  | { type: "APPROVE_VENUE"; venue: AdminVenue }
  | { type: "REJECT_VENUE"; venue: AdminVenue }
  | { type: "SET_COMMISSION"; venue: AdminVenue; bps: number }
  | { type: "CREATE_REFUND"; payment: Payment };

export function AdminDashboard() {
  const { lang, user, authChecked, openOtpModal, logout, notify } = useApp();

  const [tab, setTab] = useState<"venues" | "payments" | "refunds" | "applications" | "deliveries">("venues");

  // Venues state
  const [venueStatus, setVenueStatus] = useState<"" | AdminVenue["status"]>("");
  const [venuePage, setVenuePage] = useState(1);
  const [venues, setVenues] = useState<AdminVenueView[]>([]);
  const [verificationAuditVenue, setVerificationAuditVenue] = useState<AdminVenueView | null>(null);
  const [verificationAuditItems, setVerificationAuditItems] = useState<VenueVerificationAudit[]>([]);
  const [verificationAuditBusy, setVerificationAuditBusy] = useState(false);
  const [verificationAuditError, setVerificationAuditError] = useState("");
  const [mediaReviewVenue, setMediaReviewVenue] = useState<AdminVenueView | null>(null);
  const [mediaReviewHistory, setMediaReviewHistory] = useState<VenueMediaAudit[]>([]);
  const [mediaReviewReason, setMediaReviewReason] = useState("");
  const [mediaReviewBusy, setMediaReviewBusy] = useState(false);
  const [mediaReviewError, setMediaReviewError] = useState("");
  const [venuesTotal, setVenuesTotal] = useState(0);
  const [commissionDrafts, setCommissionDrafts] = useState<Record<string, string>>({});

  // Payments state
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"ALL" | Payment["status"]>("ALL");
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentsTotal, setPaymentsTotal] = useState(0);

  // Refunds state
  const [refundPage, setRefundPage] = useState(1);
  const [refundStatusFilter, setRefundStatusFilter] = useState<"ALL" | Refund["status"]>("ALL");
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [refundsTotal, setRefundsTotal] = useState(0);

  // Partner Applications state
  const [applications, setApplications] = useState<PartnerApplication[]>([]);
  const [applicationsTotal, setApplicationsTotal] = useState(0);

  // SMS delivery operations
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<"ALL" | DeliveryStatus>("DEAD");
  const [deliveries, setDeliveries] = useState<NotificationDelivery[]>([]);
  const [deliveryCounts, setDeliveryCounts] = useState<Record<DeliveryStatus, number>>({
    PENDING: 0, PROCESSING: 0, DELIVERED: 0, DEAD: 0, CANCELLED: 0,
  });
  const [deliveriesTotal, setDeliveriesTotal] = useState(0);

  // Modals & action state
  const [dangerModal, setDangerModal] = useState<DangerModal | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [refundAmountAzn, setRefundAmountAzn] = useState("");
  const [refundIdempotencyKey, setRefundIdempotencyKey] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const pageSize = 8;
  const isAdmin = user?.role === "ADMIN";

  const openVerificationAudit = useCallback(async (venue: AdminVenueView) => {
    setVerificationAuditVenue(venue);
    setVerificationAuditItems([]);
    setVerificationAuditError("");
    setVerificationAuditBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/venues/${encodeURIComponent(venue.id)}/verification`, { cache: "no-store" });
      const data = await response.json().catch(() => ({})) as { items?: VenueVerificationAudit[]; message?: string };
      if (!response.ok) throw new Error(data.message || "Verifikasiya tarixçəsi yüklənmədi.");
      setVerificationAuditItems(data.items ?? []);
    } catch (error) {
      setVerificationAuditError(error instanceof Error ? error.message : "Verifikasiya tarixçəsi yüklənmədi.");
    } finally {
      setVerificationAuditBusy(false);
    }
  }, []);

  const openCoverImageReview = useCallback(async (venue: AdminVenueView) => {
    setMediaReviewVenue(venue);
    setMediaReviewHistory([]);
    setMediaReviewReason("");
    setMediaReviewError("");
    setMediaReviewBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/venues/${encodeURIComponent(venue.id)}/cover-image-review`, { cache: "no-store" });
      const data = await response.json().catch(() => ({})) as { items?: VenueMediaAudit[]; message?: string };
      if (!response.ok) throw new Error(data.message || "Şəkil audit tarixçəsi yüklənmədi.");
      setMediaReviewHistory(data.items ?? []);
    } catch (error) {
      setMediaReviewError(error instanceof Error ? error.message : "Şəkil audit tarixçəsi yüklənmədi.");
    } finally {
      setMediaReviewBusy(false);
    }
  }, []);

  const submitCoverImageDecision = useCallback(async (decision: "APPROVE" | "REJECT") => {
    if (!mediaReviewVenue) return;
    if (decision === "REJECT" && !mediaReviewReason.trim()) {
      setMediaReviewError(pickLang(lang, { az: "Rədd qərarı üçün səbəb yazılmalıdır.", en: "A rejection reason is required.", ru: "Для отклонения укажите причину." }));
      return;
    }
    setMediaReviewBusy(true);
    setMediaReviewError("");
    try {
      const response = await fetch(`/api/v1/admin/venues/${encodeURIComponent(mediaReviewVenue.id)}/cover-image-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason: mediaReviewReason.trim() || undefined }),
      });
      const data = await response.json().catch(() => ({})) as { venue?: AdminVenueView; message?: string };
      if (!response.ok || !data.venue) throw new Error(data.message || "Şəkil qərarı saxlanmadı.");
      setVenues((current) => current.map((venue) => venue.id === mediaReviewVenue.id ? { ...venue, ...data.venue } : venue));
      setMediaReviewVenue((current) => current ? { ...current, ...data.venue } : current);
      setMediaReviewReason("");
      const historyResponse = await fetch(`/api/v1/admin/venues/${encodeURIComponent(mediaReviewVenue.id)}/cover-image-review`, { cache: "no-store" });
      const historyData = await historyResponse.json().catch(() => ({})) as { items?: VenueMediaAudit[] };
      if (historyResponse.ok) setMediaReviewHistory(historyData.items ?? []);
      setRefreshTick((value) => value + 1);
    } catch (error) {
      setMediaReviewError(error instanceof Error ? error.message : "Şəkil qərarı saxlanmadı.");
    } finally {
      setMediaReviewBusy(false);
    }
  }, [mediaReviewVenue, mediaReviewReason, lang]);

  // Fetch admin venues
  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    let cancelled = false;
    const params = new URLSearchParams({
      page: String(venuePage),
      pageSize: String(pageSize),
    });
    if (venueStatus) params.set("status", venueStatus);

    fetch(`/api/v1/admin/venues?${params.toString()}`, { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ items: AdminVenueView[]; total: number }>)
          : { items: [], total: 0 },
      )
      .then((data) => {
        if (!cancelled) {
          setVenues(data.items ?? []);
          setVenuesTotal(data.total ?? 0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVenues([]);
          setVenuesTotal(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authChecked, isAdmin, venueStatus, venuePage, refreshTick]);

  // Fetch payments
  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    let cancelled = false;
    fetch(`/api/v1/admin/payments?page=${paymentPage}&pageSize=${pageSize}`, { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ items: Payment[]; total: number }>)
          : { items: [], total: 0 },
      )
      .then((data) => {
        if (!cancelled) {
          setPayments(data.items ?? []);
          setPaymentsTotal(data.total ?? 0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPayments([]);
          setPaymentsTotal(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authChecked, isAdmin, paymentPage, refreshTick]);

  // Fetch refunds
  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    let cancelled = false;
    fetch(`/api/v1/admin/refunds?page=${refundPage}&pageSize=${pageSize}`, { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ items: Refund[]; total: number }>)
          : { items: [], total: 0 },
      )
      .then((data) => {
        if (!cancelled) {
          setRefunds(data.items ?? []);
          setRefundsTotal(data.total ?? 0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRefunds([]);
          setRefundsTotal(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authChecked, isAdmin, refundPage, refreshTick]);

  // Fetch partner applications
  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    let cancelled = false;
    fetch("/api/v1/admin/applications", { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ items: PartnerApplication[]; total: number }>)
          : { items: [], total: 0 },
      )
      .then((data) => {
        if (!cancelled) {
          setApplications(data.items ?? []);
          setApplicationsTotal(data.total ?? 0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApplications([]);
          setApplicationsTotal(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authChecked, isAdmin, refreshTick]);

  // Fetch SMS delivery queue and recent audit events
  useEffect(() => {
    if (!authChecked || !isAdmin || tab !== "deliveries") return;
    let cancelled = false;
    const query = new URLSearchParams({ page: "1", pageSize: "25" });
    if (deliveryStatusFilter !== "ALL") query.set("status", deliveryStatusFilter);
    fetch(`/api/v1/admin/notification-deliveries?${query.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Delivery monitor request failed");
        return res.json() as Promise<{ items: NotificationDelivery[]; counts: Record<DeliveryStatus, number>; total: number }>;
      })
      .then((data) => {
        if (!cancelled) {
          setDeliveries(data.items ?? []);
          setDeliveryCounts(data.counts ?? { PENDING: 0, PROCESSING: 0, DELIVERED: 0, DEAD: 0, CANCELLED: 0 });
          setDeliveriesTotal(data.total ?? 0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDeliveries([]);
          setDeliveriesTotal(0);
        }
      });
    return () => { cancelled = true; };
  }, [authChecked, isAdmin, tab, deliveryStatusFilter, refreshTick]);

  const filteredPayments = useMemo(
    () =>
      paymentStatusFilter === "ALL"
        ? payments
        : payments.filter((p) => p.status === paymentStatusFilter),
    [payments, paymentStatusFilter],
  );

  const filteredRefunds = useMemo(
    () =>
      refundStatusFilter === "ALL"
        ? refunds
        : refunds.filter((r) => r.status === refundStatusFilter),
    [refunds, refundStatusFilter],
  );

  const handleMarkReviewed = useCallback(
    async (applicationId: string) => {
      setActionBusy(true);
      try {
        const res = await fetch("/api/v1/admin/applications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: applicationId }),
        });
        if (res.ok) {
          notify(
            pickLang(lang, {
              az: "Müraciət baxılmış kimi qeyd edildi",
              en: "Application marked as reviewed",
              ru: "Заявка отмечена как рассмотренная",
            }),
          );
          setRefreshTick((t) => t + 1);
        }
      } finally {
        setActionBusy(false);
      }
    },
    [lang, notify],
  );

  const executeDangerAction = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!dangerModal) return;

      setActionBusy(true);
      try {
        if (dangerModal.type === "APPROVE_VENUE" || dangerModal.type === "REJECT_VENUE") {
          const decision = dangerModal.type === "APPROVE_VENUE" ? "APPROVE" : "REJECT";
          if (decision === "REJECT" && !rejectReason.trim()) {
            notify(
              pickLang(lang, {
                az: "Rədd səbəbi qeyd olunmalıdır.",
                en: "Rejection reason is required.",
                ru: "Необходимо указать причину отклонения.",
              }),
            );
            return;
          }
          const res = await fetch(
            `/api/v1/admin/venues/${encodeURIComponent(dangerModal.venue.id)}/verification`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                decision,
                ...(decision === "REJECT" ? { reason: rejectReason.trim() } : {}),
              }),
            },
          );
          const data = (await res.json().catch(() => ({}))) as { message?: string };
          if (!res.ok) {
            notify(
              data.message ??
                pickLang(lang, {
                  az: "Əməliyyat icra olunmadı.",
                  en: "Operation failed.",
                  ru: "Не удалось выполнить операцию.",
                }),
            );
            return;
          }
          notify(
            decision === "APPROVE"
              ? pickLang(lang, { az: "Məkan təsdiqləndi", en: "Venue approved", ru: "Площадка одобрена" })
              : pickLang(lang, { az: "Məkan rədd edildi", en: "Venue rejected", ru: "Площадка отклонена" }),
          );
        } else if (dangerModal.type === "SET_COMMISSION") {
          const res = await fetch(
            `/api/v1/admin/venues/${encodeURIComponent(dangerModal.venue.id)}/commission`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ commissionBps: dangerModal.bps }),
            },
          );
          const data = (await res.json().catch(() => ({}))) as { message?: string };
          if (!res.ok) {
            notify(
              data.message ??
                pickLang(lang, {
                  az: "Komissiya yenilənmədi.",
                  en: "Failed to update commission.",
                  ru: "Не удалось обновить комиссию.",
                }),
            );
            return;
          }
          notify(
            pickLang(lang, {
              az: "Komissiya dərəcəsi yeniləndi",
              en: "Commission updated",
              ru: "Комиссия обновлена",
            }),
          );
        } else if (dangerModal.type === "CREATE_REFUND") {
          const amountQepik = Math.round(Number(refundAmountAzn) * 100);
          if (!Number.isFinite(amountQepik) || amountQepik <= 0) {
            notify(
              pickLang(lang, {
                az: "Geri ödəniş məbləğini düzgün daxil edin.",
                en: "Enter a valid refund amount.",
                ru: "Введите корректную сумму возврата.",
              }),
            );
            return;
          }
          const res = await fetch(
            `/api/v1/admin/payments/${encodeURIComponent(dangerModal.payment.id)}/refund`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Idempotency-Key": refundIdempotencyKey,
              },
              body: JSON.stringify({ amount: amountQepik }),
            },
          );
          const data = (await res.json().catch(() => ({}))) as { message?: string; status?: string; processing?: string; provider?: string };
          if (!res.ok) {
            notify(
              data.message ??
                pickLang(lang, {
                  az: "Refund icra olunmadı.",
                  en: "Refund failed.",
                  ru: "Не удалось выполнить возврат.",
                }),
            );
            return;
          }
          notify(
            data.status === "PENDING"
              ? pickLang(lang, {
                  az: data.processing === "MANUAL_REQUIRED" || data.provider === "epoint"
                    ? "Refund sorğusu yaradıldı; Epoint üzrə manual emal tələb olunur."
                    : "Refund sorğusu qəbul edildi; provayder təsdiqi gözlənilir.",
                  en: data.processing === "MANUAL_REQUIRED" || data.provider === "epoint"
                    ? "Refund request created; manual Epoint processing is required."
                    : "Refund request accepted; provider confirmation is pending.",
                  ru: data.processing === "MANUAL_REQUIRED" || data.provider === "epoint"
                    ? "Запрос создан; требуется ручная обработка Epoint."
                    : "Запрос принят; ожидается подтверждение провайдера.",
                })
              : pickLang(lang, {
                  az: data.status === "REJECTED" ? "Provayder refund əməliyyatını rədd etdi." : "Geri ödəniş tamamlandı.",
                  en: data.status === "REJECTED" ? "The provider rejected the refund." : "Refund processed.",
                  ru: data.status === "REJECTED" ? "Провайдер отклонил возврат." : "Возврат выполнен.",
                }),
          );
        }

        setDangerModal(null);
        setRejectReason("");
        setRefundAmountAzn("");
        setRefundIdempotencyKey("");
        setRefreshTick((t) => t + 1);
      } finally {
        setActionBusy(false);
      }
    },
    [dangerModal, lang, notify, refundAmountAzn, refundIdempotencyKey, rejectReason],
  );

  const handleReplayDelivery = useCallback(async (delivery: NotificationDelivery) => {
    const reason = window.prompt(pickLang(lang, {
      az: "Təkrar göndəriş səbəbini daxil edin (10-300 simvol):",
      en: "Enter the reason for replay (10-300 characters):",
      ru: "Укажите причину повтора (10-300 символов):",
    }));
    if (!reason || reason.trim().length < 10 || reason.trim().length > 300) return;
    const confirmed = window.confirm(pickLang(lang, {
      az: "SMS provayderə çatmış, lakin cavab itmiş ola bilər. Təkrar göndəriş müştəriyə ikinci SMS göndərə bilər. Davam edilsin?",
      en: "The provider may already have accepted this SMS. Replaying can send a duplicate message. Continue?",
      ru: "Провайдер мог уже принять SMS. Повтор может отправить дубликат. Продолжить?",
    }));
    if (!confirmed) return;
    setActionBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/notification-deliveries/${encodeURIComponent(delivery.id)}/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim(), acknowledgePossibleDuplicate: true }),
      });
      const result = await response.json().catch(() => ({})) as { message?: string; code?: string };
      if (!response.ok) {
        notify(result.message ?? pickLang(lang, { az: "Təkrar göndəriş baş tutmadı.", en: "Replay failed.", ru: "Не удалось повторить отправку." }));
        return;
      }
      notify(pickLang(lang, { az: "Göndəriş növbəyə qaytarıldı.", en: "Delivery returned to the queue.", ru: "Отправка возвращена в очередь." }));
      setRefreshTick((tick) => tick + 1);
    } catch {
      notify(pickLang(lang, { az: "Serverlə əlaqə qurulmadı.", en: "Could not reach the server.", ru: "Не удалось связаться с сервером." }));
    } finally {
      setActionBusy(false);
    }
  }, [lang, notify]);

  if (!authChecked) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-slate-500">
        {pickLang(lang, { az: "Sessiya yoxlanılır...", en: "Checking session...", ru: "Проверка сессии..." })}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
            {pickLang(lang, { az: "SUPER ADMIN PORTALI", en: "SUPER ADMIN PORTAL", ru: "ПОРТАЛ АДМИНИСТРАТОРА" })}
          </p>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {pickLang(lang, { az: "Admin girişi tələb olunur", en: "Admin sign-in required", ru: "Требуется вход администратора" })}
          </h1>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {pickLang(lang, {
              az: "Məkan verifikasiyası, komissiya və refund əməliyyatları üçün ADMIN hesabı ilə daxil olun.",
              en: "Sign in via SMS OTP with an ADMIN account to manage verifications, commissions, and refunds.",
              ru: "Войдите с аккаунтом ADMIN по SMS OTP для управления верификацией, комиссиями и возвратами.",
            })}
          </p>
          {SHOW_DEMO_HINTS && (
          <p className="mt-3 rounded-xl bg-[#EEF3FC] px-3 py-2 text-xs font-medium text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
            Demo Admin: <strong>+994509990000</strong> · OTP: <strong>123456</strong>
          </p>
          )}
          <button
            type="button"
            onClick={() => openOtpModal()}
            className="mt-5 w-full rounded-xl bg-[#153375] py-3 text-sm font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, { az: "SMS OTP ilə daxil ol", en: "Sign in with SMS OTP", ru: "Войти по SMS OTP" })}
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14">
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs dark:border-rose-900/60 dark:bg-slate-900">
          <span className="inline-block rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
            403 · FORBIDDEN
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">
            {pickLang(lang, { az: "Yalnız Super Admin üçün", en: "Super Admin access only", ru: "Только для Супер-админа" })}
          </h1>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {pickLang(lang, {
              az: `Hazırkı hesab (${user.phone}) "${user.role}" rolundadır. Bu bölməyə yalnız ADMIN daxil ola bilər.`,
              en: `Your current account (${user.phone}) has role "${user.role}". Only ADMIN accounts can access this panel.`,
              ru: `Текущий аккаунт (${user.phone}) имеет роль "${user.role}". Доступ открыт только для ADMIN.`,
            })}
          </p>
          {SHOW_DEMO_HINTS && (
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Demo Admin: <strong>+994509990000</strong> (OTP: 123456)
          </p>
          )}
          <button
            type="button"
            onClick={async () => {
              await logout();
              openOtpModal();
            }}
            className="mt-5 w-full rounded-xl bg-[#153375] py-3 text-sm font-semibold text-white hover:bg-[#0E265A]"
          >
            {pickLang(lang, {
              az: "Çıxış et və Admin kimi daxil ol",
              en: "Sign out & switch to Admin",
              ru: "Выйти и войти как админ",
            })}
          </button>
        </div>
      </div>
    );
  }

  const venuePages = Math.max(1, Math.ceil(venuesTotal / pageSize));
  const paymentPages = Math.max(1, Math.ceil(paymentsTotal / pageSize));
  const refundPages = Math.max(1, Math.ceil(refundsTotal / pageSize));
  const allLabel = pickLang(lang, { az: "Hamısı", en: "All", ru: "Все" });
  const prevLabel = pickLang(lang, { az: "Əvvəlki", en: "Previous", ru: "Назад" });
  const nextLabel = pickLang(lang, { az: "Növbəti", en: "Next", ru: "Далее" });

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end dark:border-slate-800">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
            {pickLang(lang, { az: "SUPER ADMIN PANELİ", en: "SUPER ADMIN PANEL", ru: "ПАНЕЛЬ АДМИНИСТРАТОРА" })}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {pickLang(lang, { az: "Platforma İdarəetməsi", en: "Platform Governance", ru: "Управление платформой" })}
          </h1>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              ["venues", pickLang(lang, { az: `Məkanlar (${venuesTotal})`, en: `Venues (${venuesTotal})`, ru: `Площадки (${venuesTotal})` })],
              ["payments", pickLang(lang, { az: `Ödənişlər (${paymentsTotal})`, en: `Payments (${paymentsTotal})`, ru: `Платежи (${paymentsTotal})` })],
              ["refunds", pickLang(lang, { az: `Refund-lar (${refundsTotal})`, en: `Refunds (${refundsTotal})`, ru: `Возвраты (${refundsTotal})` })],
              ["applications", pickLang(lang, { az: `Müraciətlər (${applicationsTotal})`, en: `Requests (${applicationsTotal})`, ru: `Заявки (${applicationsTotal})` })],
              ["deliveries", pickLang(lang, { az: `SMS Növbəsi (${deliveryCounts.DEAD})`, en: `SMS Queue (${deliveryCounts.DEAD})`, ru: `Очередь SMS (${deliveryCounts.DEAD})` })],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                tab === key
                  ? "bg-[#153375] text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {tab === "venues" && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {pickLang(lang, {
                az: "Məkan Verifikasiyası və Komissiya",
                en: "Venue Verification & Commissions",
                ru: "Верификация площадок и комиссии",
              })}
            </h2>
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {(
                [
                  ["", allLabel],
                  ["PENDING", pickLang(lang, { az: "Gözləyənlər", en: "Pending", ru: "Ожидают" })],
                  ["APPROVED", pickLang(lang, { az: "Təsdiqlənənlər", en: "Approved", ru: "Одобрены" })],
                  ["REJECTED", pickLang(lang, { az: "Rədd edilənlər", en: "Rejected", ru: "Отклонены" })],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val || "ALL"}
                  type="button"
                  onClick={() => {
                    setVenueStatus(val);
                    setVenuePage(1);
                  }}
                  className={`rounded-lg border px-3 py-1.5 transition ${
                    venueStatus === val
                      ? "border-[#153375] bg-[#153375] text-white"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Məkan", en: "Venue", ru: "Площадка" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Kateqoriya", en: "Category", ru: "Категория" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Status", en: "Status", ru: "Статус" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Profil tamlığı", en: "Profile completeness", ru: "Полнота профиля" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Örtük şəkli", en: "Cover image", ru: "Обложка" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Komissiya (%)", en: "Commission (%)", ru: "Комиссия (%)" })}</th>
                  <th className="py-2.5 text-right">{pickLang(lang, { az: "Əməliyyatlar", en: "Actions", ru: "Действия" })}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {venues.map((v) => {
                  const pctStr =
                    commissionDrafts[v.id] ?? (v.commissionBps / 100).toFixed(2).replace(/\.00$/, "");
                  return (
                    <tr key={v.id}>
                      <td className="py-3 pr-4 font-bold text-slate-900 dark:text-white">{v.name}</td>
                      <td className="py-3 pr-4 text-slate-500">{categoryLabels[v.category]}</td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${VENUE_STATUS_BADGE[v.status]}`}
                        >
                          {v.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        {v.profileCompleteness ? (
                          <div className="min-w-[130px]">
                            <div className="flex items-center justify-between gap-2 font-semibold tabular-nums">
                              <span>{v.profileCompleteness.percent}%</span>
                              <span className="text-[10px] text-slate-400">{v.profileCompleteness.completeFields}/{v.profileCompleteness.totalFields}</span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div className="h-full rounded-full bg-[#1C8A64]" style={{ width: `${v.profileCompleteness.percent}%` }} />
                            </div>
                            {v.profileCompleteness.missingFields.length > 0 && (
                              <p className="mt-1 max-w-[180px] text-[10px] leading-4 text-amber-700 dark:text-amber-300" title={v.profileCompleteness.missingFields.join(", ")}>
                                {pickLang(lang, { az: "Çatışmır: ", en: "Missing: ", ru: "Не заполнено: " })}{v.profileCompleteness.missingFields.join(", ")}
                              </p>
                            )}
                          </div>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-3 pr-4">
                        {v.coverImageStatus ? (
                          <div className="min-w-[110px]">
                            <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${v.coverImageStatus === "APPROVED" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : v.coverImageStatus === "PENDING" ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"}`}>{v.coverImageStatus}</span>
                            {v.coverImageStatus === "REJECTED" && v.coverImageRejectionReason && <p className="mt-1 max-w-[150px] text-[10px] text-rose-600">{v.coverImageRejectionReason}</p>}
                          </div>
                        ) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={100}
                            aria-label={`${v.name} commission`}
                            value={pctStr}
                            onChange={(e) =>
                              setCommissionDrafts((prev) => ({ ...prev, [v.id]: e.target.value }))
                            }
                            className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                          />
                          <span className="text-slate-400">%</span>
                          <button
                            type="button"
                            onClick={() => {
                              const bps = Math.round(Number(pctStr) * 100);
                              if (!Number.isFinite(bps) || bps < 0 || bps > 10000) {
                                notify(
                                  pickLang(lang, {
                                    az: "Komissiya 0% ilə 100% arasında olmalıdır.",
                                    en: "Commission must be between 0% and 100%.",
                                    ru: "Комиссия должна быть от 0% до 100%.",
                                  }),
                                );
                                return;
                              }
                              setDangerModal({ type: "SET_COMMISSION", venue: v, bps });
                            }}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-[#153375] hover:bg-slate-50 dark:border-slate-700 dark:text-[#F2B84B]"
                          >
                            {pickLang(lang, { az: "Saxla", en: "Save", ru: "Сохр." })}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {(v.coverImagePendingUrl || v.coverUrl) && v.coverImageStatus && (
                            <button
                              type="button"
                              onClick={() => void openCoverImageReview(v)}
                              className={`rounded-lg border px-2.5 py-1 font-semibold ${v.coverImageStatus === "PENDING" ? "border-amber-300 text-amber-700 hover:bg-amber-50" : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"}`}
                            >
                              {pickLang(lang, { az: v.coverImageStatus === "PENDING" ? "Şəkli yoxla" : "Şəkil auditi", en: v.coverImageStatus === "PENDING" ? "Review image" : "Image history", ru: v.coverImageStatus === "PENDING" ? "Проверить" : "История фото" })}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void openVerificationAudit(v)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                          >
                            {pickLang(lang, { az: "Audit", en: "Audit", ru: "Аудит" })}
                          </button>
                          {v.status !== "APPROVED" && (
                            <button
                              type="button"
                              onClick={() => setDangerModal({ type: "APPROVE_VENUE", venue: v })}
                              className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
                            >
                              {pickLang(lang, { az: "Təsdiqlə", en: "Approve", ru: "Одобрить" })}
                            </button>
                          )}
                          {v.status !== "REJECTED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setRejectReason("");
                                setDangerModal({ type: "REJECT_VENUE", venue: v });
                              }}
                              className="rounded-lg border border-rose-200 px-3 py-1 font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                            >
                              {pickLang(lang, { az: "Rədd et", en: "Reject", ru: "Отклонить" })}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {venuePages > 1 && (
            <div className="mt-4 flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={venuePage <= 1}
                onClick={() => setVenuePage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                {prevLabel}
              </button>
              <span className="font-semibold">
                {venuePage} / {venuePages}
              </span>
              <button
                type="button"
                disabled={venuePage >= venuePages}
                onClick={() => setVenuePage((p) => Math.min(venuePages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                {nextLabel}
              </button>
            </div>
          )}
        </section>
      )}

      {tab === "payments" && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {pickLang(lang, { az: "Ödəniş Əməliyyatları", en: "Payments Ledger", ru: "Реестр платежей" })}
            </h2>
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {(["ALL", "PAID", "PENDING", "FAILED", "REFUNDED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPaymentStatusFilter(st)}
                  className={`rounded-lg border px-3 py-1.5 transition ${
                    paymentStatusFilter === st
                      ? "border-[#153375] bg-[#153375] text-white"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {st === "ALL" ? allLabel : st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Ödəniş ID", en: "Payment ID", ru: "ID платежа" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Rezervasiya ID", en: "Reservation ID", ru: "ID брони" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Məbləğ", en: "Amount", ru: "Сумма" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Status", en: "Status", ru: "Статус" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Tarix", en: "Date", ru: "Дата" })}</th>
                  <th className="py-2.5 text-right">{pickLang(lang, { az: "Refund", en: "Refund", ru: "Возврат" })}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {p.id.slice(0, 8)}...
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-500">
                      {p.reservationId.slice(0, 8)}...
                    </td>
                    <td className="py-3 pr-4 font-bold text-slate-900 dark:text-white">
                      {formatMoney(p.amount)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${PAYMENT_STATUS_BADGE[p.status]}`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-500">{p.createdAt.slice(0, 10)}</td>
                    <td className="py-3 text-right">
                      {p.status === "PAID" && (p.refundableAmount ?? p.amount) > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRefundAmountAzn(((p.refundableAmount ?? p.amount) / 100).toFixed(2));
                            setRefundIdempotencyKey(crypto.randomUUID());
                            setDangerModal({ type: "CREATE_REFUND", payment: p });
                          }}
                          className="rounded-lg border border-rose-200 px-3 py-1 font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                        >
                          {pickLang(lang, { az: "Refund et", en: "Issue refund", ru: "Оформить возврат" })}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {paymentPages > 1 && (
            <div className="mt-4 flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={paymentPage <= 1}
                onClick={() => setPaymentPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                {prevLabel}
              </button>
              <span className="font-semibold">
                {paymentPage} / {paymentPages}
              </span>
              <button
                type="button"
                disabled={paymentPage >= paymentPages}
                onClick={() => setPaymentPage((p) => Math.min(paymentPages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                {nextLabel}
              </button>
            </div>
          )}
        </section>
      )}

      {tab === "refunds" && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {pickLang(lang, { az: "Geri Ödəniş (Refund) Cədvəli", en: "Refunds Ledger", ru: "Реестр возвратов" })}
            </h2>
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {(["ALL", "DONE", "PENDING", "FAILED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setRefundStatusFilter(st)}
                  className={`rounded-lg border px-3 py-1.5 transition ${
                    refundStatusFilter === st
                      ? "border-[#153375] bg-[#153375] text-white"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {st === "ALL" ? allLabel : st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Refund ID", en: "Refund ID", ru: "ID возврата" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Ödəniş ID", en: "Payment ID", ru: "ID платежа" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Məbləğ", en: "Amount", ru: "Сумма" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Status", en: "Status", ru: "Статус" })}</th>
                  <th className="py-2.5 pr-4">{pickLang(lang, { az: "Provayder", en: "Provider", ru: "Провайдер" })}</th>
                  <th className="py-2.5">{pickLang(lang, { az: "Tarix", en: "Date", ru: "Дата" })}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRefunds.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {r.id.slice(0, 8)}...
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-500">
                      {r.paymentId.slice(0, 8)}...
                    </td>
                    <td className="py-3 pr-4 font-bold text-slate-900 dark:text-white">
                      {formatMoney(r.amount)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${REFUND_STATUS_BADGE[r.status]}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-500">
                      {r.provider ?? "—"}
                      {r.processing === "MANUAL_REQUIRED" && (
                        <span className="ml-2 text-amber-600">{pickLang(lang, { az: "Manual", en: "Manual", ru: "Вручную" })}</span>
                      )}
                      {r.status === "PENDING" && r.provider === "stripe" && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={async () => {
                            setActionBusy(true);
                            try {
                              const response = await fetch(`/api/v1/admin/refunds/${encodeURIComponent(r.id)}/process`, { method: "POST" });
                              const result = (await response.json().catch(() => ({}))) as { status?: string; message?: string };
                              if (!response.ok) {
                                notify(result.message ?? pickLang(lang, { az: "Refund yoxlanıla bilmədi.", en: "Could not reconcile refund.", ru: "Не удалось сверить возврат." }));
                              } else {
                                notify(result.status === "PROCESSED"
                                  ? pickLang(lang, { az: "Refund provayder tərəfindən təsdiqləndi.", en: "Refund confirmed by provider.", ru: "Возврат подтверждён провайдером." })
                                  : pickLang(lang, { az: "Refund hələ gözləmədədir.", en: "Refund is still pending.", ru: "Возврат всё ещё ожидает." }));
                                setRefreshTick((tick) => tick + 1);
                              }
                            } catch {
                              notify(pickLang(lang, { az: "Refund statusu yoxlanılmadı.", en: "Refund status could not be checked.", ru: "Не удалось проверить статус возврата." }));
                            } finally {
                              setActionBusy(false);
                            }
                          }}
                          className="mt-1 block text-[11px] font-semibold text-indigo-600 underline disabled:opacity-50"
                        >
                          {pickLang(lang, { az: "Yenidən yoxla", en: "Retry / check", ru: "Повторить / проверить" })}
                        </button>
                      )}
                    </td>
                    <td className="py-3 text-slate-500">{r.createdAt.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {refundPages > 1 && (
            <div className="mt-4 flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={refundPage <= 1}
                onClick={() => setRefundPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                {prevLabel}
              </button>
              <span className="font-semibold">
                {refundPage} / {refundPages}
              </span>
              <button
                type="button"
                disabled={refundPage >= refundPages}
                onClick={() => setRefundPage((p) => Math.min(refundPages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
              >
                {nextLabel}
              </button>
            </div>
          )}
        </section>
      )}

      {tab === "deliveries" && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {pickLang(lang, { az: "SMS çatdırılma monitorinqi", en: "SMS delivery monitoring", ru: "Мониторинг доставки SMS" })}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {pickLang(lang, { az: `Cəmi ${deliveriesTotal} göndəriş · telefon nömrələri maskalanır`, en: `${deliveriesTotal} deliveries · recipient numbers are masked`, ru: `Всего ${deliveriesTotal} отправок · номера скрыты` })}
              </p>
            </div>
            <button type="button" disabled={actionBusy} onClick={() => setRefreshTick((tick) => tick + 1)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold dark:border-slate-700">
              {pickLang(lang, { az: "Yenilə", en: "Refresh", ru: "Обновить" })}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {(["PENDING", "PROCESSING", "DELIVERED", "DEAD", "CANCELLED"] as DeliveryStatus[]).map((status) => (
              <button key={status} type="button" onClick={() => setDeliveryStatusFilter(status)}
                className={`rounded-xl border p-3 text-left transition ${deliveryStatusFilter === status ? "border-[#153375] bg-[#EEF3FC] dark:bg-slate-800" : "border-slate-200 dark:border-slate-700"}`}>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">{status}</span>
                <span className="mt-1 block text-xl font-extrabold text-slate-900 dark:text-white">{deliveryCounts[status]}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => setDeliveryStatusFilter("ALL")}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${deliveryStatusFilter === "ALL" ? "border-[#153375] bg-[#153375] text-white" : "border-slate-200 dark:border-slate-700"}`}>
              {pickLang(lang, { az: "Hamısı", en: "All", ru: "Все" })}
            </button>
            <span className="self-center text-xs text-slate-500">
              {pickLang(lang, { az: "Təkrar göndəriş yalnız DEAD statusunda mümkündür.", en: "Manual replay is available only for DEAD deliveries.", ru: "Повторная отправка доступна только для DEAD." })}
            </span>
          </div>

          {deliveries.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              {pickLang(lang, { az: "Bu filtr üzrə göndəriş yoxdur.", en: "No deliveries match this filter.", ru: "Нет отправок по этому фильтру." })}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-3">ID / Recipient</th>
                    <th className="py-2.5 pr-3">Notification</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 pr-3">Attempts</th>
                    <th className="py-2.5 pr-3">Last error</th>
                    <th className="py-2.5 pr-3">Updated</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {deliveries.map((delivery) => (
                    <tr key={delivery.id}>
                      <td className="py-3 pr-3">
                        <span className="block font-mono text-[10px] text-slate-600 dark:text-slate-300">{delivery.id.slice(0, 8)}…</span>
                        <span className="mt-1 block font-mono text-[10px] text-slate-500">{delivery.recipient}</span>
                      </td>
                      <td className="py-3 pr-3">
                        <span className="block max-w-[220px] truncate font-semibold text-slate-900 dark:text-white">{delivery.notification.title}</span>
                        <span className="text-[10px] text-slate-500">{delivery.notification.type}</span>
                      </td>
                      <td className="py-3 pr-3">
                        <span className={`rounded-full border px-2 py-1 text-[10px] font-bold ${delivery.status === "DELIVERED" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : delivery.status === "DEAD" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 bg-slate-50 text-slate-700"}`}>{delivery.status}</span>
                      </td>
                      <td className="py-3 pr-3 tabular-nums">{delivery.attempts}/5</td>
                      <td className="max-w-[220px] truncate py-3 pr-3 text-slate-500" title={delivery.lastError ?? ""}>{delivery.lastError ?? "—"}</td>
                      <td className="py-3 pr-3 text-slate-500">{new Date(delivery.updatedAt).toLocaleString()}</td>
                      <td className="py-3 text-right">
                        {delivery.status === "DEAD" ? (
                          <button type="button" disabled={actionBusy} onClick={() => void handleReplayDelivery(delivery)}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 text-[10px] font-bold text-white disabled:opacity-50">
                            {pickLang(lang, { az: "Təkrar növbəyə sal", en: "Replay", ru: "Повторить" })}
                          </button>
                        ) : <span className="text-slate-400">—</span>}
                        {delivery.auditEvents.length > 0 && (
                          <span className="mt-1 block text-[10px] text-slate-400">
                            {pickLang(lang, { az: `Audit: ${delivery.auditEvents.length}`, en: `Audit: ${delivery.auditEvents.length}`, ru: `Аудит: ${delivery.auditEvents.length}` })}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "applications" && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {pickLang(lang, {
                az: "Tərəfdaşlıq Müraciətləri",
                en: "Partner Onboarding Requests",
                ru: "Заявки на партнёрство",
              })}
            </h2>
            <span className="text-xs text-slate-500">
              {pickLang(lang, {
                az: `Cəmi: ${applicationsTotal}`,
                en: `Total: ${applicationsTotal}`,
                ru: `Всего: ${applicationsTotal}`,
              })}
            </span>
          </div>

          {applications.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              {pickLang(lang, {
                az: "Hələ tərəfdaş müraciəti yoxdur.",
                en: "No partner applications yet.",
                ru: "Заявок от партнёров пока нет.",
              })}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-4">{pickLang(lang, { az: "Məkan adı", en: "Venue name", ru: "Площадка" })}</th>
                    <th className="py-2.5 pr-4">{pickLang(lang, { az: "Əlaqə nömrəsi", en: "Phone", ru: "Телефон" })}</th>
                    <th className="py-2.5 pr-4">{pickLang(lang, { az: "Status", en: "Status", ru: "Статус" })}</th>
                    <th className="py-2.5 pr-4">{pickLang(lang, { az: "Tarix", en: "Submitted", ru: "Дата" })}</th>
                    <th className="py-2.5 text-right">{pickLang(lang, { az: "Əməliyyat", en: "Action", ru: "Действие" })}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {applications.map((a) => (
                    <tr key={a.id}>
                      <td className="py-3 pr-4 font-bold text-slate-900 dark:text-white">{a.venueName}</td>
                      <td className="py-3 pr-4 font-mono text-slate-600 dark:text-slate-300">{a.phone}</td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${APPLICATION_STATUS_BADGE[a.status]}`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-500">{a.createdAt.slice(0, 10)}</td>
                      <td className="py-3 text-right">
                        {a.status === "NEW" ? (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleMarkReviewed(a.id)}
                            className="rounded-lg bg-[#153375] px-3 py-1 font-semibold text-white hover:bg-[#0E265A] disabled:opacity-50"
                          >
                            {pickLang(lang, { az: "Baxıldı qeyd et", en: "Mark reviewed", ru: "Отметить" })}
                          </button>
                        ) : (
                          <span className="text-slate-400">✓</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Confirmation modal for dangerous / high-impact admin actions */}
      {dangerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={executeDangerAction}
            className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {dangerModal.type === "APPROVE_VENUE" &&
                pickLang(lang, { az: "Məkanı təsdiqləmək?", en: "Approve this venue?", ru: "Одобрить площадку?" })}
              {dangerModal.type === "REJECT_VENUE" &&
                pickLang(lang, { az: "Məkanı rədd etmək?", en: "Reject this venue?", ru: "Отклонить площадку?" })}
              {dangerModal.type === "SET_COMMISSION" &&
                pickLang(lang, { az: "Komissiyanı dəyişmək?", en: "Update commission rate?", ru: "Изменить комиссию?" })}
              {dangerModal.type === "CREATE_REFUND" &&
                pickLang(lang, { az: "Geri ödənişi (Refund) təsdiqləyin", en: "Confirm refund", ru: "Подтвердите возврат" })}
            </h2>

            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {dangerModal.type === "APPROVE_VENUE" &&
                pickLang(lang, {
                  az: `"${dangerModal.venue.name}" məkanı kataloqda aktiv ediləcək.`,
                  en: `"${dangerModal.venue.name}" will be activated in the catalog.`,
                  ru: `Площадка «${dangerModal.venue.name}» будет активирована в каталоге.`,
                })}
              {dangerModal.type === "REJECT_VENUE" &&
                pickLang(lang, {
                  az: `"${dangerModal.venue.name}" məkanı rədd ediləcək. Səbəbi daxil edin:`,
                  en: `"${dangerModal.venue.name}" will be rejected. Enter the reason:`,
                  ru: `Площадка «${dangerModal.venue.name}» будет отклонена. Укажите причину:`,
                })}
              {dangerModal.type === "SET_COMMISSION" &&
                pickLang(lang, {
                  az: `"${dangerModal.venue.name}" üçün yeni komissiya dərəcəsi ${(dangerModal.bps / 100).toFixed(2)}% (${dangerModal.bps} bps) olacaq.`,
                  en: `New commission rate for "${dangerModal.venue.name}" will be ${(dangerModal.bps / 100).toFixed(2)}% (${dangerModal.bps} bps).`,
                  ru: `Новая ставка комиссии для «${dangerModal.venue.name}»: ${(dangerModal.bps / 100).toFixed(2)}% (${dangerModal.bps} bps).`,
                })}
              {dangerModal.type === "CREATE_REFUND" &&
                pickLang(lang, {
                  az: `Ödəniş məbləği: ${formatMoney(dangerModal.payment.amount)}. Geri qaytarılacaq məbləği (AZN) daxil edin:`,
                  en: `Payment amount: ${formatMoney(dangerModal.payment.amount)}. Enter refund amount (AZN):`,
                  ru: `Сумма платежа: ${formatMoney(dangerModal.payment.amount)}. Введите сумму возврата (AZN):`,
                })}
            </p>

            {dangerModal.type === "REJECT_VENUE" && (
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder={pickLang(lang, {
                  az: "Məs. Sənədlər və lisenziya məlumatı natamamdır.",
                  en: "e.g. Missing license documentation.",
                  ru: "Напр. Неполные лицензионные документы.",
                })}
                className="mt-3 w-full rounded-xl border border-slate-300 p-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            )}

            {dangerModal.type === "CREATE_REFUND" && (
              <input
                type="number"
                required
                min={1}
                max={Math.round(dangerModal.payment.amount / 100)}
                value={refundAmountAzn}
                onChange={(e) => setRefundAmountAzn(e.target.value)}
                className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold dark:border-slate-700 dark:bg-slate-950"
              />
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setDangerModal(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                {pickLang(lang, { az: "Ləğv et", en: "Cancel", ru: "Отмена" })}
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                  dangerModal.type === "REJECT_VENUE" || dangerModal.type === "CREATE_REFUND"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#153375] hover:bg-[#0E265A]"
                }`}
              >
                {actionBusy
                  ? pickLang(lang, { az: "İcra edilir...", en: "Processing...", ru: "Выполнение..." })
                  : pickLang(lang, { az: "Təsdiqlə", en: "Confirm", ru: "Подтвердить" })}
              </button>
            </div>
          </form>
        </div>
      )}
      {mediaReviewVenue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <section role="dialog" aria-modal="true" aria-label="Cover image moderation" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{pickLang(lang, { az: "Örtük şəklinin yoxlanması", en: "Cover image review", ru: "Проверка обложки" })}</h2>
                <p className="mt-1 text-sm text-slate-500">{mediaReviewVenue.name}</p>
              </div>
              <button type="button" onClick={() => setMediaReviewVenue(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">{pickLang(lang, { az: "Bağla", en: "Close", ru: "Закрыть" })}</button>
            </div>
            {(mediaReviewVenue.coverImagePendingUrl || mediaReviewVenue.coverUrl) ? (
              <div className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <a href={mediaReviewVenue.coverImagePendingUrl || mediaReviewVenue.coverUrl!} target="_blank" rel="noreferrer" className="text-xs font-semibold text-blue-700 underline dark:text-blue-300">{pickLang(lang, { az: "Şəkli yeni pəncərədə aç", en: "Open image in new tab", ru: "Открыть изображение" })}</a>
                <p className="mt-2 break-all text-[10px] text-slate-500">{mediaReviewVenue.coverImagePendingUrl || mediaReviewVenue.coverUrl}</p>{mediaReviewVenue.coverImagePendingUrl && mediaReviewVenue.coverUrl && <p className="mt-2 text-xs text-slate-500">Hazırkı yayımlanan şəkil: {mediaReviewVenue.coverUrl}</p>}
              </div>
            ) : <p className="mt-4 text-sm text-slate-500">{pickLang(lang, { az: "Örtük şəkli əlavə edilməyib.", en: "No cover image uploaded.", ru: "Обложка не загружена." })}</p>}
            <p className="mt-3 text-xs text-slate-500">{pickLang(lang, { az: "Yalnız PENDING şəkillər üçün qərar verilə bilər. Rədd qərarı səbəb tələb edir.", en: "Only pending images can be decided. Rejection requires a reason.", ru: "Решение можно принять только по ожидающим фото. Для отклонения нужна причина." })}</p>
            {mediaReviewVenue.coverImageStatus === "PENDING" && (
              <div className="mt-4 space-y-3">
                <textarea value={mediaReviewReason} onChange={(event) => setMediaReviewReason(event.target.value)} maxLength={500} rows={3} placeholder={pickLang(lang, { az: "Rədd səbəbi (yalnız rədd zamanı tələb olunur)", en: "Rejection reason (required only when rejecting)", ru: "Причина отклонения (обязательна при отказе)" })} className="w-full rounded-xl border border-slate-200 bg-transparent p-3 text-sm dark:border-slate-700" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={mediaReviewBusy} onClick={() => void submitCoverImageDecision("APPROVE")} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{pickLang(lang, { az: "Təsdiqlə", en: "Approve", ru: "Одобрить" })}</button>
                  <button type="button" disabled={mediaReviewBusy || !mediaReviewReason.trim()} onClick={() => void submitCoverImageDecision("REJECT")} className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{pickLang(lang, { az: "Rədd et", en: "Reject", ru: "Отклонить" })}</button>
                </div>
              </div>
            )}
            {mediaReviewError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">{mediaReviewError}</p>}
            <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="text-sm font-bold">{pickLang(lang, { az: "Şəkil qərarlarının tarixçəsi", en: "Image decision history", ru: "История решений по фото" })}</h3>
              {mediaReviewBusy && <p className="mt-2 text-xs text-slate-500">{pickLang(lang, { az: "Yüklənir...", en: "Loading...", ru: "Загрузка..." })}</p>}
              {!mediaReviewBusy && mediaReviewHistory.length === 0 && <p className="mt-2 text-xs text-slate-500">{pickLang(lang, { az: "Qərar tarixçəsi yoxdur.", en: "No image decisions recorded.", ru: "История решений пуста." })}</p>}
              <ol className="mt-2 space-y-2">
                {mediaReviewHistory.map((event) => (
                  <li key={event.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                    <p className="font-bold">{event.action}: {event.previousStatus} → {event.newStatus}</p>
                    <p className="mt-1 text-slate-500">{event.actor.name} · {new Date(event.createdAt).toLocaleString()}</p>
                    {event.reason && <p className="mt-1 whitespace-pre-wrap">{event.reason}</p>}
                    <a href={event.imageUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-blue-700 underline dark:text-blue-300">{pickLang(lang, { az: "Yoxlanmış şəkli aç", en: "Open reviewed image", ru: "Открыть проверенное фото" })}</a>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>
      )}

      {verificationAuditVenue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <section role="dialog" aria-modal="true" aria-label="Venue verification audit history" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{pickLang(lang, { az: "Verifikasiya tarixçəsi", en: "Verification history", ru: "История верификации" })}</h2>
                <p className="mt-1 text-sm text-slate-500">{verificationAuditVenue.name}</p>
              </div>
              <button type="button" onClick={() => setVerificationAuditVenue(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">
                {pickLang(lang, { az: "Bağla", en: "Close", ru: "Закрыть" })}
              </button>
            </div>
            {verificationAuditBusy ? (
              <p className="py-8 text-center text-sm text-slate-500">{pickLang(lang, { az: "Yüklənir...", en: "Loading...", ru: "Загрузка..." })}</p>
            ) : verificationAuditError ? (
              <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">{verificationAuditError}</p>
            ) : verificationAuditItems.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">{pickLang(lang, { az: "Hələ verifikasiya qərarı qeydə alınmayıb.", en: "No verification decisions have been recorded.", ru: "Решения по верификации ещё не зарегистрированы." })}</p>
            ) : (
              <ol className="mt-5 space-y-3">
                {verificationAuditItems.map((event) => (
                  <li key={event.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{event.previousStatus} → {event.newStatus}</p>
                      <time className="text-xs text-slate-500">{new Date(event.createdAt).toLocaleString()}</time>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{pickLang(lang, { az: "Qərarı verən: ", en: "Reviewed by: ", ru: "Решение принял: " })}{event.actor.name} · {event.actor.id.slice(0, 8)}</p>
                    {event.reason && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">{event.reason}</p>}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}

    </div>
  );
}
