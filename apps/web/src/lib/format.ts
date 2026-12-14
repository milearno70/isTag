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
