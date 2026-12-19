import http from "k6/http";
import { check, sleep } from "k6";

const baseUrl = __ENV.ISTAG_BASE_URL;
if (!baseUrl || !baseUrl.startsWith("https://")) throw new Error("Set ISTAG_BASE_URL to a dedicated staging HTTPS origin.");

export const options = {
  scenarios: {
    read_only_smoke: {
      executor: "ramping-vus",
      startVUs: 1,
      stages: [{ duration: "30s", target: 5 }, { duration: "60s", target: 10 }, { duration: "30s", target: 0 }],
      gracefulRampDown: "10s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1000", "p(99)<2000"],
    checks: ["rate>0.99"],
  },
};

export default function () {
  const origin = baseUrl.replace(/\/$/, "");
  const health = http.get(origin + "/api/health", { tags: { endpoint: "health" }, timeout: "10s" });
  check(health, {
    "health returns 200": (r) => r.status === 200,
    "health reports ok": (r) => { try { return r.json("status") === "ok"; } catch { return false; } },
  });
  const ready = http.get(origin + "/api/ready", { tags: { endpoint: "ready" }, timeout: "10s" });
  check(ready, {
    "readiness returns 200": (r) => r.status === 200,
    "readiness reports ready": (r) => { try { return r.json("status") === "ready"; } catch { return false; } },
  });
  sleep(1);
}
