import { NextResponse } from "next/server";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";
import { pingRedis } from "@/lib/redisState";
import { getPaymentGatewayStatus } from "@/lib/paymentGateway";
import { getSmsGatewayStatus, getSmsNotificationDeliveryStatus } from "@/lib/smsGateway";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!isPrismaPersistenceEnabled()) {
      return NextResponse.json({ status: "not_ready", reason: "database_persistence_disabled" }, { status: 503 });
    }

    await prisma.$queryRaw`SELECT 1`;

    const redis = await pingRedis();
    if (!redis.configured || !redis.ok) {
      return NextResponse.json({ status: "not_ready", reason: "redis_unavailable" }, { status: 503 });
    }

    const payment = getPaymentGatewayStatus();
    const sms = getSmsGatewayStatus();
    const notificationDelivery = getSmsNotificationDeliveryStatus();
    if (payment.mode !== "live" || sms.mode !== "live") {
      return NextResponse.json({ status: "not_ready", reason: "provider_not_configured" }, { status: 503 });
    }

    if (notificationDelivery.mode !== "live") {
      return NextResponse.json({ status: "not_ready", reason: "notification_delivery_not_configured" }, { status: 503 });
    }

    const paymentWebhookConfigured =
      payment.provider === "stripe"
        ? Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim())
        : payment.provider === "epoint"
          ? Boolean(process.env.EPOINT_PRIVATE_KEY?.trim())
          : false;
    if (!paymentWebhookConfigured) {
      return NextResponse.json({ status: "not_ready", reason: "payment_webhook_not_configured" }, { status: 503 });
    }

    let appOrigin: URL;
    try {
      appOrigin = new URL(process.env.APP_URL ?? "");
    } catch {
      return NextResponse.json({ status: "not_ready", reason: "application_or_cron_configuration_missing" }, { status: 503 });
    }
    const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
    if (
      appOrigin.protocol !== "https:" ||
      appOrigin.username ||
      appOrigin.password ||
      appOrigin.pathname !== "/" ||
      appOrigin.search ||
      appOrigin.hash ||
      !cronSecret ||
      Buffer.byteLength(cronSecret, "utf8") < 32
    ) {
      return NextResponse.json({ status: "not_ready", reason: "application_or_cron_configuration_missing" }, { status: 503 });
    }

    const otpSecret = process.env.OTP_HMAC_SECRET?.trim() ?? "";
    if (sms.provider !== "twilio_verify" && (!otpSecret || Buffer.byteLength(otpSecret, "utf8") < 32)) {
      return NextResponse.json({ status: "not_ready", reason: "otp_secret_not_configured" }, { status: 503 });
    }

    return NextResponse.json(
      { status: "ready", dependencies: { database: "ok", redis: "ok", payment: payment.provider, sms: sms.provider, smsNotifications: notificationDelivery.provider } },
      { status: 200 },
    );
  } catch {
    return NextResponse.json({ status: "not_ready", reason: "configuration_or_dependency_error" }, { status: 503 });
  }
}
