"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { components } from "@/lib/api/schema";
import { auth } from "@/lib/firebase";
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  createFirestoreRefund,
  isBootstrappedAdminEmail,
  listFirestorePartnerApplications,
  listFirestorePayments,
  listFirestoreRefunds,
  listFirestoreUsers,
  updateFirestorePartnerApplication,
  updateFirestoreRefundStatus,
  updateFirestoreUserRole,
  type FirestorePaymentWithOwner,
  type StoredUserProfile,
} from "@/lib/firestoreRepo";
import { categoryLabels, formatMoney } from "@/lib/format";
import { pickLang } from "@/lib/i18n";
import { useApp } from "./AppProvider";

type AdminVenue = components["schemas"]["AdminVenue"];
type Payment = components["schemas"]["Payment"];
type Refund = components["schemas"]["Refund"];

const VENUE_STATUS_BADGE: Record<AdminVenue["status"], string> = {
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
};

const PAYMENT_STATUS_BADGE: Record<Payment["status"], string> = {
  PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  FAILED: "bg-rose-50 text-rose-700 border-rose-200",
  REFUNDED: "bg-slate-100 text-slate-600 border-slate-200",
};

const REFUND_STATUS_BADGE: Record<Refund["status"], string> = {
  DONE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  FAILED: "bg-rose-50 text-rose-700 border-rose-200",
};

type DangerModal =
  | { type: "APPROVE_VENUE"; venue: AdminVenue }
  | { type: "REJECT_VENUE"; venue: AdminVenue }
  | { type: "SET_COMMISSION"; venue: AdminVenue; bps: number }
  | { type: "CREATE_REFUND"; payment: Payment };

