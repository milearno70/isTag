import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

function error(code: string, message: string, status: number) {
  return NextResponse.json({ code, message, details: [] }, { status });
}

export async function GET(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Bildiriş seçimlərini görmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Bildiriş seçimləri üçün PostgreSQL aktiv olmalıdır.", 503);
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true, isVerified: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "İstifadəçi tapılmadı.", 404);
  const preference = await prisma.notificationPreference.findUnique({
    where: { userId: dbUser.id },
    select: { smsEnabled: true, smsConsentAt: true, smsConsentSource: true },
  });
  return NextResponse.json({
    phoneVerified: dbUser.isVerified,
    smsEnabled: preference?.smsEnabled ?? false,
    smsConsentAt: preference?.smsConsentAt?.toISOString() ?? null,
    smsConsentSource: preference?.smsConsentSource ?? null,
  });
}

export async function PATCH(request: NextRequest) {
  const user = await getRequestAppUser(request);
  if (!user) return error("UNAUTHORIZED", "Bildiriş seçimlərini dəyişmək üçün daxil olun.", 401);
  if (!isPrismaPersistenceEnabled()) return error("PERSISTENCE_DISABLED", "Bildiriş seçimləri üçün PostgreSQL aktiv olmalıdır.", 503);
  let body: unknown;
  try { body = await request.json(); } catch { return error("BAD_REQUEST", "Yanlış JSON.", 400); }
  if (!body || typeof body !== "object" || typeof (body as Record<string, unknown>).smsEnabled !== "boolean") {
    return error("VALIDATION_ERROR", "smsEnabled boolean dəyəri tələb olunur.", 422);
  }

  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true, isVerified: true } });
  if (!dbUser) return error("USER_NOT_FOUND", "İstifadəçi tapılmadı.", 404);
  const enabled = (body as { smsEnabled: boolean }).smsEnabled;
  if (enabled && !dbUser.isVerified) {
    return error("PHONE_NOT_VERIFIED", "SMS bildirişlərini aktivləşdirmək üçün telefon nömrəniz təsdiqlənməlidir.", 409);
  }

  const preference = await prisma.$transaction(async (tx) => {
    const previous = await tx.notificationPreference.findUnique({
      where: { userId: dbUser.id },
      select: { smsEnabled: true, smsConsentAt: true, smsConsentSource: true },
    });
    const wasEnabled = previous?.smsEnabled ?? false;
    const consentAt = enabled
      ? (wasEnabled ? previous?.smsConsentAt ?? new Date() : new Date())
      : null;
    const consentSource = enabled
      ? (wasEnabled ? previous?.smsConsentSource ?? "account_settings" : "account_settings")
      : null;

    const updated = await tx.notificationPreference.upsert({
      where: { userId: dbUser.id },
      create: {
        userId: dbUser.id,
        smsEnabled: enabled,
        smsConsentAt: consentAt,
        smsConsentSource: consentSource,
      },
      update: {
        smsEnabled: enabled,
        smsConsentAt: consentAt,
        smsConsentSource: consentSource,
      },
      select: { smsEnabled: true, smsConsentAt: true, smsConsentSource: true },
    });

    if (wasEnabled !== enabled) {
      await tx.notificationConsentAudit.create({
        data: {
          userId: dbUser.id,
          action: enabled ? "GRANTED" : "REVOKED",
          source: "account_settings",
        },
      });
    }

    if (!enabled) {
      await tx.notificationDelivery.updateMany({
        where: {
          channel: "SMS",
          status: "PENDING",
          notification: { userId: dbUser.id },
        },
        data: {
          status: "CANCELLED",
          lockedAt: null,
          lastError: "RECIPIENT_OPTED_OUT",
        },
      });
    }
    return updated;
  });
  return NextResponse.json({
    smsEnabled: preference.smsEnabled,
    smsConsentAt: preference.smsConsentAt?.toISOString() ?? null,
    smsConsentSource: preference.smsConsentSource,
  });
}
