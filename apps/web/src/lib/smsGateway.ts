import crypto from "node:crypto";

export type SmsProviderType = "twilio_verify" | "twilio" | "webhook" | "sandbox";

export interface SmsGatewayConfig {
  mode: "live" | "sandbox";
  provider: SmsProviderType;
}

/**
 * Twilio accepts either a phone number or an alphanumeric sender ID in the
 * Messages API. Keep the old variable as a backwards-compatible fallback.
 */
export function getTwilioSenderId(): string {
  return process.env.TWILIO_SENDER_ID?.trim() || process.env.TWILIO_FROM_NUMBER?.trim() || "";
}

export type SmsNotificationProviderType = "twilio" | "webhook" | "disabled";

export interface SmsNotificationDeliveryConfig {
  mode: "live" | "disabled";
  provider: SmsNotificationProviderType;
}

/**
 * OTP verification and transactional notification delivery are separate
 * capabilities. Twilio Verify can deliver OTPs, but it cannot send arbitrary
 * booking/update messages from the notification outbox.
 */
export function getSmsNotificationDeliveryStatus(): SmsNotificationDeliveryConfig {
  const configured = process.env.SMS_NOTIFICATION_PROVIDER?.trim().toLowerCase();
  const otpProvider = process.env.SMS_PROVIDER?.trim().toLowerCase();
  const provider = configured || (otpProvider === "twilio" || otpProvider === "webhook" ? otpProvider : "disabled");

  if (provider === "disabled") return { mode: "disabled", provider: "disabled" };

  if (provider === "twilio") {
    const configuredTwilio = Boolean(
      process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      getTwilioSenderId(),
    );
    return configuredTwilio
      ? { mode: "live", provider: "twilio" }
      : { mode: "disabled", provider: "disabled" };
  }

  if (provider === "webhook") {
    const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim() ?? "";
    const configuredWebhook = Boolean(
      webhookUrl &&
      isSafeHttpsWebhookUrl(webhookUrl) &&
      process.env.SMS_WEBHOOK_TOKEN?.trim(),
    );
    return configuredWebhook
      ? { mode: "live", provider: "webhook" }
      : { mode: "disabled", provider: "disabled" };
  }

  return { mode: "disabled", provider: "disabled" };
}

const RUNTIME_OTP_SECRET = crypto.randomBytes(32).toString("hex");

function getOtpSecret(): string {
  const configured = process.env.OTP_HMAC_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (!configured || Buffer.byteLength(configured, "utf8") < 32) {
      throw new Error("Production requires OTP_HMAC_SECRET with at least 32 bytes.");
    }
    return configured;
  }
  return configured || RUNTIME_OTP_SECRET;
}

export function hashOtpValue(phone: string, code: string): string {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(`${phone.trim()}:${code.trim()}`)
    .digest("hex");
}

