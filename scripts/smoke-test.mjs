#!/usr/bin/env node

const base = (process.argv[2] || process.env.SMOKE_BASE_URL || "").replace(/\/$/, "");

if (!base) {
  console.error("Usage: npm run smoke -- https://your-domain.example");
  console.error("   or: SMOKE_BASE_URL=https://your-domain.example npm run smoke");
  process.exit(2);
}

const checks = [
  { path: "/", name: "home" },
  { path: "/events", name: "events" },
  { path: "/announcements", name: "announcements" },
  { path: "/gallery", name: "gallery" },
  { path: "/community", name: "community", allow: [200, 307, 308] },
  { path: "/about", name: "about" },
  { path: "/privacy", name: "privacy" },
  { path: "/terms", name: "terms" },
  { path: "/security", name: "security" },
  { path: "/login", name: "login" },
  { path: "/notifications", name: "notifications", allow: [200, 307, 308] },
  { path: "/sitemap.xml", name: "sitemap" },
  { path: "/robots.txt", name: "robots" },
  { path: "/api/health", name: "health", json: true },
];

const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS || 20000);
let failed = 0;

console.log(`Smoke-testing ${base}`);
console.log("");

for (const check of checks) {
  const expected = check.allow || [200];
  const url = `${base}${check.path}`;
  try {
    const response = await fetch(url, {
      redirect: "manual",
      headers: { "user-agent": "sota-handover-smoke/1.0" },
      signal: AbortSignal.timeout(timeoutMs),
    });

    const okStatus = expected.includes(response.status);
    let detail = `HTTP ${response.status}`;
    let okBody = true;

    if (check.json && okStatus) {
      const body = await response.json().catch(() => null);
      okBody = Boolean(body && body.status === "ok");
      detail += okBody ? " status=ok" : " unexpected JSON body";
    }

    if (okStatus && okBody) {
      console.log(`PASS  ${check.name.padEnd(14)} ${detail}  ${check.path}`);
    } else {
      failed += 1;
      console.log(`FAIL  ${check.name.padEnd(14)} ${detail}  ${check.path}`);
    }
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${check.name.padEnd(14)} ${error instanceof Error ? error.message : String(error)}  ${check.path}`);
  }
}

console.log("");
if (failed > 0) {
  console.error(`${failed} check(s) failed.`);
  process.exit(1);
}
console.log("All smoke checks passed.");
console.log("This checks public reachability only. Complete the manual auth/cron/upload checks in docs/GO_LIVE_CHECKLIST.md.");
