import Redis from "ioredis";

const mode = process.argv[2];
const url = process.env.REDIS_URL;
const key = process.env.ISTAG_REDIS_TEST_KEY;

if (!url || !key || !["write", "read"].includes(mode)) {
  throw new Error("Usage: REDIS_URL=... ISTAG_REDIS_TEST_KEY=... node scripts/redis-recovery-smoke.mjs write|read");
}

const redis = new Redis(url, {
  lazyConnect: true,
  connectTimeout: 5_000,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
});

try {
  await redis.connect();
  if (mode === "write") {
    await redis.set(key, "istag-redis-aof-recovery-ok", "EX", 300);
    process.stdout.write("Redis recovery marker written.\n");
  } else {
    const value = await redis.get(key);
    if (value !== "istag-redis-aof-recovery-ok") {
      throw new Error("Redis recovery marker is missing after container restart.");
    }
    await redis.del(key);
    process.stdout.write("Redis AOF recovery verified after container restart.\n");
  }
} finally {
  await redis.quit();
}