export function AdminDashboard() {
  const { lang, user, firebaseUser, authChecked, openOtpModal, logout, notify } = useApp();

  const [tab, setTab] = useState<"venues" | "payments" | "refunds" | "users">("venues");

  // Venues state
  const [venueStatus, setVenueStatus] = useState<"" | AdminVenue["status"]>("");
  const [venuePage, setVenuePage] = useState(1);
  const [venues, setVenues] = useState<AdminVenue[]>([]);
  const [firestoreVenueIds, setFirestoreVenueIds] = useState<Set<string>>(() => new Set());
  const [venuesTotal, setVenuesTotal] = useState(0);
  const [commissionDrafts, setCommissionDrafts] = useState<Record<string, string>>({});

  // Payments state
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"ALL" | Payment["status"]>("ALL");
  const [payments, setPayments] = useState<Payment[]>([]);
  const [fsPaymentOwnerMap, setFsPaymentOwnerMap] = useState<Record<string, string>>({});
  const [paymentsTotal, setPaymentsTotal] = useState(0);

  // Refunds state
  const [refundPage, setRefundPage] = useState(1);
  const [refundStatusFilter, setRefundStatusFilter] = useState<"ALL" | Refund["status"]>("ALL");
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [fsRefundIds, setFsRefundIds] = useState<Set<string>>(() => new Set());
  const [refundsTotal, setRefundsTotal] = useState(0);
  const [refundActionId, setRefundActionId] = useState<string | null>(null);

  // Users & Roles state
  const [fsUsers, setFsUsers] = useState<StoredUserProfile[]>([]);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, StoredUserProfile["role"]>>({});
  const [roleSavingUid, setRoleSavingUid] = useState<string | null>(null);

  // Modals & action state
  const [dangerModal, setDangerModal] = useState<DangerModal | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [refundAmountAzn, setRefundAmountAzn] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const pageSize = 8;
  const isAdmin = user?.role === "ADMIN";

  // Fetch admin venues + Firestore partner applications
  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    let cancelled = false;
    const params = new URLSearchParams({
      page: String(venuePage),
      pageSize: String(pageSize),
    });
    if (venueStatus) params.set("status", venueStatus);
    const fbUser = firebaseUser ?? auth.currentUser;
    const canReadFsApps = Boolean(fbUser && (isBootstrappedAdminEmail(fbUser.email) || isAdmin));

    Promise.all([
      fetch(`/api/v1/admin/venues?${params.toString()}`, { cache: "no-store" })
        .then((res) =>
          res.ok
            ? (res.json() as Promise<{ items: AdminVenue[]; total: number }>)
            : { items: [], total: 0 },
        )
        .catch(() => ({ items: [] as AdminVenue[], total: 0 })),
      canReadFsApps && fbUser
        ? listFirestorePartnerApplications(fbUser.uid, true).catch(() => [] as AdminVenue[])
        : Promise.resolve([] as AdminVenue[]),
    ])
      .then(([apiData, fsApps]) => {
        if (cancelled) return;
        const filteredFs = venueStatus ? fsApps.filter((v) => v.status === venueStatus) : fsApps;
        const fsSet = new Set(fsApps.map((v) => v.id));
        const merged = [...filteredFs, ...(apiData.items ?? []).filter((v) => !fsSet.has(v.id))];
        setFirestoreVenueIds(fsSet);
        setVenues(merged);
        setVenuesTotal(Math.max(apiData.total ?? 0, merged.length));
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
  }, [authChecked, firebaseUser, isAdmin, venueStatus, venuePage, refreshTick]);

  // Fetch payments (API + Firestore)
  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    let cancelled = false;
    const fbUser = firebaseUser ?? auth.currentUser;
    const canReadFs = Boolean(fbUser && (isBootstrappedAdminEmail(fbUser.email) || isAdmin));

    Promise.all([
      fetch(`/api/v1/admin/payments?page=${paymentPage}&pageSize=${pageSize}`, { cache: "no-store" })
        .then((res) =>
          res.ok
            ? (res.json() as Promise<{ items: Payment[]; total: number }>)
            : { items: [], total: 0 },
        )
        .catch(() => ({ items: [] as Payment[], total: 0 })),
      canReadFs ? listFirestorePayments().catch(() => [] as FirestorePaymentWithOwner[]) : Promise.resolve([] as FirestorePaymentWithOwner[]),
    ])
      .then(([apiData, fsPayments]) => {
        if (cancelled) return;
        const ownerMap: Record<string, string> = {};
        for (const fp of fsPayments) {
          ownerMap[fp.id] = fp.ownerId;
        }
        const fsSet = new Set(fsPayments.map((p) => p.id));
        const merged = [...fsPayments, ...(apiData.items ?? []).filter((p) => !fsSet.has(p.id))];
        setFsPaymentOwnerMap(ownerMap);
        setPayments(merged);
        setPaymentsTotal(Math.max(apiData.total ?? 0, merged.length));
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
  }, [authChecked, firebaseUser, isAdmin, paymentPage, refreshTick]);

  // Fetch refunds (API + Firestore)
  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    let cancelled = false;
    const fbUser = firebaseUser ?? auth.currentUser;
    const canReadFs = Boolean(fbUser && (isBootstrappedAdminEmail(fbUser.email) || isAdmin));

    Promise.all([
      fetch(`/api/v1/admin/refunds?page=${refundPage}&pageSize=${pageSize}`, { cache: "no-store" })
        .then((res) =>
          res.ok
            ? (res.json() as Promise<{ items: Refund[]; total: number }>)
            : { items: [], total: 0 },
        )
        .catch(() => ({ items: [] as Refund[], total: 0 })),
      canReadFs ? listFirestoreRefunds().catch(() => [] as Refund[]) : Promise.resolve([] as Refund[]),
    ])
      .then(([apiData, fsRefunds]) => {
        if (cancelled) return;
        const fsSet = new Set(fsRefunds.map((r) => r.id));
        const merged = [...fsRefunds, ...(apiData.items ?? []).filter((r) => !fsSet.has(r.id))];
        setFsRefundIds(fsSet);
        setRefunds(merged);
        setRefundsTotal(Math.max(apiData.total ?? 0, merged.length));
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
  }, [authChecked, firebaseUser, isAdmin, refundPage, refreshTick]);

  // Fetch Firestore users for role management
  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    const fbUser = firebaseUser ?? auth.currentUser;
    if (!fbUser) return;
    let cancelled = false;
    listFirestoreUsers()
      .then((list) => {
        if (!cancelled) setFsUsers(list);
      })
      .catch(() => {
        if (!cancelled) setFsUsers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [authChecked, firebaseUser, isAdmin, refreshTick]);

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

  const executeDangerAction = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!dangerModal) return;

      setActionBusy(true);
      try {
        if (dangerModal.type === "APPROVE_VENUE" || dangerModal.type === "REJECT_VENUE") {
          const decision = dangerModal.type === "APPROVE_VENUE" ? "APPROVE" : "REJECT";
          if (decision === "REJECT" && !rejectReason.trim()) {
            notify("Rədd səbəbi qeyd olunmalıdır.");
            return;
          }
          if (firestoreVenueIds.has(dangerModal.venue.id)) {
            await updateFirestorePartnerApplication(dangerModal.venue.id, {
              status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
              ...(decision === "REJECT" ? { rejectionReason: rejectReason.trim() } : {}),
            });
            notify(decision === "APPROVE" ? "Məkan təsdiqləndi" : "Məkan rədd edildi");
          } else {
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
              notify(data.message ?? "Əməliyyat icra olunmadı.");
              return;
            }
            notify(decision === "APPROVE" ? "Məkan təsdiqləndi" : "Məkan rədd edildi");
          }
        } else if (dangerModal.type === "SET_COMMISSION") {
          if (firestoreVenueIds.has(dangerModal.venue.id)) {
            await updateFirestorePartnerApplication(dangerModal.venue.id, {
              commissionBps: dangerModal.bps,
            });
            notify("Komissiya dərəcəsi yeniləndi");
          } else {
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
              notify(data.message ?? "Komissiya yenilənmədi.");
              return;
            }
            notify("Komissiya dərəcəsi yeniləndi");
          }
        } else if (dangerModal.type === "CREATE_REFUND") {
          const amountQepik = Math.round(Number(refundAmountAzn) * 100);
          if (!Number.isFinite(amountQepik) || amountQepik <= 0) {
            notify("Geri ödəniş məbləğini düzgün daxil edin.");
            return;
          }
          const fsOwnerId = fsPaymentOwnerMap[dangerModal.payment.id];
          if (fsOwnerId) {
            await createFirestoreRefund({
              paymentId: dangerModal.payment.id,
              ownerId: fsOwnerId,
              amount: amountQepik,
            });
            notify("Geri ödəniş (refund) tamamlandı");
          } else {
            const res = await fetch(
              `/api/v1/admin/payments/${encodeURIComponent(dangerModal.payment.id)}/refund`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ amount: amountQepik }),
              },
            );
            const data = (await res.json().catch(() => ({}))) as { message?: string };
            if (!res.ok) {
              notify(data.message ?? "Refund icra olunmadı.");
              return;
            }
            notify("Geri ödəniş (refund) tamamlandı");
          }
        }

        setDangerModal(null);
        setRejectReason("");
        setRefundAmountAzn("");
        setRefreshTick((t) => t + 1);
      } catch {
        notify("Əməliyyat icra olunmadı.");
      } finally {
        setActionBusy(false);
      }
    },
    [dangerModal, firestoreVenueIds, fsPaymentOwnerMap, notify, refundAmountAzn, rejectReason],
  );

  const handleSaveUserRole = async (targetUser: StoredUserProfile) => {
    const nextRole = roleDrafts[targetUser.uid] ?? targetUser.role;
    if (nextRole === targetUser.role) return;
    if (targetUser.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
      notify(
        pickLang(lang, {
          az: "Əsas Admin hesabının rolu dəyişdirilə bilməz.",
          en: "Bootstrapped Admin role cannot be modified.",
          ru: "Роль основного администратора нельзя изменить.",
        }),
      );
      return;
    }
    setRoleSavingUid(targetUser.uid);
    try {
      await updateFirestoreUserRole(targetUser.uid, nextRole);
      notify(
        pickLang(lang, {
          az: `${targetUser.name} üçün rol yeniləndi: ${nextRole}`,
          en: `Updated role for ${targetUser.name} to ${nextRole}`,
          ru: `Роль для ${targetUser.name} обновлена: ${nextRole}`,
        }),
      );
      setRefreshTick((t) => t + 1);
    } catch {
      notify(
        pickLang(lang, {
          az: "Rol yenilənmədi.",
          en: "Failed to update role.",
          ru: "Не удалось обновить роль.",
        }),
      );
    } finally {
      setRoleSavingUid(null);
    }
  };

  const handleResolveRefund = async (refundId: string, nextStatus: "DONE" | "FAILED") => {
    setRefundActionId(refundId);
    try {
      await updateFirestoreRefundStatus(refundId, nextStatus);
      notify(
        nextStatus === "DONE"
          ? pickLang(lang, {
              az: "Geri ödəniş tamamlandı",
              en: "Refund marked completed",
              ru: "Возврат выполнен",
            })
          : pickLang(lang, {
              az: "Refund statusu FAILED edildi",
              en: "Refund marked failed",
              ru: "Возврат отклонён",
            }),
      );
      setRefreshTick((t) => t + 1);
    } catch {
      notify(
        pickLang(lang, {
          az: "Refund yenilənmədi.",
          en: "Failed to update refund.",
          ru: "Не удалось обновить возврат.",
        }),
      );
    } finally {
      setRefundActionId(null);
    }
  };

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
          <p className="mt-3 rounded-xl bg-[#EEF3FC] px-3 py-2 text-xs font-medium text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
            Demo Admin: <strong>+994509990000</strong> · OTP: <strong>123456</strong>
          </p>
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
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Demo Admin: <strong>+994509990000</strong> (OTP: 123456)
          </p>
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
              ["users", pickLang(lang, { az: `İstifadəçilər (${fsUsers.length})`, en: `Users (${fsUsers.length})`, ru: `Пользователи (${fsUsers.length})` })],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-4 py-1.5 transition ${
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
              {lang === "az" ? "Məkan Verifikasiyası və Komissiya" : "Venue Verification & Commissions"}
            </h2>
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {(
                [
                  ["", "Hamısı"],
                  ["PENDING", "Gözləyənlər"],
                  ["APPROVED", "Təsdiqlənənlər"],
                  ["REJECTED", "Rədd edilənlər"],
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
                  <th className="py-2.5 pr-4">Məkan</th>
                  <th className="py-2.5 pr-4">Kateqoriya</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Komissiya (%)</th>
                  <th className="py-2.5 text-right">Əməliyyatlar</th>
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
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={100}
                            aria-label={`${v.name} komissiyası`}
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
                                notify("Komissiya 0% ilə 100% arasında olmalıdır.");
                                return;
                              }
                              setDangerModal({ type: "SET_COMMISSION", venue: v, bps });
                            }}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-[#153375] hover:bg-slate-50 dark:border-slate-700 dark:text-[#F2B84B]"
                          >
                            Saxla
                          </button>
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {v.status !== "APPROVED" && (
                            <button
                              type="button"
                              onClick={() => setDangerModal({ type: "APPROVE_VENUE", venue: v })}
                              className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
                            >
                              Təsdiqlə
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
                              Rədd et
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
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Əvvəlki
              </button>
              <span className="font-semibold">
                {venuePage} / {venuePages}
              </span>
              <button
                type="button"
                disabled={venuePage >= venuePages}
                onClick={() => setVenuePage((p) => Math.min(venuePages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Növbəti
              </button>
            </div>
          )}
        </section>
      )}

      {tab === "payments" && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {lang === "az" ? "Ödəniş Əməliyyatları" : "Payments Ledger"}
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
                  {st === "ALL" ? "Hamısı" : st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4">Ödəniş ID</th>
                  <th className="py-2.5 pr-4">Rezervasiya ID</th>
                  <th className="py-2.5 pr-4">Məbləğ</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Tarix</th>
                  <th className="py-2.5 text-right">Refund</th>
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
                      {p.status === "PAID" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRefundAmountAzn(String(Math.round(p.amount / 100)));
                            setDangerModal({ type: "CREATE_REFUND", payment: p });
                          }}
                          className="rounded-lg border border-rose-200 px-3 py-1 font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900"
                        >
                          Refund et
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
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Əvvəlki
              </button>
              <span className="font-semibold">
                {paymentPage} / {paymentPages}
              </span>
              <button
                type="button"
                disabled={paymentPage >= paymentPages}
                onClick={() => setPaymentPage((p) => Math.min(paymentPages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Növbəti
              </button>
            </div>
          )}
        </section>
      )}

      {tab === "refunds" && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {lang === "az" ? "Geri Ödəniş (Refund) Cədvəli" : "Refunds Ledger"}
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
                  {st === "ALL" ? "Hamısı" : st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4">Refund ID</th>
                  <th className="py-2.5 pr-4">Ödəniş ID</th>
                  <th className="py-2.5 pr-4">Məbləğ</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Tarix</th>
                  <th className="py-2.5 text-right">{pickLang(lang, { az: "Əməliyyat", en: "Action", ru: "Действие" })}</th>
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
                    <td className="py-3 pr-4 text-slate-500">{r.createdAt.slice(0, 10)}</td>
                    <td className="py-3 text-right">
                      {r.status === "PENDING" && fsRefundIds.has(r.id) ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={refundActionId === r.id}
                            onClick={() => void handleResolveRefund(r.id, "DONE")}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {pickLang(lang, { az: "Tamamla", en: "Approve", ru: "Выполнить" })}
                          </button>
                          <button
                            type="button"
                            disabled={refundActionId === r.id}
                            onClick={() => void handleResolveRefund(r.id, "FAILED")}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900"
                          >
                            {pickLang(lang, { az: "İmtina", en: "Fail", ru: "Отклонить" })}
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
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
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Əvvəlki
              </button>
              <span className="font-semibold">
                {refundPage} / {refundPages}
              </span>
              <button
                type="button"
                disabled={refundPage >= refundPages}
                onClick={() => setRefundPage((p) => Math.min(refundPages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Növbəti
              </button>
            </div>
          )}
        </section>
      )}

      {tab === "users" && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {pickLang(lang, {
                  az: "İstifadəçilər və Rol İdarəetməsi",
                  en: "Users & Role Management",
                  ru: "Пользователи и управление ролями",
                })}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {pickLang(lang, {
                  az: "Google hesabı ilə daxil olan istifadəçilərə PARTNER və ya ADMIN rolu təyin edin.",
                  en: "Assign PARTNER or ADMIN roles to Google-authenticated accounts.",
                  ru: "Назначайте роли PARTNER или ADMIN пользователям Google-авторизации.",
                })}
              </p>
            </div>
          </div>

          {fsUsers.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              {pickLang(lang, {
                az: "Qeydiyyatlı Google istifadəçisi tapılmadı (və ya Admin Google girişi tələb olunur).",
                en: "No Firestore users found (sign in with Admin Google account to manage roles).",
                ru: "Пользователи Firestore не найдены.",
              })}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-4">{pickLang(lang, { az: "Ad", en: "Name", ru: "Имя" })}</th>
                    <th className="py-2.5 pr-4">Email</th>
                    <th className="py-2.5 pr-4">{pickLang(lang, { az: "Cari rol", en: "Current role", ru: "Текущая роль" })}</th>
                    <th className="py-2.5 text-right">{pickLang(lang, { az: "Rol təyini", en: "Assign role", ru: "Назначить роль" })}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {fsUsers.map((u) => {
                    const isRootAdmin = u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                    const draft = roleDrafts[u.uid] ?? u.role;
                    const saving = roleSavingUid === u.uid;
                    return (
                      <tr key={u.uid}>
                        <td className="py-3 pr-4 font-bold text-slate-900 dark:text-white">{u.name}</td>
                        <td className="py-3 pr-4 text-slate-500">{u.email}</td>
                        <td className="py-3 pr-4">
                          <span className="inline-block rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <select
                              aria-label={`${u.email} rolu`}
                              disabled={isRootAdmin || saving}
                              value={draft}
                              onChange={(e) =>
                                setRoleDrafts((prev) => ({
                                  ...prev,
                                  [u.uid]: e.target.value as StoredUserProfile["role"],
                                }))
                              }
                              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950 disabled:opacity-60"
                            >
                              <option value="CUSTOMER">CUSTOMER</option>
                              <option value="PARTNER">PARTNER</option>
                              <option value="ADMIN">ADMIN</option>
                            </select>
                            <button
                              type="button"
                              disabled={isRootAdmin || saving || draft === u.role}
                              onClick={() => void handleSaveUserRole(u)}
                              className="rounded-lg bg-[#153375] px-3 py-1 font-semibold text-white hover:bg-[#0E265A] disabled:opacity-40"
                            >
                              {saving
                                ? "..."
                                : pickLang(lang, { az: "Saxla", en: "Save", ru: "Сохранить" })}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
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
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {dangerModal.type === "APPROVE_VENUE" && "Məkanı təsdiqləmək?"}
              {dangerModal.type === "REJECT_VENUE" && "Məkanı rədd etmək?"}
              {dangerModal.type === "SET_COMMISSION" && "Komissiyanı dəyişmək?"}
              {dangerModal.type === "CREATE_REFUND" && "Geri ödənişi (Refund) təsdiqləyin"}
            </h2>

            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {dangerModal.type === "APPROVE_VENUE" &&
                `"${dangerModal.venue.name}" məkanı kataloqda aktiv ediləcək.`}
              {dangerModal.type === "REJECT_VENUE" &&
                `"${dangerModal.venue.name}" məkanı rədd ediləcək. Səbəbi daxil edin:`}
              {dangerModal.type === "SET_COMMISSION" &&
                `"${dangerModal.venue.name}" üçün yeni komissiya dərəcəsi ${(dangerModal.bps / 100).toFixed(2)}% (${dangerModal.bps} bps) olacaq.`}
              {dangerModal.type === "CREATE_REFUND" &&
                `Ödəniş məbləği: ${formatMoney(dangerModal.payment.amount)}. Geri qaytarılacaq məbləği (AZN) daxil edin:`}
            </p>

            {dangerModal.type === "REJECT_VENUE" && (
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Məs. Sənədlər və lisenziya məlumatı natamamdır."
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
                Ləğv et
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
                {actionBusy ? "İcra edilir..." : "Təsdiqlə"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
