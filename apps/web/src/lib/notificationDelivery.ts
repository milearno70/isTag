import { prisma } from "./prisma";

type ClaimedDelivery = {
  id: string;
  notification_id: string;
  recipient: string;
  title: string;
  body: string;
  attempts: number;
  locked_at: Date;
};

class ProviderError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
    this.name = "ProviderError";
  }
}

function isRetryableProviderStatus(status: number): boolean {
  // Rate limits and request timeouts are transient; other 4xx responses
  // indicate a rejected request/credential/recipient and need operator action.
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

type DeliveryResult = {
  attempted: number;
  delivered: number;
  retried: number;
  dead: number;
  skipped: boolean;
};

function retryDelayMs(attempt: number): number {
  return Math.min(60 * 60_000, 30_000 * 2 ** Math.max(0, attempt - 1));
}

async function sendWithTwilio(delivery: ClaimedDelivery): Promise<string | null> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  if (!accountSid || !authToken || !from) throw new Error("TWILIO_NOT_CONFIGURED");

  const endpoint = "https://api.twilio.com/2010-04-01/Accounts/" + encodeURIComponent(accountSid) + "/Messages.json";
  const form = new URLSearchParams({
    To: delivery.recipient,
    From: from,
    Body: (delivery.title + ": " + delivery.body).slice(0, 1500),
  });
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(accountSid + ":" + authToken).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form,
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json().catch(() => ({})) as { sid?: string; message?: string; code?: number };
  if (!response.ok) throw new ProviderError("TWILIO_" + (payload.code ?? response.status) + ": " + (payload.message ?? "SMS delivery failed"), isRetryableProviderStatus(response.status));
  return payload.sid ?? null;
}

