import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const apiRoot = path.resolve("apps/web/src/app/api");
const methodPattern = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(|export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\s*=/g;
const guardPatterns = [
  /\bgetAuthorizedPartnerActor\s*\(/,
  /\bgetRequestAppUser\s*\(/,
  /\brequireRole\s*\(/,
  /\bauthorize\s*\(/,
  /\bauthorizedVenue\s*\(/,
  /\bgetUserBySessionAsync\s*\(/,
  /\bdestroySessionAsync\s*\(/,
  /\bverify(?:Stripe|Epoint|GenericHmac)WebhookSignature\s*\(/,
  /\bCRON_SECRET\b/,
  /\bclaimOtpResend\s*\(/,
  /\bincrementOtpAttempts\s*\(/,
  /\bconsumeOtpState\s*\(/,
];

const explicitlyPublic = new Map([
  ["/api/health#GET", "Liveness probe; returns no private data."],
  ["/api/ready#GET", "Readiness probe; reports dependency/configuration state only."],
  ["/api/v1/auth/logout#POST", "Idempotent session revocation; no authenticated identity is required to clear a cookie."],
  ["/api/v1/auth/otp/request#POST", "Unauthenticated OTP challenge creation; Redis resend claim and provider delivery controls are required."],
  ["/api/v1/auth/otp/verify#POST", "Unauthenticated OTP challenge completion; bounded attempts and atomic one-time consumption are required."],
  ["/api/v1/discover#GET", "Public search over approved venues only."],
  ["/api/v1/halls/[hallId]/availability#GET", "Public availability query; exposes no customer booking data."],
  ["/api/v1/partner-applications#POST", "Public partner lead submission; validates input and writes an application only."],
  ["/api/v1/partner/applications#POST", "Public partner lead submission; validates input and writes an application only."],
  ["/api/v1/payments/webhook#POST", "Provider callback; must verify provider signature before processing."],
  ["/api/v1/providers/status#GET", "Public provider mode/status metadata; must never return credentials."],
  ["/api/v1/quotes#POST", "Public quote calculation; no booking or payment mutation."],
  ["/api/v1/venues#GET", "Public approved venue catalogue."],
  ["/api/v1/venues/[venueId]#GET", "Public approved venue profile."],
  ["/api/v1/venues/[venueId]/menu#GET", "Public approved venue menu."],
  ["/api/v1/venues/[venueId]/reviews#GET", "Public published reviews only."],
  ["/api/v1/venues/[venueId]/table-availability#GET", "Public availability query; exposes no customer identity or booking details."],
]);

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(full));
    else if (entry.isFile() && entry.name === "route.ts") files.push(full);
  }
  return files;
}

const failures = [];
let protectedCount = 0;
let publicCount = 0;
for (const file of await collect(apiRoot)) {
  const source = await readFile(file, "utf8");
  const relative = path.relative(apiRoot, path.dirname(file)).split(path.sep).join("/");
  const route = relative ? `/api/${relative}` : "/api";
  const matches = [...source.matchAll(methodPattern)];
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    const method = match[1] ?? match[2];
    const end = matches[index + 1]?.index ?? source.length;
    const handler = source.slice(match.index, end);
    const key = `${route}#${method}`;
    if (explicitlyPublic.has(key)) {
      publicCount += 1;
      if (key === "/api/v1/payments/webhook#POST" && !/verify(?:Stripe|Epoint|GenericHmac)WebhookSignature\s*\(/.test(handler)) {
        failures.push(`${key}: provider signature verification is missing.`);
      }
      if (key === "/api/v1/auth/otp/request#POST" && !/claimOtpResend\s*\(/.test(handler)) {
        failures.push(`${key}: resend throttling is missing.`);
      }
      if (key === "/api/v1/auth/otp/verify#POST" &&
          (!/incrementOtpAttempts\s*\(/.test(handler) || !/consumeOtpState\s*\(/.test(handler))) {
        failures.push(`${key}: bounded attempts or atomic one-time consumption is missing.`);
      }
      if (key === "/api/v1/auth/logout#POST" && !/destroySessionAsync\s*\(/.test(handler)) {
        failures.push(`${key}: session revocation is missing.`);
      }
      continue;
    }
    if (!guardPatterns.some((pattern) => pattern.test(handler))) {
      failures.push(`${key}: no recognized authentication, role, tenant, session, signature or cron guard in handler.`);
    } else {
      protectedCount += 1;
    }
  }
}

if (failures.length) {
  process.stderr.write(`API authorization static audit failed (protected handlers: ${protectedCount}, explicit public handlers: ${publicCount}):\n`);
  for (const failure of failures) process.stderr.write(` - ${failure}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`API authorization static audit passed: ${protectedCount} guarded handlers and ${publicCount} documented public handlers.\n`);
}
