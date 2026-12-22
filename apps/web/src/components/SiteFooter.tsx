"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pickLang } from "@/lib/i18n";
import { venues } from "@/lib/mockData";
import { isValidAzPhone, isValidOtpCode } from "@/lib/reservation";
import { useApp, type User } from "./AppProvider";
import { BrandLogo } from "./BrandLogo";
import { SHOW_DEMO_HINTS } from "@/lib/demo";

export function SiteFooter() {
  const {
    lang,
    user,
    authBusy,
    signInWithGoogle,
    logout,
    profileOpen,
    setProfileOpen,
    completeOtpSuccess,
    partnerOpen,
    setPartnerOpen,
    favoriteIds,
    notify,
  } = useApp();

  const [partnerName, setPartnerName] = useState("");
  const [partnerPhone, setPartnerPhone] = useState("");
  const [partnerBusy, setPartnerBusy] = useState(false);
  const [partnerError, setPartnerError] = useState<string | null>(null);

  // OTP Modal state
  const [phoneInput, setPhoneInput] = useState(SHOW_DEMO_HINTS ? "+994501234567" : "");
  const [otpStep, setOtpStep] = useState<"phone" | "code">("phone");
  const [otpCode, setOtpCode] = useState("");
  const [resendTimer, setResendTimer] = useState(0);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpLiveSms, setOtpLiveSms] = useState(false);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  const favoriteVenues = venues.filter((v) => favoriteIds.includes(v.id));

  const handleRequestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setOtpError(null);
    const cleaned = phoneInput.replace(/\s+/g, "");
    if (!isValidAzPhone(cleaned)) {
      setOtpError(
        pickLang(lang, {
          az: "Nömrə +994XXXXXXXXX formatında olmalıdır (məs. +994501234567).",
          en: "Phone must match +994XXXXXXXXX (e.g. +994501234567).",
          ru: "Номер должен быть в формате +994XXXXXXXXX (напр. +994501234567).",
        }),
      );
      return;
    }

    setOtpBusy(true);
    try {
      const res = await fetch("/api/v1/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleaned }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        resendAfterSeconds?: number;
        smsSent?: boolean;
        message?: string;
      };
      if (!res.ok) {
        setOtpError(data.message ?? pickLang(lang, { az: "Kod göndərilmədi.", en: "Failed to send code.", ru: "Не удалось отправить код." }));
        return;
      }
      const isLive = Boolean(data.smsSent);
      setOtpLiveSms(isLive);
      setPhoneInput(cleaned);
      setOtpStep("code");
      setResendTimer(data.resendAfterSeconds ?? 60);
      notify(
        isLive
          ? pickLang(lang, {
              az: "Telefonunuza SMS təsdiq kodu göndərildi.",
              en: "Verification SMS sent to your phone.",
              ru: "SMS с кодом отправлено на ваш номер.",
            })
          : pickLang(lang, {
              az: SHOW_DEMO_HINTS ? "SMS təsdiq kodu göndərildi (Demo: 123456)" : "SMS təsdiq kodu göndərildi.",
              en: SHOW_DEMO_HINTS ? "OTP sent (Demo code: 123456)" : "OTP sent.",
              ru: SHOW_DEMO_HINTS ? "SMS-код отправлен (Демо: 123456)" : "SMS-код отправлен.",
            }),
      );
    } catch {
      setOtpError(pickLang(lang, {
        az: "Şəbəkə xətası: SMS kodu göndərilmədi. Yenidən cəhd edin.",
        en: "Network error: the verification code was not sent. Try again.",
        ru: "Ошибка сети: код не отправлен. Попробуйте ещё раз.",
      }));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError(null);
    if (!isValidOtpCode(otpCode)) {
      setOtpError(
        pickLang(lang, {
          az: "6 rəqəmli kodu daxil edin.",
          en: "Enter a valid 6-digit code.",
          ru: "Введите 6-значный код.",
        }),
      );
      return;
    }

    setOtpBusy(true);
    try {
      const res = await fetch("/api/v1/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneInput.replace(/\s+/g, ""), code: otpCode.trim() }),
      });
      const data = (await res.json().catch(() => null)) as (User & { message?: string }) | null;
      if (!res.ok || !data) {
        setOtpError(
          data?.message ??
            pickLang(lang, {
              az: "Kod yanlışdır və ya vaxtı bitib.",
              en: "Code is invalid or expired.",
              ru: "Код неверен или истёк.",
            }),
        );
        return;
      }
      setOtpCode("");
      setOtpStep("phone");
      notify(
        pickLang(lang, {
          az: "Uğurla daxil oldunuz!",
          en: "Signed in successfully!",
          ru: "Вы успешно вошли!",
        }),
      );
      completeOtpSuccess(data);
    } catch {
      setOtpError(pickLang(lang, {
        az: "Şəbəkə xətası: kod yoxlanılmadı. Yenidən cəhd edin.",
        en: "Network error: the code could not be verified. Try again.",
        ru: "Ошибка сети: код не удалось проверить. Попробуйте ещё раз.",
      }));
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <>
      <section className="mt-16 border-t border-slate-200/80 bg-[#F7F9FC] dark:border-slate-800 dark:bg-slate-900/60">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E9EFFB] text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <path d="M14 17.5h7M17.5 14v7" />
              </svg>
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {pickLang(lang, {
                  az: "Sizin məkanınız. Onların növbəti unudulmaz anı.",
                  en: "Your space. Their next unforgettable moment.",
                  ru: "Ваша площадка. Их следующий незабываемый праздник.",
                })}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pickLang(lang, {
                  az: "Azərbaycanın böyüyən seçilmiş məkanlar icmasına qoşulun.",
                  en: "Join Azerbaijan's growing community of exceptional venues.",
                  ru: "Присоединяйтесь к сообществу лучших площадок Азербайджана.",
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPartnerOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#153375]/40 bg-white px-4 py-2 text-xs font-semibold text-[#153375] transition hover:border-[#153375] hover:bg-[#153375] hover:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-[#153375]"
          >
            <span>
              {pickLang(lang, {
                az: "Məkan tərəfdaşı olun",
                en: "Become a venue partner",
                ru: "Стать партнёром",
              })}
            </span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </section>

      <footer className="border-t border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:px-6 dark:text-slate-400">
          <BrandLogo />
          <p>
            {pickLang(lang, {
              az: "Mənalı görüşlər üçün yaradılıb. © 2026 İS-TAG.",
              en: "Made for meaningful gatherings. © 2026 İS-TAG.",
              ru: "Создано для особенных событий. © 2026 İS-TAG.",
            })}
          </p>
          <nav className="flex gap-4">
            <Link href="/privacy" className="hover:underline">{pickLang(lang, { az: "Məxfilik", en: "Privacy", ru: "Конфиденциальность" })}</Link>
            <Link href="/terms" className="hover:underline">{pickLang(lang, { az: "Şərtlər", en: "Terms", ru: "Условия" })}</Link>
          </nav>
          <p className="font-medium text-slate-600 dark:text-slate-300">
            {pickLang(lang, {
              az: "Bakı, Azərbaycan · AZN ₼",
              en: "Baku, Azerbaijan · AZN ₼",
              ru: "Баку, Азербайджан · AZN ₼",
            })}
          </p>
        </div>
      </footer>

      {/* OTP Sign-in / Account Modal */}
      {profileOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {user
                  ? pickLang(lang, { az: "Şəxsi Kabinet", en: "Host Account", ru: "Личный кабинет" })
                  : pickLang(lang, { az: "SMS OTP ilə giriş", en: "Sign in with SMS OTP", ru: "Вход по SMS OTP" })}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  setOtpError(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            {user ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4 text-xs dark:bg-slate-800">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{user.name ?? "Host"}</p>
                    <p className="mt-0.5 text-slate-500">{user.phone}</p>
                  </div>
                  <span className="rounded-full bg-[#EEF3FC] px-2.5 py-0.5 text-[10px] font-bold text-[#153375] dark:bg-slate-900 dark:text-[#F2B84B]">
                    {user.role}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href={
                      user.role === "ADMIN"
                        ? "/admin"
                        : user.role === "PARTNER"
                          ? "/partner"
                          : "/reservations"
                    }
                    onClick={() => setProfileOpen(false)}
                    className="inline-flex items-center justify-center rounded-xl bg-[#153375] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
                  >
                    {user.role === "ADMIN"
                      ? pickLang(lang, { az: "Super Admin →", en: "Super Admin →", ru: "Админ-панель →" })
                      : user.role === "PARTNER"
                        ? pickLang(lang, { az: "Partnyor Paneli →", en: "Partner Panel →", ru: "Панель партнёра →" })
                        : pickLang(lang, { az: "Bronlarım →", en: "My Bookings →", ru: "Мои брони →" })}
                  </Link>
                  <button
                    type="button"
                    onClick={logout}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {pickLang(lang, { az: "Çıxış", en: "Sign out", ru: "Выйти" })}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {pickLang(lang, {
                    az: "Rezervasiya yaratmaq və ya partnyor panelinə daxil olmaq üçün nömrənizi təsdiqləyin.",
                    en: "Verify your +994 phone number to reserve venues or manage partner operations.",
                    ru: "Подтвердите номер +994 для бронирования или входа в панель партнёра.",
                  })}
                </p>

                {otpError && (
                  <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
                    {otpError}
                  </p>
                )}

                {otpStep === "phone" ? (
                  <div className="mt-4 space-y-3">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void signInWithGoogle()}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:hover:bg-slate-800"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                        <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.05 21.17 7.21 24 12 24z" />
                        <path fill="#FBBC05" d="M5.03 14.02c-.25-.73-.39-1.51-.39-2.32s.14-1.59.39-2.32V6.24H1.03C.37 7.56 0 9.04 0 11.7s.37 4.14 1.03 5.46l4-3.14z" />
                        <path fill="#EA4335" d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.83 1.03 6.96l4 3.14c.98-2.94 3.73-5.35 6.97-5.35z" />
                      </svg>
                      <span>
                        {authBusy
                          ? pickLang(lang, { az: "Qoşulur...", en: "Connecting...", ru: "Подключение..." })
                          : pickLang(lang, { az: "Google ilə daxil ol", en: "Continue with Google", ru: "Войти через Google" })}
                      </span>
                    </button>

                    <div className="relative flex items-center py-1">
                      <div className="grow border-t border-slate-200 dark:border-slate-800" />
                      <span className="mx-3 text-[11px] font-medium uppercase text-slate-400">
                        {pickLang(lang, { az: "və ya", en: "or", ru: "или" })}
                      </span>
                      <div className="grow border-t border-slate-200 dark:border-slate-800" />
                    </div>

                    <form onSubmit={handleRequestOtp} className="space-y-3">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {pickLang(lang, {
                          az: "Telefon nömrəsi (+994)",
                          en: "Phone number (+994)",
                          ru: "Номер телефона (+994)",
                        })}
                        <input
                          type="tel"
                          required
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value)}
                          placeholder="+994501234567"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                      {SHOW_DEMO_HINTS && (
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setPhoneInput("+994501234567")}
                          className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          {pickLang(lang, { az: "Demo Müştəri", en: "Demo Customer", ru: "Демо Клиент" })}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhoneInput("+994502223344")}
                          className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          {pickLang(lang, { az: "Demo Partnyor", en: "Demo Partner", ru: "Демо Партнёр" })}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhoneInput("+994509990000")}
                          className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          {pickLang(lang, { az: "Demo Admin", en: "Demo Admin", ru: "Демо Админ" })}
                        </button>
                      </div>
                      )}
                      <button
                        type="submit"
                        disabled={otpBusy}
                        className="w-full rounded-lg bg-[#153375] py-2.5 text-sm font-semibold text-white hover:bg-[#0E265A] disabled:opacity-60"
                      >
                        {otpBusy
                          ? pickLang(lang, { az: "Göndərilir...", en: "Sending...", ru: "Отправка..." })
                          : pickLang(lang, { az: "SMS kod göndər", en: "Send SMS code", ru: "Отправить SMS-код" })}
                      </button>
                    </form>
                  </div>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="mt-4 space-y-3">
                    <p className="rounded-lg bg-[#EEF3FC] px-3 py-2 text-xs text-[#153375] dark:bg-slate-800 dark:text-[#F2B84B]">
                      {otpLiveSms
                        ? pickLang(lang, {
                            az: `${phoneInput} nömrəsinə SMS təsdiq kodu göndərildi.`,
                            en: `Verification code sent via SMS to ${phoneInput}.`,
                            ru: `Код подтверждения отправлен по SMS на ${phoneInput}.`,
                          })
                        : pickLang(lang, {
                            az: `${phoneInput} nömrəsinə kod göndərildi.${SHOW_DEMO_HINTS ? " Demo kod: 123456" : ""}`,
                            en: `Code sent to ${phoneInput}.${SHOW_DEMO_HINTS ? " Demo code: 123456" : ""}`,
                            ru: `Код отправлен на ${phoneInput}.${SHOW_DEMO_HINTS ? " Демо-код: 123456" : ""}`,
                          })}
                    </p>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {pickLang(lang, {
                        az: "6 rəqəmli təsdiq kodu",
                        en: "6-digit verification code",
                        ru: "6-значный код подтверждения",
                      })}
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                        placeholder="000000"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg font-bold tracking-[0.35em] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={otpBusy}
                      className="w-full rounded-lg bg-[#153375] py-2.5 text-sm font-semibold text-white hover:bg-[#0E265A] disabled:opacity-60"
                    >
                      {otpBusy
                        ? pickLang(lang, { az: "Yoxlanılır...", en: "Verifying...", ru: "Проверка..." })
                        : pickLang(lang, { az: "Təsdiqlə və daxil ol", en: "Verify & sign in", ru: "Подтвердить и войти" })}
                    </button>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpStep("phone");
                          setOtpError(null);
                        }}
                        className="hover:underline"
                      >
                        {pickLang(lang, { az: "← Nömrəni dəyiş", en: "← Change phone", ru: "← Изменить номер" })}
                      </button>
                      <button
                        type="button"
                        disabled={resendTimer > 0 || otpBusy}
                        onClick={() => handleRequestOtp()}
                        className="font-semibold text-[#153375] disabled:text-slate-400 dark:text-[#F2B84B]"
                      >
                        {resendTimer > 0
                          ? pickLang(lang, {
                              az: `Yenidən göndər (${resendTimer}s)`,
                              en: `Resend (${resendTimer}s)`,
                              ru: `Повторить (${resendTimer}с)`,
                            })
                          : pickLang(lang, {
                              az: "Kodu yenidən göndər",
                              en: "Resend code",
                              ru: "Отправить повторно",
                            })}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}

            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {pickLang(lang, {
                  az: `Seçilmişlər (${favoriteVenues.length})`,
                  en: `Saved venues (${favoriteVenues.length})`,
                  ru: `Избранные (${favoriteVenues.length})`,
                })}
              </h3>
              {favoriteVenues.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  {pickLang(lang, {
                    az: "Hələ bəyənilmiş məkan yoxdur.",
                    en: "No saved venues yet.",
                    ru: "Пока нет избранных площадок.",
                  })}
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {favoriteVenues.map((v) => (
                    <li key={v.id}>
                      <Link
                        href={`/venues/${v.id}`}
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                      >
                        <span className="font-semibold text-slate-900 dark:text-white">{v.name}</span>
                        <span className="text-[#153375] dark:text-[#F2B84B]">{Math.round(v.minPerPerson / 100)} ₼</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {partnerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {pickLang(lang, {
                  az: "Məkan tərəfdaşı olun",
                  en: "Become a venue partner",
                  ru: "Стать партнёром площадки",
                })}
              </h2>
              <button
                type="button"
                onClick={() => setPartnerOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {pickLang(lang, {
                az: "Şadlıq sarayı, restoran və ya lounge məkanınızı İS-TAG kataloquna əlavə edin.",
                en: "List your wedding hall, garden, restaurant, or lounge on İS-TAG.",
                ru: "Добавьте ваш банкетный зал, ресторан или лаунж в каталог İS-TAG.",
              })}
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPartnerError(null);
                setPartnerBusy(true);
                try {
                  const res = await fetch("/api/v1/partner-applications", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      venueName: partnerName.trim(),
                      phone: partnerPhone.replace(/\s+/g, ""),
                    }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { message?: string };
                  if (!res.ok) {
                    setPartnerError(
                      data.message ??
                        pickLang(lang, {
                          az: "Müraciət göndərilmədi. Nömrəni +994XXXXXXXXX formatında daxil edin.",
                          en: "Failed to submit application. Use +994XXXXXXXXX format.",
                          ru: "Не удалось отправить заявку. Укажите номер в формате +994XXXXXXXXX.",
                        }),
                    );
                    return;
                  }
                  notify(
                    pickLang(lang, {
                      az: "Müraciətiniz qəbul edildi. Komandamız əlaqə saxlayacaq.",
                      en: "Partner request received. Our team will contact you shortly.",
                      ru: "Заявка принята. Наша команда скоро свяжется с вами.",
                    }),
                  );
                  setPartnerName("");
                  setPartnerPhone("");
                  setPartnerOpen(false);
                } catch {
                  setPartnerError(pickLang(lang, {
                    az: "Şəbəkə xətası: müraciət göndərilmədi. Yenidən cəhd edin.",
                    en: "Network error: the application was not sent. Try again.",
                    ru: "Ошибка сети: заявка не отправлена. Попробуйте ещё раз.",
                  }));
                } finally {
                  setPartnerBusy(false);
                }
              }}
              className="mt-4 space-y-3"
            >
              {partnerError && (
                <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200">
                  {partnerError}
                </p>
              )}
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {pickLang(lang, { az: "Məkanın adı", en: "Venue name", ru: "Название площадки" })}
                <input
                  required
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                  placeholder="e.g. Boulevard Grand Hall"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {pickLang(lang, { az: "Əlaqə nömrəsi", en: "Contact phone", ru: "Контактный телефон" })}
                <input
                  required
                  value={partnerPhone}
                  onChange={(e) => setPartnerPhone(e.target.value)}
                  placeholder="+994500000000"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <button
                type="submit"
                disabled={partnerBusy}
                className="w-full rounded-lg bg-[#153375] py-2.5 text-sm font-semibold text-white hover:bg-[#0E265A] disabled:opacity-60"
              >
                {partnerBusy
                  ? pickLang(lang, { az: "Göndərilir...", en: "Submitting...", ru: "Отправка..." })
                  : pickLang(lang, { az: "Müraciət göndər", en: "Submit application", ru: "Отправить заявку" })}
              </button>
            </form>
            <div className="mt-4 border-t border-slate-100 pt-3 text-center dark:border-slate-800">
              <Link
                href="/partner"
                onClick={() => setPartnerOpen(false)}
                className="text-xs font-semibold text-[#153375] hover:underline dark:text-[#F2B84B]"
              >
                {pickLang(lang, {
                  az: "Artıq tərəfdaşsınız? Partnyor panelinə keçin →",
                  en: "Already a partner? Open Partner Portal →",
                  ru: "Уже партнёр? Открыть панель партнёра →",
                })}
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
