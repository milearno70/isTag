import { describe, expect, it } from "vitest";
import { calculateLocalQuote, type Menu } from "./quote";

const sampleMenu: Menu = {
  packages: [
    {
      id: "00000000-0000-4000-8000-000000001001",
      name: "Standard Banquet",
      type: "STANDARD",
      pricePerPerson: 8500, // 85.00 AZN
      dishes: [
        {
          id: "00000000-0000-4000-8000-000000002001",
          name: "Şah Plov",
          category: "İsti yemək",
          pricePerPerson: 1800,
          available: true,
        },
        {
          id: "00000000-0000-4000-8000-000000002002",
          name: "Paytaxt salatı",
          category: "Salat",
          pricePerPerson: 600,
          available: true,
        },
      ],
    },
  ],
  extras: [
    {
      id: "00000000-0000-4000-8000-000000003001",
      name: "Quzu Sac",
      category: "İsti yemək",
      pricePerPerson: 2400, // +600 delta when swapping Şah Plov
      available: true,
    },
    {
      id: "00000000-0000-4000-8000-000000003002",
      name: "Şokolad fontanı",
      category: "Desert",
      pricePerPerson: 500,
      available: true,
    },
    {
      id: "00000000-0000-4000-8000-000000003003",
      name: "Mövsümdənkənar meyvə",
      category: "Desert",
      pricePerPerson: 700,
      available: false,
    },
  ],
};

const hallId = "00000000-0000-4000-8000-000000000101";
const packageId = "00000000-0000-4000-8000-000000001001";

describe("calculateLocalQuote", () => {
  it("baza menyu üçün adambaşı, yekun və 20% beh hesablayır", () => {
    const quote = calculateLocalQuote(sampleMenu, {
      hallId,
      packageId,
      guests: 100,
      swaps: [],
      extraDishIds: [],
    });
    expect(quote).toEqual({
      perPerson: 8500,
      total: 850000,
      deposit: 170000,
      currency: "AZN",
    });
  });

  it("yemək dəyişdirmə (swap) və əlavələri düzgün hesablayır", () => {
    const quote = calculateLocalQuote(sampleMenu, {
      hallId,
      packageId,
      guests: 150,
      swaps: [
        {
          removeDishId: "00000000-0000-4000-8000-000000002001",
          addDishId: "00000000-0000-4000-8000-000000003001",
        },
      ],
      extraDishIds: ["00000000-0000-4000-8000-000000003002"],
    });
    // 8500 + (2400 - 1800) + 500 = 9600 qepik
    expect(quote).toEqual({
      perPerson: 9600,
      total: 1440000,
      deposit: 288000,
      currency: "AZN",
    });
  });

  it("təkrarlanan extra ID-ləri və əlçatan olmayan yeməkləri saymır", () => {
    const quote = calculateLocalQuote(sampleMenu, {
      hallId,
      packageId,
      guests: 10,
      swaps: [],
      extraDishIds: [
        "00000000-0000-4000-8000-000000003002",
        "00000000-0000-4000-8000-000000003002",
        "00000000-0000-4000-8000-000000003003",
      ],
    });
    expect(quote?.perPerson).toBe(9000);
    expect(quote?.total).toBe(90000);
  });

  it("yararsız qonaq sayı və ya naməlum paket üçün null qaytarır", () => {
    expect(
      calculateLocalQuote(sampleMenu, {
        hallId,
        packageId,
        guests: 0,
        swaps: [],
        extraDishIds: [],
      }),
    ).toBeNull();
    expect(
      calculateLocalQuote(sampleMenu, {
        hallId,
        packageId: "00000000-0000-4000-8000-999999999999",
        guests: 50,
        swaps: [],
        extraDishIds: [],
      }),
    ).toBeNull();
  });
});
