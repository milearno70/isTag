export const categoryLabels = {
  WEDDING_HALL: "Şadlıq sarayı",
  RESTAURANT: "Restoran",
  LOUNGE: "Lounge",
} as const;

/** Qəpiklə verilən məbləği AZN kimi göstərir. */
export const formatMoney = (qepik: number) => `${(qepik / 100).toFixed(2)} ₼`;

/** Qəpiklə verilən məbləği tam manat kimi göstərir (məs: 85 ₼). */
export const formatWholeAzn = (qepik: number) => `${Math.round(qepik / 100).toLocaleString("en-US")} ₼`;

/** Bakı vaxtı ilə bugünkü tarix: YYYY-MM-DD. */
export const todayInBaku = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku" }).format(now);

/** Bakı vaxtı ilə növbəti günlər üçün standart tarix (YYYY-MM-DD). */
export const defaultFutureDate = (daysAhead = 7, now = new Date()) => {
  const future = new Date(now.getTime() + daysAhead * 86_400_000);
  return todayInBaku(future);
};
