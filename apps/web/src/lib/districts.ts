export const districts = [
  "Abşeron",
  "Binəqədi",
  "Xətai",
  "Xəzər",
  "Qaradağ",
  "Nərimanov",
  "Nəsimi",
  "Nizami",
  "Pirallahı",
  "Sabunçu",
  "Səbail",
  "Suraxanı",
  "Yasamal",
] as const;

export type District = (typeof districts)[number];

export const sortedDistricts: District[] = [...districts].sort((a, b) => a.localeCompare(b, "az"));

export function findDistrict(value: string | undefined): District | undefined {
  if (!value) return undefined;
  const normalized = value.toLocaleLowerCase("az");
  return districts.find((district) => district.toLocaleLowerCase("az") === normalized);
}
