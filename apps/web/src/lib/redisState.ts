import Redis from "ioredis";
import crypto from "node:crypto";
import type { User } from "./mockStore";
import { isPrismaPersistenceEnabled, prisma } from "./prisma";

type OtpState = {
  codeHash?: string;
  externalVerify?: boolean;
  expiresAt: number;
  attempts: number;
};

type LockTarget = { hallId: string; date: string; slot: "DAY" | "EVENING" | "FULL_DAY" };

type RedisLike = Redis;

const g = globalThis as unknown as {
  __istagRedis?: RedisLike;
  __istagRedisFallback?: {
    otp: Map<string, OtpState>;
    resend: Map<string, number>;
    sessions: Map<string, User>;
    locks: Map<string, { token: string; expiresAt: number }>;
  };
};

function isTestRuntime() {
  return Boolean(process.env.VITEST) || process.env.NODE_ENV === "test";
}

function fallbackState() {
  if (!g.__istagRedisFallback) {
    g.__istagRedisFallback = { otp: new Map(), resend: new Map(), sessions: new Map(), locks: new Map() };
  }
  return g.__istagRedisFallback;
}

function getRedis(): RedisLike | null {
  if (isTestRuntime()) return null;
  if (!process.env.REDIS_URL?.trim()) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Production requires REDIS_URL; in-memory OTP and lock fallbacks are not safe across instances.");
    }
    return null;
  }
  if (!g.__istagRedis) {
    g.__istagRedis = new Redis(process.env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      // Queue the first auth/lock command while lazyConnect establishes the socket.
      // maxRetriesPerRequest keeps failures bounded when Redis is genuinely unavailable.
      enableOfflineQueue: true,
      connectTimeout: 1500,
    });
    g.__istagRedis.on("error", (error) => {
      console.error("[redis] connection error", error instanceof Error ? error.message : error);
    });
  }
  return g.__istagRedis;
}

export function redisConfigured() {
  return Boolean(process.env.REDIS_URL) && !isTestRuntime();
}

function otpKey(phone: string) {
  return `istag:otp:${phone}`;
}

function sessionKey(token: string) {
  return `istag:session:${token}`;
}

function reservationLockKey(target: LockTarget) {
  return `istag:lock:hall:${target.hallId}:${target.date}:${target.slot}`;
}

function lockTargets(target: LockTarget): LockTarget[] {
  if (target.slot === "FULL_DAY") {
    return [
      { ...target, slot: "FULL_DAY" },
      { ...target, slot: "DAY" },
      { ...target, slot: "EVENING" },
    ];
  }
  return [target];
}

export async function saveOtpState(phone: string, state: OtpState, resendSeconds: number) {
  const redis = getRedis();
  if (!redis) {
    const fallback = fallbackState();
    fallback.otp.set(phone, state);
    fallback.resend.set(phone, Date.now() + resendSeconds * 1000);
    return;
  }
  await redis.set(otpKey(phone), JSON.stringify(state), "EX", Math.max(1, Math.ceil((state.expiresAt - Date.now()) / 1000)));
  await redis.set(`istag:otp-resend:${phone}`, "1", "EX", resendSeconds);
}

export async function getOtpState(phone: string) {
  const redis = getRedis();
  if (!redis) {
    const state = fallbackState().otp.get(phone);
    if (state && state.expiresAt <= Date.now()) {
      fallbackState().otp.delete(phone);
      return null;
    }
    return state ?? null;
  }
  const raw = await redis.get(otpKey(phone));
  if (!raw) return null;
  return JSON.parse(raw) as OtpState;
}

export async function getOtpResendTtl(phone: string) {
  const redis = getRedis();
  if (!redis) {
    const expiresAt = fallbackState().resend.get(phone) ?? 0;
    const seconds = Math.ceil((expiresAt - Date.now()) / 1000);
    if (seconds <= 0) fallbackState().resend.delete(phone);
    return Math.max(0, seconds);
  }
  return Math.max(0, await redis.ttl(`istag:otp-resend:${phone}`));
}

export async function claimOtpResend(phone: string, resendSeconds: number) {
  const redis = getRedis();
  if (!redis) {
    const fallback = fallbackState();
    const now = Date.now();
    const expiresAt = fallback.resend.get(phone) ?? 0;
    if (expiresAt > now) return Math.max(1, Math.ceil((expiresAt - now) / 1000));
    fallback.resend.set(phone, now + resendSeconds * 1000);
    return 0;
  }
  const key = `istag:otp-resend:${phone}`;
  const claimed = await redis.set(key, "1", "EX", resendSeconds, "NX");
  if (claimed === "OK") return 0;
  return Math.max(1, await redis.ttl(key));
}

export async function incrementOtpAttempts(phone: string) {
  const redis = getRedis();
  if (!redis) {
    const fallback = fallbackState();
    const state = fallback.otp.get(phone);
    if (!state || state.attempts >= 5) return 0;
    state.attempts += 1;
    fallback.otp.set(phone, state);
    return state.attempts;
  }
  const script = `
    local raw = redis.call('GET', KEYS[1])
    if not raw then return 0 end
    local state = cjson.decode(raw)
    local attempts = tonumber(state.attempts or 0)
    if attempts >= 5 then return 0 end
    state.attempts = attempts + 1
    redis.call('SET', KEYS[1], cjson.encode(state), 'KEEPTTL')
    return state.attempts
  `;
  return Number(await redis.eval(script, 1, otpKey(phone)));
}

export async function deleteOtpState(phone: string) {
  const redis = getRedis();
  if (!redis) {
    fallbackState().otp.delete(phone);
    fallbackState().resend.delete(phone);
    return;
  }
  await redis.del(otpKey(phone), `istag:otp-resend:${phone}`);
}

