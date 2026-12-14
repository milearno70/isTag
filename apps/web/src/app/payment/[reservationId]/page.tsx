"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppProvider";
import { pickLang } from "@/lib/i18n";

export default function PaymentGatewayPage() {
  const params = useParams<{ reservationId: string }>();
  const reservationId = params?.reservationId ?? "";
  const router = useRouter();
  const { lang } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const completePayment = async (outcome: "PAID" | "FAILED") => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/payments/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reservationId, outcome }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setError(err.message ?? pickLang(lang, { az: "Ödəniş əməliyyatı alınmadı.", en: "Payment operation failed.", ru: "Ошибка платежа." }));
        return;
      }
      router.push(`/reservations/${encodeURIComponent(reservationId)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 pt-12 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-md dark:border-slate-800 dark:bg-slate-900">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">
          {pickLang(lang, {
            az: "ÖDƏNİŞ ŞLÜZÜ (DEMO)",
            en: "PAYMENT GATEWAY (DEMO)",
            ru: "ПЛАТЁЖНЫЙ ШЛЮЗ (ДЕМО)",
          })}
        </p>
        <h1 className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
          {pickLang(lang, {
            az: "Beh ödənişini təsdiqləyin",
            en: "Confirm Deposit Payment",
            ru: "Подтвердите оплату депозита",
          })}
        </h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {pickLang(lang, {
            az: "Qayıtdıqdan sonra bronun statusu birbaşa serverdən sorğulanacaq.",
            en: "Upon return, reservation status is verified directly from the server.",
            ru: "После возврата статус бронирования проверяется напрямую на сервере.",
          })}
        </p>

        {error && (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-200">
            {error}
          </p>
        )}

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => completePayment("PAID")}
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
            disabled={busy}
            onClick={() => completePayment("FAILED")}
            className="w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            {pickLang(lang, {
              az: "Ləğv et və geri qayıt",
              en: "Cancel and return",
              ru: "Отменить и вернуться",
            })}
          </button>
        </div>
      </div>
    </div>
  );
}