async function sendWithWebhook(delivery: ClaimedDelivery): Promise<string | null> {
  const endpoint = process.env.SMS_WEBHOOK_URL?.trim();
  const token = process.env.SMS_WEBHOOK_TOKEN?.trim();
  if (!endpoint || !token) throw new Error("SMS_WEBHOOK_NOT_CONFIGURED");
  const url = new URL(endpoint);
  if (url.protocol !== "https:") throw new Error("SMS_WEBHOOK_REQUIRES_HTTPS");

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "Idempotency-Key": delivery.id,
    },
    body: JSON.stringify({
      deliveryId: delivery.id,
      notificationId: delivery.notification_id,
      to: delivery.recipient,
      title: delivery.title,
      body: delivery.body,
      channel: "SMS",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json().catch(() => ({})) as { messageId?: string; error?: string };
  if (!response.ok) throw new ProviderError("SMS_WEBHOOK_" + response.status + ": " + (payload.error ?? "SMS delivery failed"), isRetryableProviderStatus(response.status));
  return payload.messageId ?? null;
}

async function send(delivery: ClaimedDelivery): Promise<string | null> {
  const provider = process.env.SMS_PROVIDER?.trim().toLowerCase();
  if (provider === "twilio") return sendWithTwilio(delivery);
  if (provider === "webhook") return sendWithWebhook(delivery);
  throw new Error("SMS_PROVIDER_NOT_SUPPORTED");
}

export async function processNotificationDeliveries(batchSize = 25): Promise<DeliveryResult> {
  const provider = process.env.SMS_PROVIDER?.trim().toLowerCase();
  if (provider !== "twilio" && provider !== "webhook") {
    return { attempted: 0, delivered: 0, retried: 0, dead: 0, skipped: true };
  }
  // Configuration mistakes must not consume retry attempts or dead-letter valid jobs.
  if (provider === "twilio" && (
    !process.env.TWILIO_ACCOUNT_SID?.trim() ||
    !process.env.TWILIO_AUTH_TOKEN?.trim() ||
    !process.env.TWILIO_FROM_NUMBER?.trim()
  )) {
    return { attempted: 0, delivered: 0, retried: 0, dead: 0, skipped: true };
  }
  if (provider === "webhook") {
    try {
      const endpoint = new URL(process.env.SMS_WEBHOOK_URL ?? "");
      if (endpoint.protocol !== "https:" || !process.env.SMS_WEBHOOK_TOKEN?.trim()) {
        return { attempted: 0, delivered: 0, retried: 0, dead: 0, skipped: true };
      }
    } catch {
      return { attempted: 0, delivered: 0, retried: 0, dead: 0, skipped: true };
    }
  }

  const safeBatchSize = Math.max(1, Math.min(100, Math.trunc(batchSize)));
  const deliveries = await prisma.$queryRaw<ClaimedDelivery[]>\` 
    WITH ineligible AS (
      UPDATE notification_deliveries d
      SET status = 'CANCELLED',
          locked_at = NULL,
          last_error = 'RECIPIENT_OPTED_OUT_OR_UNVERIFIED',
          updated_at = CURRENT_TIMESTAMP
      FROM notifications n
      JOIN users u ON u.id = n.user_id
      LEFT JOIN notification_preferences p ON p.user_id = u.id
      WHERE d.notification_id = n.id
        AND d.channel = 'SMS'
        AND (
          (d.status = 'PENDING' AND d.available_at <= CURRENT_TIMESTAMP)
          OR
          (d.status = 'PROCESSING' AND d.locked_at <= CURRENT_TIMESTAMP - INTERVAL '5 minutes')
        )
        AND (
          u.is_verified IS NOT TRUE
          OR p.sms_enabled IS NOT TRUE
          OR p.sms_consent_at IS NULL
        )
      RETURNING d.id
    ),
    candidates AS (
      SELECT d.id
      FROM notification_deliveries d
      JOIN notifications n ON n.id = d.notification_id
      JOIN users u ON u.id = n.user_id
      JOIN notification_preferences p ON p.user_id = u.id
      WHERE (
        (d.status = 'PENDING' AND d.available_at <= CURRENT_TIMESTAMP)
        OR
        (d.status = 'PROCESSING' AND d.locked_at <= CURRENT_TIMESTAMP - INTERVAL '5 minutes')
      )
        AND d.channel = 'SMS'
        AND d.attempts < 5
        AND u.is_verified = TRUE
        AND p.sms_enabled = TRUE
        AND p.sms_consent_at IS NOT NULL
      ORDER BY d.available_at ASC, d.created_at ASC
      LIMIT ${safeBatchSize}
      FOR UPDATE OF d SKIP LOCKED
    )
    UPDATE notification_deliveries d
    SET status = 'PROCESSING',
        locked_at = CURRENT_TIMESTAMP,
        attempts = d.attempts + 1,
        updated_at = CURRENT_TIMESTAMP
    FROM candidates c, notifications n
    WHERE d.id = c.id
      AND n.id = d.notification_id
    RETURNING d.id, d.notification_id, d.recipient, n.title, n.body, d.attempts, d.locked_at
  \`

  const result: DeliveryResult = {
    attempted: deliveries.length,
    delivered: 0,
    retried: 0,
    dead: 0,
    skipped: false,
  };

  const concurrency = 5;
  for (let offset = 0; offset < deliveries.length; offset += concurrency) {
    const batch = deliveries.slice(offset, offset + concurrency);
    await Promise.all(batch.map(async (delivery) => {
      try {
        const providerMessageId = await send(delivery);
        const prismaResult = await prisma.notificationDelivery.updateMany({
          where: { id: delivery.id, status: "PROCESSING", lockedAt: delivery.locked_at },
          data: {
            status: "DELIVERED",
            deliveredAt: new Date(),
            lockedAt: null,
            providerMessageId,
            lastError: null,
          },
        });
        if (prismaResult.count > 0) result.delivered += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "UNKNOWN_DELIVERY_ERROR";
        const retryable = !(error instanceof ProviderError) || error.retryable;
        const terminal = delivery.attempts >= 5 || !retryable;
        const prismaResult = await prisma.notificationDelivery.updateMany({
          where: { id: delivery.id, status: "PROCESSING", lockedAt: delivery.locked_at },
          data: {
            status: terminal ? "DEAD" : "PENDING",
            availableAt: new Date(Date.now() + retryDelayMs(delivery.attempts)),
            lockedAt: null,
            lastError: message.slice(0, 1000),
          },
        });
        if (prismaResult.count > 0) {
          if (terminal) result.dead += 1;
          else result.retried += 1;
        }
      }
    }));
  }

  const exhausted = await prisma.notificationDelivery.updateMany({
    where: {
      status: "PROCESSING",
      attempts: { gte: 5 },
      lockedAt: { lte: new Date(Date.now() - 5 * 60_000) },
    },
    data: {
      status: "DEAD",
      lockedAt: null,
      lastError: "DELIVERY_WORKER_LEASE_EXPIRED_AFTER_MAX_ATTEMPTS",
    },
  });
  result.dead += exhausted.count;
  return result;
}
