"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useApp } from "@/components/AppProvider";
import { HoldCountdown } from "@/components/HoldCountdown";
import type { components } from "@/lib/api/schema";
import { auth } from "@/lib/firebase";
import { completeFirestorePayment, getFirestoreReservation } from "@/lib/firestoreRepo";
import { formatMoney } from "@/lib/format";
import { pickLang } from "@/lib/i18n";

type Reservation = components["schemas"]["Reservation"];
type PaymentGatewayMode = { mode: "live" | "sandbox"; provider: "epoint" | "stripe" | "sandbox" };

const subscribeNoop = () => () => {};
function getReturnSearchSnapshot(): string {
  return typeof window !== "undefined" ? window.location.search : "";
}
function getReturnSearchServerSnapshot(): string {
  return "";
}

export default function PaymentGatewayPage() {
  const params = useParams<{ reservationId: string }>();
  const reservationId = params?.reservationId ?? "";
  const router = useRouter();
  const { lang, firebaseUser, authChecked } = useApp();
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [gateway, setGateway] = useState<PaymentGatewayMode>({ mode: "sandbox", provider: "sandbox" });
  const [verifyingReturn, setVerifyingReturn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lateRefundQueued, setLateRefundQueued] = useState(false);

  const returnSearch = useSyncExternalStore(
    subscribeNoop,
    getReturnSearchSnapshot,
    getReturnSearchServerSnapshot,
  );
  const returnParams = new URLSearchParams(returnSearch);
  const returnCancelledError =
    (returnParams.get("gateway") === "epoint" || returnParams.get("gateway") === "stripe") &&
    (returnParams.get("status") === "cancelled" || returnParams.get("status") === "error")
      ? pickLang(lang, {
          az: "Kart ödənişi ləğv edildi və ya tamamlanmadı. Hold vaxtı bitməyibsə yenidən cəhd edə bilərsiniz.",
          en: "Card payment was cancelled or failed. You may retry while the hold timer is still active.",
          ru: "Оплата картой отменена или не завершена. Попробуйте снова, пока действует холд.",
        })
      : null;
  const visibleError = error ?? returnCancelledError;

  useEffect(() => {
    fetch("/api/v1/providers/status", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ payment?: PaymentGatewayMode }>) : null))
      .then((data) => {
        if (data?.payment) {
          setGateway(data.payment);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!authChecked || !reservationId) return;
    let cancelled = false;
    const load = async () => {
      const fbUser = firebaseUser ?? auth.currentUser;
      if (fbUser) {
        const fsDoc = await getFirestoreReservation(reservationId).catch(() => null);
        if (fsDoc) {
          if (!cancelled) setReservation(fsDoc);
          return;
        }
      }
      const res = await fetch(`/api/v1/reservations/${encodeURIComponent(reservationId)}`, {
        cache: "no-store",
      }).catch(() => null);
      if (res?.ok && !cancelled) {
        const data = (await res.json()) as Reservation;
        setReservation(data);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [authChecked, firebaseUser, reservationId]);

  // Verify redirect return from Epoint or Stripe hosted checkout
  useEffect(() => {
    if (!authChecked || !reservationId || !returnSearch) return;
    const sp = new URLSearchParams(returnSearch);
    const returnedGateway = sp.get("gateway");
    if (returnedGateway !== "epoint" && returnedGateway !== "stripe") return;

    const returnedStatus = sp.get("status");
    const sessionId = sp.get("session_id") ?? undefined;
    if (returnedStatus === "cancelled" || returnedStatus === "error") return;
    if (returnedGateway === "stripe" && !sessionId) return;
    if (returnedGateway === "epoint" && returnedStatus !== "success") return;

    let cancelled = false;

    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setVerifyingReturn(true);
      setError(null);
      const fbUser = firebaseUser ?? auth.currentUser;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (fbUser) {
        const idToken = await fbUser.getIdToken().catch(() => "");
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch("/api/v1/payments/verify-return", {
        method: "POST",
        headers,
        body: JSON.stringify({
          reservationId,
          gateway: returnedGateway,
          sessionId,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        verified?: boolean;
        isFirestore?: boolean;
        message?: string;
      } | null;

      if (cancelled) return;
      if (!res.ok || !data?.verified) {
        setError(
          data?.message ??
            pickLang(lang, {
              az: "Ödəniş bank tərəfindən təsdiqlənmədi.",
              en: "Payment could not be verified with the provider.",
              ru: "Платёж не подтверждён платёжным шлюзом.",
            }),
        );
        return;
      }

      if (data.isFirestore && fbUser) {
        const fsOutcome = await completeFirestorePayment({
          reservationId,
          ownerId: fbUser.uid,
          outcome: "PAID",
        });
        if (cancelled) return;
        if (fsOutcome.outcome === "LATE_PAYMENT_REFUND_QUEUED") {
          setLateRefundQueued(true);
          setReservation((prev) => (prev ? { ...prev, status: "EXPIRED" } : prev));
          return;
        }
      }

      router.push(`/reservations/${encodeURIComponent(reservationId)}`);
    })
      .catch(() => {
        if (!cancelled) {
          setError(
            pickLang(lang, {
              az: "Ödəniş statusunu yoxlamaq mümkün olmadı.",
              en: "Unable to verify payment status.",
              ru: "Не удалось проверить статус платежа.",
            }),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setVerifyingReturn(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authChecked, firebaseUser, lang, reservationId, returnSearch, router]);

  const startLiveCheckout = async () => {
    setBusy(true);
    setError(null);
    try {
      const fbUser = firebaseUser ?? auth.currentUser;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (fbUser) {
        const idToken = await fbUser.getIdToken().catch(() => "");
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch("/api/v1/payments/checkout", {
        method: "POST",
        headers,
        body: JSON.stringify({ reservationId, lang }),
      });
      const data = (await res.json().catch(() => null)) as {
        mode?: "live" | "sandbox";
        redirectUrl?: string | null;
        message?: string;
      } | null;

      if (!res.ok) {
        setError(
          data?.message ??
            pickLang(lang, {
              az: "Ödəniş sessiyası başlana bilmədi.",
              en: "Unable to start payment session.",
              ru: "Не удалось создать платёжную сессию.",
            }),
        );
        return;
      }

      if (data?.mode === "live" && data.redirectUrl && data.redirectUrl.startsWith("https://")) {
        window.location.assign(data.redirectUrl);
        return;
      }

      await completeSandboxPayment("PAID");
    } catch {
      setError(
        pickLang(lang, {
          az: "Ödəniş şlüzünə qoşulmaq mümkün olmadı.",
          en: "Failed to connect to payment gateway.",
          ru: "Ошибка подключения к платёжному шлюзу.",
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const completeSandboxPayment = async (outcome: "PAID" | "FAILED") => {
    setBusy(true);
    setError(null);
    try {
      const fbUser = firebaseUser ?? auth.currentUser;
      if (fbUser) {
        const fsDoc = await getFirestoreReservation(reservationId).catch(() => null);
        if (fsDoc) {
          const result = await completeFirestorePayment({
            reservationId,
            ownerId: fbUser.uid,
            outcome,
          });
          if (result.outcome === "LATE_PAYMENT_REFUND_QUEUED") {
            setLateRefundQueued(true);
            setReservation((prev) => (prev ? { ...prev, status: "EXPIRED" } : prev));
            return;
          }
          router.push(`/reservations/${encodeURIComponent(reservationId)}`);
          return;
        }
      }

      const res = await fetch("/api/v1/payments/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reservationId, outcome }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setError(
          err.message ??
            pickLang(lang, {
              az: "Ödəniş əməliyyatı alınmadı.",
              en: "Payment operation failed.",
              ru: "Ошибка платежа.",
            }),
        );
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { lateRefundQueued?: boolean };
      if (data.lateRefundQueued) {
        setLateRefundQueued(true);
        setReservation((prev) => (prev ? { ...prev, status: "EXPIRED" } : prev));
        return;
      }
      router.push(`/reservations/${encodeURIComponent(reservationId)}`);
    } catch {
      setError(
        pickLang(lang, {
          az: "Ödəniş əməliyyatı alınmadı.",
          en: "Payment operation failed.",
          ru: "Ошибка платежа.",
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const providerLabel =
    gateway.provider === "epoint"
      ? "EPOINT (KAPİTAL BANK / ABB)"
      : gateway.provider === "stripe"
        ? "STRIPE CHECKOUT"
        : pickLang(lang, {
            az: "ÖDƏNİŞ ŞLÜZÜ (SANDBOX)",
            en: "PAYMENT GATEWAY (SANDBOX)",
            ru: "ПЛАТЁЖНЫЙ ШЛЮЗ (ПЕСОЧНИЦА)",
          });

  return (
    <div className="mx-auto max-w-md px-4 pt-12 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-md dark:border-slate-800 dark:bg-slate-900">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
          {providerLabel}
        </p>
        <h1 className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
          {pickLang(lang, {
            az: "Beh ödənişini təsdiqləyin",
            en: "Confirm Deposit Payment",
            ru: "Подтвердите оплату депозита",
          })}
        </h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {gateway.mode === "live"
            ? pickLang(lang, {
                az: "Təhlükəsiz bank səhifəsinə yönləndiriləcəksiniz. Qayıtdıqdan sonra ödəniş imzası yoxlanılır.",
                en: "You will be redirected to the secure card checkout. Signature and status are verified on return.",
                ru: "Вы будете перенаправлены на защищённую оплату картой с проверкой подписи при возврате.",
              })
            : pickLang(lang, {
                az: "Bank açarları (Epoint/Stripe) əlavə olunmadığı üçün Sandbox rejimi aktivdir; qayıtdıqdan sonra bron statusu bazadan yoxlanılır.",
                en: "Sandbox mode is active until Epoint/Stripe env keys are added; reservation status is verified against the database.",
                ru: "Активирован режим песочницы до добавления ключей Epoint/Stripe; статус проверяется в базе.",
              })}
        </p>

        {reservation && (
          <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-800/70">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white">{reservation.venueName}</span>
              <span className="text-slate-500 dark:text-slate-400">{reservation.date}</span>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400">
                {pickLang(lang, { az: "Ödəniləcək beh:", en: "Deposit due:", ru: "К оплате (депозит):" })}
              </span>
              <span className="text-sm font-extrabold text-[#153375] dark:text-[#F2B84B]">
                {formatMoney(reservation.quote.deposit)}
              </span>
            </div>
            {reservation.status === "HELD" && reservation.expiresAt && !lateRefundQueued && (
              <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 dark:border-slate-700">
                <span className="text-slate-500 dark:text-slate-400">
                  {pickLang(lang, { az: "Hold müddəti:", en: "Hold timer:", ru: "Таймер холда:" })}
                </span>
                <HoldCountdown expiresAt={reservation.expiresAt} />
              </div>
            )}
          </div>
        )}

        {verifyingReturn && (
          <div className="mt-4 rounded-xl bg-[#EEF3FC] p-3 text-xs font-semibold text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
            {pickLang(lang, {
              az: "Bankdan ödəniş təsdiqi yoxlanılır...",
              en: "Verifying payment confirmation with provider...",
              ru: "Проверка подтверждения платежа...",
            })}
          </div>
        )}

        {lateRefundQueued && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <p className="font-bold">
              {pickLang(lang, {
                az: "Hold müddəti bitib — Geri ödəniş növbəyə alındı",
                en: "Hold Expired — Refund Queued",
                ru: "Время холда истекло — Возврат поставлен в очередь",
              })}
            </p>
            <p className="mt-1">
              {pickLang(lang, {
                az: "15 dəqiqəlik hold vaxtı bitdiyi üçün bron EXPIRED edildi; gecikmiş ödəniş itmir və geri ödəniş (refund) növbəsinə əlavə olundu.",
                en: "The 15-minute hold expired so the reservation was marked EXPIRED; your late payment is not lost and has been queued for refund.",
                ru: "15-минутный холд истёк, бронь отмечена EXPIRED; поздний платёж не потерян и добавлен в очередь на возврат.",
              })}
            </p>
            <Link
              href={`/reservations/${encodeURIComponent(reservationId)}`}
              className="mt-3 inline-block rounded-lg bg-[#153375] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0E265A]"
            >
              {pickLang(lang, {
                az: "Rezervasiya detalına qayıt",
                en: "Back to reservation details",
                ru: "К деталям бронирования",
              })}
            </Link>
          </div>
        )}

        {visibleError && (
          <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
            {visibleError}
          </p>
        )}

        {!lateRefundQueued && (
          <div className="mt-6 space-y-2.5">
            {gateway.mode === "live" ? (
              <>
                <button
                  type="button"
                  disabled={busy || verifyingReturn}
                  onClick={() => void startLiveCheckout()}
                  className="w-full rounded-xl bg-[#153375] py-3 text-sm font-semibold text-white hover:bg-[#0E265A] disabled:opacity-60"
                >
                  {busy
                    ? pickLang(lang, { az: "Yönləndirilir...", en: "Redirecting...", ru: "Перенаправление..." })
                    : pickLang(lang, {
                        az: "Kart ilə ödənişə keç",
                        en: "Proceed to card checkout",
                        ru: "Перейти к оплате картой",
                      })}
                </button>
                <Link
                  href={`/reservations/${encodeURIComponent(reservationId)}`}
                  className="block w-full rounded-xl border border-slate-200 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  {pickLang(lang, {
                    az: "Ləğv et və geri qayıt",
                    en: "Cancel and return",
                    ru: "Отменить и вернуться",
                  })}
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy || verifyingReturn}
                  onClick={() => void completeSandboxPayment("PAID")}
                  className="w-full rounded-xl bg-[#153375] py-3 text-sm font-semibold text-white hover:bg-[#0E265A] disabled:opacity-60"
                >
                  {busy
                    ? pickLang(lang, { az: "İcra olunur...", en: "Processing...", ru: "Обработка..." })
                    : pickLang(lang, {
                        az: "Ödənişi tamamla (Uğurlu)",
                        en: "Complete payment (Success)",
                        ru: "Завершить оплату (Успешно)",
                      })}
                </button>

                <button
                  type="button"
                  disabled={busy || verifyingReturn}
                  onClick={() => void completeSandboxPayment("FAILED")}
                  className="w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  {pickLang(lang, {
                    az: "Ləğv et və geri qayıt",
                    en: "Cancel and return",
                    ru: "Отменить и вернуться",
                  })}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
