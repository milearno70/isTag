import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { consumeRateLimit } from "@/lib/redisState";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function POST(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "AI köməkçidən istifadə etmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "AI tövsiyələri üçün PostgreSQL aktiv olmalıdır.", 503);

  const apiKey = process.env.AI_API_KEY?.trim();
  const endpoint = process.env.AI_CHAT_COMPLETIONS_URL?.trim() || "https://api.openai.com/v1/chat/completions";
  const model = process.env.AI_MODEL?.trim() || "gpt-4.1-mini";
  if (!apiKey) return error("AI_NOT_CONFIGURED", "AI xidməti hələ konfiqurasiya edilməyib.", 503);
  let endpointUrl: URL;
  try {
    endpointUrl = new URL(endpoint);
    if (endpointUrl.protocol !== "https:") return error("AI_CONFIG_INVALID", "AI endpoint HTTPS olmalıdır.", 503);
  } catch {
    return error("AI_CONFIG_INVALID", "AI endpoint URL düzgün deyil.", 503);
  }

  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  const question = body && typeof body === "object" && "question" in body && typeof body.question === "string"
    ? body.question.trim().slice(0, 800)
    : "";
  if (question.length < 5) return error("VALIDATION_ERROR", "Sual ən azı 5 simvol olmalıdır.", 422);

  let allowed: boolean;
  try {
    allowed = await consumeRateLimit(`assistant:${user.id}`, 8, 60);
  } catch {
    return error("RATE_LIMIT_UNAVAILABLE", "Sorğu limiti xidməti hazırda əlçatan deyil.", 503);
  }
  if (!allowed) return error("RATE_LIMITED", "Bir dəqiqədə maksimum 8 AI sorğusu göndərə bilərsiniz.", 429);

  const terms = question.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((term) => term.length >= 3).slice(0, 8);
  const where = {
    status: "APPROVED" as const,
    category: "RESTAURANT" as const,
    ...(terms.length ? {
      OR: terms.flatMap((term) => [
        { name: { contains: term, mode: "insensitive" as const } },
        { district: { contains: term, mode: "insensitive" as const } },
        { description: { contains: term, mode: "insensitive" as const } },
        { cuisineTags: { has: term } },
      ]),
    } : {}),
  };
  let venues = await prisma.venue.findMany({
    where,
    orderBy: [{ isVerified: "desc" }, { ratingAverage: "desc" }, { reviewCount: "desc" }],
    take: 8,
    select: {
      id: true, name: true, slug: true, district: true, address: true, description: true,
      cuisineTags: true, features: true, priceLevel: true, ratingAverage: true, reviewCount: true, isVerified: true,
    },
  });
  if (!venues.length) {
    venues = await prisma.venue.findMany({
      where: { status: "APPROVED", category: "RESTAURANT" },
      orderBy: [{ isVerified: "desc" }, { ratingAverage: "desc" }, { reviewCount: "desc" }],
      take: 8,
      select: {
        id: true, name: true, slug: true, district: true, address: true, description: true,
        cuisineTags: true, features: true, priceLevel: true, ratingAverage: true, reviewCount: true, isVerified: true,
      },
    });
  }

  const groundedVenues = venues.map((venue) => ({
    id: venue.id,
    name: venue.name,
    district: venue.district,
    address: venue.address,
    description: venue.description.slice(0, 400),
    cuisine: venue.cuisineTags,
    features: venue.features,
    priceLevel: venue.priceLevel,
    rating: Number(venue.ratingAverage),
    reviewCount: venue.reviewCount,
    verified: venue.isVerified,
  }));

  try {
    const response = await fetch(endpointUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        max_completion_tokens: 500,
        messages: [
          {
            role: "system",
            content: "You are the IS-TAG restaurant discovery assistant. Reply in the same language as the user. Recommend only restaurants present in the supplied JSON. Never invent opening hours, table availability, prices, menu items, or ratings. The supplied list is not a live availability check. If the question lacks a district, date, party size, cuisine, or budget needed for a useful recommendation, ask one concise follow-up. Be transparent when no matching venue data is available. Do not request payment details or sensitive personal data.",
          },
          {
            role: "user",
            content: `Question: ${question}\n\nApproved restaurant data (the only factual source you may use): ${JSON.stringify(groundedVenues)}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    if (!response.ok) return error("AI_PROVIDER_ERROR", "AI xidməti cavab vermədi. Bir az sonra yenidən cəhd edin.", 502);
    const result = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
    const answer = result.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) return error("AI_EMPTY_RESPONSE", "AI cavabı boş oldu.", 502);
    return NextResponse.json({ answer: answer.trim(), venues: groundedVenues });
  } catch {
    return error("AI_UNAVAILABLE", "AI xidməti hazırda əlçatan deyil.", 502);
  }
}
