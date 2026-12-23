import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkRateLimit, resetRateLimitBuckets } from "../src/lib/security/rate-limit.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err instanceof Error ? err.message : String(err) });
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : err}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg ?? "assertion failed");
}

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile() && /\.(ts|tsx|js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

await test("rate limiter: enforces maxRequests per window and recovers after reset", () => {
  resetRateLimitBuckets();
  for (let i = 0; i < 3; i++) {
    const res = checkRateLimit("user-a", { maxRequests: 3, windowMs: 60_000 });
    assert(res.allowed === true, `request ${i + 1} should be allowed`);
  }
  const blocked = checkRateLimit("user-a", { maxRequests: 3, windowMs: 60_000 });
  assert(blocked.allowed === false && blocked.retryAfterSeconds >= 1, "4th request should be rate limited");

  const otherUser = checkRateLimit("user-b", { maxRequests: 3, windowMs: 60_000 });
  assert(otherUser.allowed === true, "separate user bucket should not be blocked");
});

await test("secret hygiene: no service-role key or NEXT_PUBLIC_GEMINI in src/", () => {
  const files = walkFiles(path.join(root, "src"));
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    assert(!content.includes("SUPABASE_SERVICE_ROLE_KEY"), `service-role key referenced in ${file}`);
    assert(!content.includes("NEXT_PUBLIC_GEMINI"), `NEXT_PUBLIC_GEMINI referenced in ${file}`);
  }
});

await test("security headers: next.config.ts configures X-Frame-Options, nosniff, Referrer-Policy", () => {
  const cfg = readFileSync(path.join(root, "next.config.ts"), "utf8");
  assert(cfg.includes("X-Frame-Options") && cfg.includes("DENY"), "X-Frame-Options DENY missing");
  assert(cfg.includes("X-Content-Type-Options") && cfg.includes("nosniff"), "nosniff header missing");
  assert(cfg.includes("Referrer-Policy"), "Referrer-Policy header missing");
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} Phase 10 security tests passed.`);
if (failed.length > 0) process.exit(1);