export function verifyHashedOtp(phone: string, code: string, expectedHash: string): boolean {
  const candidate = hashOtpValue(phone, code);
  const a = Buffer.from(candidate, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function generateNumericOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function isSafeHttpsWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host === "169.254.169.254" ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getSmsGatewayStatus(): SmsGatewayConfig {
  const explicit = process.env.SMS_PROVIDER?.trim().toLowerCase();
  const hasTwilioCreds = Boolean(process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim());
  const hasTwilioVerify = hasTwilioCreds && Boolean(process.env.TWILIO_VERIFY_SERVICE_SID?.trim());
  const hasTwilioSms = hasTwilioCreds && Boolean(getTwilioSenderId());
  const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim() ?? "";
  const hasWebhook = Boolean(webhookUrl && isSafeHttpsWebhookUrl(webhookUrl));
  const otpSecret = process.env.OTP_HMAC_SECRET?.trim() ?? "";
  const hasOtpSecret = Buffer.byteLength(otpSecret, "utf8") >= 32;

  if (process.env.NODE_ENV === "production") {
    if (explicit === "sandbox") throw new Error("Sandbox SMS verification is forbidden in production.");
    if (explicit === "twilio_verify" && hasTwilioVerify) return { mode: "live", provider: "twilio_verify" };
    if (explicit === "twilio" && hasTwilioSms && hasOtpSecret) return { mode: "live", provider: "twilio" };
    if (explicit === "webhook" && hasWebhook && process.env.SMS_WEBHOOK_TOKEN?.trim() && hasOtpSecret) return { mode: "live", provider: "webhook" };
    throw new Error("Production requires an explicitly configured live SMS_PROVIDER and valid credentials.");
  }

  if (explicit === "sandbox") return { mode: "sandbox", provider: "sandbox" };
  if ((explicit === "twilio_verify" || !explicit) && hasTwilioVerify) return { mode: "live", provider: "twilio_verify" };
  if ((explicit === "twilio" || !explicit) && hasTwilioSms) return { mode: "live", provider: "twilio" };
  if ((explicit === "webhook" || !explicit) && hasWebhook) return { mode: "live", provider: "webhook" };
  return { mode: "sandbox", provider: "sandbox" };
}

export async function dispatchOtpViaSmsGateway(phone: string): Promise<
  | {
      ok: true;
      mode: "live" | "sandbox";
      provider: SmsProviderType;
      codeHash?: string;
      externalVerify?: boolean;
    }
  | { ok: false; message: string }
> {
  const status = getSmsGatewayStatus();

  if (status.provider === "twilio_verify") {
    const accountSid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const authToken = process.env.TWILIO_AUTH_TOKEN!.trim();
    const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID!.trim();
    const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

    const res = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: phone, Channel: "sms" }).toString(),
      },
    ).catch(() => null);

    if (!res || !res.ok) {
      return { ok: false, message: "SMS təsdiq xidməti ilə əlaqə alınmadı." };
    }
    return { ok: true, mode: "live", provider: "twilio_verify", externalVerify: true };
  }

  if (status.provider === "twilio") {
    const accountSid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const authToken = process.env.TWILIO_AUTH_TOKEN!.trim();
    const fromNumber = getTwilioSenderId();
    const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

    const code = generateNumericOtp();
    const bodyText = `İS-TAG təsdiq kodunuz: ${code}. Kod 5 dəqiqə ərzində etibarlıdır.`;

    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: phone,
          From: fromNumber,
          Body: bodyText,
        }).toString(),
      },
    ).catch(() => null);

    if (!res || !res.ok) {
      return { ok: false, message: "SMS göndərilmədi. Zəhmət olmasa bir az sonra cəhd edin." };
    }

    return {
      ok: true,
      mode: "live",
      provider: "twilio",
      codeHash: hashOtpValue(phone, code),
    };
  }

  if (status.provider === "webhook") {
    const webhookUrl = process.env.SMS_WEBHOOK_URL!.trim();
    const webhookToken = process.env.SMS_WEBHOOK_TOKEN?.trim();
    const code = generateNumericOtp();
    const message = `İS-TAG təsdiq kodunuz: ${code}`;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (webhookToken) {
      headers.Authorization = `Bearer ${webhookToken}`;
    }

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ phone, code, message, sender: "IS-TAG" }),
    }).catch(() => null);

    if (!res || !res.ok) {
      return { ok: false, message: "Lokal SMS şlüzü kodu göndərə bilmədi." };
    }

    return {
      ok: true,
      mode: "live",
      provider: "webhook",
      codeHash: hashOtpValue(phone, code),
    };
  }

  return { ok: true, mode: "sandbox", provider: "sandbox" };
}

export async function checkTwilioVerifyOtp(phone: string, code: string): Promise<boolean> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
  if (!accountSid || !authToken || !serviceSid) return false;

  const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
  const res = await fetch(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: phone, Code: code.trim() }).toString(),
    },
  ).catch(() => null);

  if (!res || !res.ok) return false;
  const data = (await res.json().catch(() => null)) as { status?: string } | null;
  return data?.status === "approved";
}