export async function consumeOtpState(phone: string): Promise<boolean> {
  const redis = getRedis();
  if (!redis) {
    const existed = fallbackState().otp.has(phone);
    fallbackState().otp.delete(phone);
    return existed;
  }
  return (await redis.call("GETDEL", otpKey(phone))) !== null;
}

function hashSessionToken(token: string) {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

function mapDatabaseRole(role: string): User["role"] {
  if (role === "SUPER_ADMIN") return "ADMIN";
  if (role === "VENUE_ADMIN" || role === "VENUE_STAFF") return "PARTNER";
  return "CUSTOMER";
}

export async function saveSession(token: string, user: User, ttlSeconds = 60 * 60 * 24 * 7) {
  if (isPrismaPersistenceEnabled()) {
    // A session request must never grant or change privileged roles.
    const databaseUser = await prisma.user.upsert({
      where: { phone: user.phone },
      update: { isVerified: true },
      create: { phone: user.phone, name: user.name ?? ("Host " + user.phone.slice(-4)), isVerified: true, role: "CUSTOMER" },
    });
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    await prisma.session.upsert({
      where: { tokenHash },
      update: { userId: databaseUser.id, expiresAt },
      create: { tokenHash, userId: databaseUser.id, expiresAt },
    });
    await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return;
  }
  const redis = getRedis();
  if (!redis) {
    fallbackState().sessions.set(token, user);
    return;
  }
  await redis.set(sessionKey(token), JSON.stringify(user), "EX", ttlSeconds);
}

export async function getSession(token: string | undefined) {
  if (!token) return null;
  if (isPrismaPersistenceEnabled()) {
    const tokenHash = hashSessionToken(token);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, phone: true, name: true, role: true } } },
    });
    if (!session) return null;
    if (session.expiresAt <= new Date()) {
      await prisma.session.delete({ where: { tokenHash } });
      return null;
    }
    return {
      id: session.user.id,
      phone: session.user.phone,
      name: session.user.name,
      role: mapDatabaseRole(session.user.role),
    } satisfies User;
  }
  const redis = getRedis();
  if (!redis) return fallbackState().sessions.get(token) ?? null;
  const raw = await redis.get(sessionKey(token));
  return raw ? (JSON.parse(raw) as User) : null;
}

export async function deleteSession(token: string | undefined) {
  if (!token) return;
  if (isPrismaPersistenceEnabled()) {
    await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
    return;
  }
  const redis = getRedis();
  if (!redis) {
    fallbackState().sessions.delete(token);
    return;
  }
  await redis.del(sessionKey(token));
}

export async function acquireReservationLock(target: LockTarget, token: string = crypto.randomUUID()) {
  const targets = lockTargets(target);
  const redis = getRedis();
  if (!redis) {
    const fallback = fallbackState();
    const now = Date.now();
    for (const item of targets) {
      const key = reservationLockKey(item);
      const existing = fallback.locks.get(key);
      if (existing && existing.expiresAt > now && existing.token !== token) return null;
    }
    for (const item of targets) fallback.locks.set(reservationLockKey(item), { token, expiresAt: now + 900_000 });
    return { token, keys: targets.map(reservationLockKey) };
  }
  const acquired: string[] = [];
  for (const item of targets) {
    const key = reservationLockKey(item);
    const result = await redis.set(key, token, "EX", 900, "NX");
    if (result !== "OK") {
      await releaseReservationLock(acquired, token);
      return null;
    }
    acquired.push(key);
  }
  return { token, keys: acquired };
}

export async function releaseReservationLock(keys: string[], token: string) {
  const redis = getRedis();
  if (!redis) {
    const fallback = fallbackState();
    for (const key of keys) {
      if (fallback.locks.get(key)?.token === token) fallback.locks.delete(key);
    }
    return;
  }
  const script = "for _,key in ipairs(KEYS) do if redis.call('get', key) == ARGV[1] then redis.call('del', key) end end return 1";
  await redis.eval(script, keys.length, ...keys, token);
}

export async function extendReservationLock(target: LockTarget, token: string, ttlSeconds: number) {
  const redis = getRedis();
  const targets = lockTargets(target);
  if (!redis) {
    const fallback = fallbackState();
    const expiresAt = Date.now() + ttlSeconds * 1000;
    for (const item of targets) {
      const key = reservationLockKey(item);
      const current = fallback.locks.get(key);
      if (current?.token === token) fallback.locks.set(key, { ...current, expiresAt });
    }
    return;
  }
  const script = "for _,key in ipairs(KEYS) do if redis.call('get', key) == ARGV[1] then redis.call('expire', key, ARGV[2]) end end return 1";
  await redis.eval(script, targets.length, ...targets.map(reservationLockKey), token, String(ttlSeconds));
}

export async function pingRedis() {
  const redis = getRedis();
  if (!redis) return { configured: false, ok: true };
  try {
    if (redis.status === "wait") await redis.connect();
    const response = await redis.ping();
    return { configured: true, ok: response === "PONG" };
  } catch {
    return { configured: true, ok: false };
  }
}


/** Fixed-window rate limiter. Production requires Redis; local development remains permissive. */
export async function consumeRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  if (!key || !Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new Error("Invalid rate limit configuration.");
  }
  const redis = getRedis();
  if (!redis) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Production rate limiting requires REDIS_URL.");
    }
    return true;
  }
  const count = Number(await redis.eval(
    "local count = redis.call('INCR', KEYS[1]); if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return count",
    1,
    `istag:ratelimit:${key}`,
    String(windowSeconds),
  ));
  return count <= limit;
}
