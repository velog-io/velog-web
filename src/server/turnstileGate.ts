import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { extractClientIp, normalizeIp, type EnvLike } from "./rateLimit";

export const PASS_COOKIE_NAME = "vl_clear";
export const CHALLENGE_VERIFY_PATH = "/__challenge/verify";
export const TURNSTILE_GATE_ACTION = "post_gate";
export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const VERIFY_FAILED_MESSAGE = "Verification failed. Please try again.";

const POST_DETAIL_PATH = /^\/@[^/]+\/(?!(?:posts|series|about|followers|followings)\/?$)[^/]+\/?$/;
const GRAPHQL_PATH = /^\/graphql\/?$/;
const MAX_BODY_BYTES = 8 * 1024;
const MIN_TTL_SECONDS = 300;
const MAX_TTL_SECONDS = 604_800;
const DEFAULT_TTL_SECONDS = 21_600;

export type GateMode = "off" | "log" | "enforce";
export type VerifyFailureReason =
  | "missing"
  | "no_secret"
  | "malformed"
  | "bad_signature"
  | "expired"
  | "ip_mismatch"
  | "ua_mismatch";

export type PassPayload = { exp: number; ip: string; ua: string };

export type TurnstileVerifyResult = { success: boolean; action?: string | null };

export type TurnstileVerifier = (input: {
  token: string;
  secret: string;
  ip: string;
}) => Promise<TurnstileVerifyResult>;

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type TurnstileGateOptions = {
  env?: EnvLike;
  now?: () => number;
  verifier?: TurnstileVerifier;
  lookupCountry?: (request: Request) => string | null;
  isVerifiedCrawler?: (request: Request) => boolean;
  fetchImpl?: FetchLike;
};

type GateConfig = {
  mode: GateMode;
  countries: string[];
  gateSecret: string;
  turnstileSecret: string;
  siteKey: string;
  ttlSeconds: number;
  trustedHops: number;
  bindIp: boolean;
  allowLoggedIn: boolean;
  protectGraphqlProxy: boolean;
  cookieDomain?: string;
  cookieSecure: boolean;
};

let degradeWarned = false;

export function resetTurnstileGateForTests(): void {
  degradeWarned = false;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value.trim() === "") return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function clampInt(value: string | undefined, fallback: number, min: number, max: number): number {
  if (value == null || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function isProduction(env: EnvLike): boolean {
  return env.NODE_ENV === "production";
}

export function resolveGateMode(env: EnvLike): GateMode {
  const raw = (env.TURNSTILE_GATE_MODE ?? "off").trim().toLowerCase();
  let mode: GateMode = "off";
  if (raw === "enforce") mode = "enforce";
  else if (raw === "log" || raw === "shadow") mode = "log";
  if (mode === "enforce" && (!env.TURNSTILE_GATE_SECRET || !env.TURNSTILE_SECRET_KEY)) {
    if (!degradeWarned) {
      degradeWarned = true;
      console.warn(
        "[velog-web] TURNSTILE_GATE_MODE=enforce requires TURNSTILE_GATE_SECRET and TURNSTILE_SECRET_KEY; degrading to log",
      );
    }
    return "log";
  }
  return mode;
}

function resolveCountries(value: string | undefined): string[] {
  const source = value == null || value.trim() === "" ? "SG,CN" : value;
  const countries = source
    .split(",")
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);
  return countries.length > 0 ? countries : ["SG", "CN"];
}

function resolveCookieDomain(env: EnvLike): string | undefined {
  if (env.TURNSTILE_GATE_COOKIE_DOMAIN !== undefined) {
    const domain = env.TURNSTILE_GATE_COOKIE_DOMAIN.trim();
    if (!domain || /[\r\n;,\s]/.test(domain)) return undefined;
    return domain;
  }
  return isProduction(env) ? ".velog.io" : undefined;
}

export function resolveGateConfig(env: EnvLike): GateConfig {
  return {
    mode: resolveGateMode(env),
    countries: resolveCountries(env.TURNSTILE_GATE_COUNTRIES),
    gateSecret: env.TURNSTILE_GATE_SECRET ?? "",
    turnstileSecret: env.TURNSTILE_SECRET_KEY ?? "",
    siteKey: env.TURNSTILE_SITE_KEY ?? "",
    ttlSeconds: clampInt(env.TURNSTILE_GATE_TTL_SECONDS, DEFAULT_TTL_SECONDS, MIN_TTL_SECONDS, MAX_TTL_SECONDS),
    trustedHops: clampInt(env.TURNSTILE_GATE_TRUSTED_HOPS, 1, 1, 10),
    bindIp: parseBool(env.TURNSTILE_GATE_BIND_IP, true),
    allowLoggedIn: parseBool(env.TURNSTILE_GATE_ALLOW_LOGGED_IN, false),
    protectGraphqlProxy: parseBool(env.TURNSTILE_GATE_PROTECT_GRAPHQL_PROXY, true),
    cookieDomain: resolveCookieDomain(env),
    cookieSecure: parseBool(env.TURNSTILE_GATE_COOKIE_SECURE, isProduction(env)),
  };
}

export function isPostDetailPath(pathname: string): boolean {
  return POST_DETAIL_PATH.test(pathname);
}

export function isGraphqlPath(pathname: string): boolean {
  return GRAPHQL_PATH.test(pathname);
}

export function isSafeBypassPath(pathname: string): boolean {
  if (pathname === "/healthz" || pathname === "/ads.txt") return true;
  if (pathname === "/assets" || pathname.startsWith("/assets/")) return true;
  if (pathname === "/favicons" || pathname.startsWith("/favicons/")) return true;
  if (pathname.startsWith("/favicon")) return true;
  return false;
}

export function sanitizeReturnTo(value: unknown): string {
  if (typeof value !== "string") return "/";
  if (value.length === 0 || value.length > 2048) return "/";
  if (!value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (value.includes("\\")) return "/";
  if (/[\u0000-\u001F\u007F]/.test(value)) return "/";
  return value;
}

function isIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

function expandIpv6(input: string): string[] | null {
  const value = input.toLowerCase();
  if (value.includes(".")) return null;
  const first = value.indexOf("::");
  if (first !== -1 && first !== value.lastIndexOf("::")) return null;
  const [leftRaw, rightRaw] = value.split("::");
  const left = leftRaw ? leftRaw.split(":") : [];
  const right = value.includes("::") && rightRaw ? rightRaw.split(":") : value.includes("::") ? [] : [];
  const groups = value.includes("::") ? left.concat(right) : left;
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  if (!value.includes("::")) {
    if (left.length !== 8) return null;
    return left.map((group) => parseInt(group, 16).toString(16));
  }
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  const full = [...left, ...Array(missing).fill("0"), ...right];
  if (full.length !== 8) return null;
  return full.map((group) => parseInt(group, 16).toString(16));
}

function compressIpv6(groups: string[]): string {
  let bestStart = -1;
  let bestLength = 0;
  let index = 0;
  while (index < groups.length) {
    if (groups[index] !== "0") {
      index += 1;
      continue;
    }
    const start = index;
    while (index < groups.length && groups[index] === "0") index += 1;
    const length = index - start;
    if (length > bestLength) {
      bestStart = start;
      bestLength = length;
    }
  }
  if (bestLength < 2) return groups.join(":");
  const left = groups.slice(0, bestStart).join(":");
  const right = groups.slice(bestStart + bestLength).join(":");
  if (!left && !right) return "::";
  if (!left) return `::${right}`;
  if (!right) return `${left}::`;
  return `${left}::${right}`;
}

/** IPv4 /24 or IPv6 /48 binding label stored in the pass cookie. */
export function toIpNetwork(ip: string): string {
  const normalized = normalizeIp(ip);
  if (isIpv4(normalized)) {
    const [a, b, c] = normalized.split(".").map((part) => String(Number(part)));
    return `${a}.${b}.${c}.0/24`;
  }
  if (normalized.includes(":")) {
    const groups = expandIpv6(normalized);
    if (!groups) return normalized;
    const network = [...groups.slice(0, 3), "0", "0", "0", "0", "0"];
    return `${compressIpv6(network)}/48`;
  }
  return normalized;
}

export function userAgentFingerprint(userAgent: string | null | undefined): string {
  return createHash("sha256").update(userAgent ?? "").digest("hex").slice(0, 16);
}

export function signPassCookie(payload: PassPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify({
    exp: payload.exp,
    ip: payload.ip,
    ua: payload.ua,
  }), "utf8").toString("base64url");
  const signature = createHmac("sha256", secret).update(`v1.${encoded}`).digest().toString("base64url");
  return `v1.${encoded}.${signature}`;
}

export function verifyPassCookie(
  token: string | null | undefined,
  secret: string,
  expected: { ip: string; ua: string; nowSec: number; bindIp: boolean },
): { ok: true; payload: PassPayload } | { ok: false; reason: VerifyFailureReason } {
  if (!secret) return { ok: false, reason: "no_secret" };
  if (!token) return { ok: false, reason: "missing" };
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || !parts[1] || !parts[2]) return { ok: false, reason: "malformed" };
  let payloadBytes: Buffer;
  let signature: Buffer;
  try {
    payloadBytes = Buffer.from(parts[1], "base64url");
    signature = Buffer.from(parts[2], "base64url");
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!payloadBytes.length || !signature.length) return { ok: false, reason: "malformed" };
  const expectedSignature = createHmac("sha256", secret).update(`v1.${parts[1]}`).digest();
  if (signature.length !== expectedSignature.length || !timingSafeEqual(signature, expectedSignature)) {
    return { ok: false, reason: "bad_signature" };
  }
  let payload: PassPayload;
  try {
    const parsed = JSON.parse(payloadBytes.toString("utf8")) as Partial<PassPayload>;
    if (!parsed || typeof parsed.exp !== "number" || !Number.isFinite(parsed.exp)) return { ok: false, reason: "malformed" };
    if (typeof parsed.ip !== "string" || typeof parsed.ua !== "string") return { ok: false, reason: "malformed" };
    payload = { exp: parsed.exp, ip: parsed.ip, ua: parsed.ua };
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (payload.exp <= expected.nowSec) return { ok: false, reason: "expired" };
  if (expected.bindIp && payload.ip !== expected.ip) return { ok: false, reason: "ip_mismatch" };
  if (payload.ua !== expected.ua) return { ok: false, reason: "ua_mismatch" };
  return { ok: true, payload };
}

export function buildPassSetCookie(value: string, config: Pick<GateConfig, "ttlSeconds" | "cookieDomain" | "cookieSecure">): string {
  const parts = [
    `${PASS_COOKIE_NAME}=${value}`,
    "Path=/",
    `Max-Age=${config.ttlSeconds}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (config.cookieDomain) parts.push(`Domain=${config.cookieDomain}`);
  if (config.cookieSecure) parts.push("Secure");
  return parts.join("; ");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderChallengePage(input: { siteKey: string; returnTo: string; error?: string }): string {
  const siteKeyLiteral = JSON.stringify(input.siteKey).replace(/</g, "\\u003c");
  const returnTo = escapeHtml(input.returnTo);
  const error = input.error ? `<p>${escapeHtml(input.error)}</p>` : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Verify you are human</title>
</head>
<body>
<main>
<h1>Verify you are human</h1>
<p>This check protects Velog from automated traffic. No post content is shown on this page.</p>
${error}
<form id="gate-form" method="POST" action="${CHALLENGE_VERIFY_PATH}">
<input type="hidden" name="returnTo" value="${returnTo}">
<input type="hidden" name="token" id="token" value="">
<div id="cf-widget"></div>
</form>
</main>
<script>
window.onVelogTurnstile = function () {
  turnstile.render("#cf-widget", {
    sitekey: ${siteKeyLiteral},
    action: "${TURNSTILE_GATE_ACTION}",
    callback: function (token) {
      document.getElementById("token").value = token;
      document.getElementById("gate-form").submit();
    }
  });
};
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onVelogTurnstile" async defer></script>
</body>
</html>`;
}

function challengeResponse(html: string): Response {
  return new Response(html, {
    status: 403,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

function graphqlChallenge(): Response {
  return Response.json(
    { errors: [{ message: "Challenge required", extensions: { code: "CHALLENGE_REQUIRED" } }] },
    { status: 403, headers: { "Cache-Control": "private, no-store" } },
  );
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

function hasSessionCookie(header: string | null): boolean {
  return readCookie(header, "access_token") !== null || readCookie(header, "refresh_token") !== null;
}

export function lookupCountryHeader(request: Request): string | null {
  const raw = ["cf-ipcountry", "cloudfront-viewer-country", "x-country-code"]
    .map((name) => request.headers.get(name)?.split(",")[0]?.trim() ?? "")
    .find((value) => value.length > 0);
  if (!raw) return null;
  const code = raw.toUpperCase();
  if (!/^[A-Z0-9]{2}$/.test(code)) return null;
  return code;
}

export function countryIsTargeted(country: string | null, countries: string[]): boolean {
  const matchAll = countries.includes("*");
  if (!country || country === "XX" || country === "T1") return matchAll;
  if (matchAll) return true;
  return countries.includes(country.toUpperCase());
}

function clientContext(request: Request, config: GateConfig, nowMs: number) {
  const ip = extractClientIp(request.headers.get("x-forwarded-for"), config.trustedHops);
  return {
    ip,
    network: toIpNetwork(ip),
    ua: userAgentFingerprint(request.headers.get("user-agent")),
    nowSec: Math.floor(nowMs / 1000),
  };
}

export async function verifyTurnstileWithCloudflare(
  token: string,
  secret: string,
  ip: string,
  fetchImpl: FetchLike = fetch,
): Promise<TurnstileVerifyResult> {
  const body = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "unknown") body.set("remoteip", ip);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetchImpl(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return { success: false };
    const payload = await response.json() as { success?: boolean; action?: string | null };
    return { success: payload.success === true, action: payload.action };
  } catch {
    return { success: false };
  } finally {
    clearTimeout(timer);
  }
}

function privateHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("Cache-Control", "private, no-store");
  return headers;
}

async function readBody(request: Request): Promise<{ ok: true; text: string } | { ok: false }> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { ok: false };
  const reader = request.body?.getReader();
  if (!reader) return { ok: true, text: "" };
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return { ok: false };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(bytes) };
}

function parseVerifyBody(contentType: string, raw: string): { token: string; returnTo: string; json: boolean } | null {
  const trimmed = raw.trim();
  const json = contentType.includes("application/json") || contentType.includes("+json") || trimmed.startsWith("{");
  try {
    if (json) {
      const data = JSON.parse(trimmed) as { token?: unknown; returnTo?: unknown };
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      return {
        token: typeof data.token === "string" ? data.token.trim() : "",
        returnTo: typeof data.returnTo === "string" ? data.returnTo : "",
        json: true,
      };
    }
    const params = new URLSearchParams(raw);
    return {
      token: (params.get("token") ?? "").trim(),
      returnTo: params.get("returnTo") ?? "",
      json: false,
    };
  } catch {
    return null;
  }
}

function verifyFailure(json: boolean, config: GateConfig, returnTo: string): Response {
  if (json) {
    return Response.json({ ok: false }, { status: 403, headers: privateHeaders() });
  }
  return challengeResponse(renderChallengePage({
    siteKey: config.siteKey,
    returnTo,
    error: VERIFY_FAILED_MESSAGE,
  }));
}

async function handleVerify(request: Request, options: TurnstileGateOptions): Promise<Response> {
  if (request.method.toUpperCase() !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: privateHeaders({ Allow: "POST" }) });
  }
  const env = options.env ?? process.env;
  const config = resolveGateConfig(env);
  if (config.mode === "off" || !config.gateSecret || !config.turnstileSecret) {
    return new Response("Not Found", { status: 404, headers: privateHeaders() });
  }
  const body = await readBody(request);
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!body.ok) return verifyFailure(contentType.includes("json"), config, "/");
  const parsed = parseVerifyBody(contentType, body.text);
  if (!parsed || !parsed.token) return verifyFailure(parsed?.json ?? contentType.includes("json"), config, sanitizeReturnTo(parsed?.returnTo));
  const returnTo = sanitizeReturnTo(parsed.returnTo);
  const nowMs = options.now?.() ?? Date.now();
  const context = clientContext(request, config, nowMs);
  const verifier = options.verifier ?? ((input) => verifyTurnstileWithCloudflare(input.token, input.secret, input.ip, options.fetchImpl));
  let result: TurnstileVerifyResult;
  try {
    result = await verifier({ token: parsed.token, secret: config.turnstileSecret, ip: context.ip });
  } catch {
    result = { success: false };
  }
  if (!result.success || (result.action != null && result.action !== TURNSTILE_GATE_ACTION)) {
    return verifyFailure(parsed.json, config, returnTo);
  }
  const cookieValue = signPassCookie({
    exp: context.nowSec + config.ttlSeconds,
    ip: context.network,
    ua: context.ua,
  }, config.gateSecret);
  const setCookie = buildPassSetCookie(cookieValue, config);
  if (!parsed.json) {
    return new Response(null, {
      status: 302,
      headers: privateHeaders({ Location: returnTo, "Set-Cookie": setCookie }),
    });
  }
  return Response.json({ ok: true, returnTo }, {
    status: 200,
    headers: privateHeaders({ "Set-Cookie": setCookie }),
  });
}

function isProtectedRequest(request: Request, pathname: string, config: GateConfig): boolean {
  const method = request.method.toUpperCase();
  if ((method === "GET" || method === "HEAD") && isPostDetailPath(pathname)) return true;
  if (config.protectGraphqlProxy && isGraphqlPath(pathname)) return true;
  return false;
}

export async function handleTurnstileGate(request: Request, options: TurnstileGateOptions = {}): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname === CHALLENGE_VERIFY_PATH) return handleVerify(request, options);
  try {
    const env = options.env ?? process.env;
    const config = resolveGateConfig(env);
    if (config.mode === "off") return null;
    if (!isProtectedRequest(request, url.pathname, config)) return null;
    if (isSafeBypassPath(url.pathname)) return null;
    if (options.isVerifiedCrawler?.(request)) return null;
    if (config.allowLoggedIn && hasSessionCookie(request.headers.get("cookie"))) return null;
    const country = options.lookupCountry ? options.lookupCountry(request) : lookupCountryHeader(request);
    if (!countryIsTargeted(country, config.countries)) return null;
    const nowMs = options.now?.() ?? Date.now();
    const context = clientContext(request, config, nowMs);
    const verdict = verifyPassCookie(readCookie(request.headers.get("cookie"), PASS_COOKIE_NAME), config.gateSecret, {
      ip: context.network,
      ua: context.ua,
      nowSec: context.nowSec,
      bindIp: config.bindIp,
    });
    if (verdict.ok) return null;
    if (config.mode === "log") {
      console.info(`[velog-web] turnstile gate shadow ${url.pathname} reason=${verdict.reason} country=${country ?? "unknown"}`);
      return null;
    }
    if (isGraphqlPath(url.pathname)) return graphqlChallenge();
    const html = renderChallengePage({ siteKey: config.siteKey, returnTo: sanitizeReturnTo(`${url.pathname}${url.search}`) });
    if (request.method.toUpperCase() === "HEAD") {
      return new Response(null, { status: 403, headers: challengeResponse(html).headers });
    }
    return challengeResponse(html);
  } catch (error) {
    console.warn("[velog-web] turnstile gate error; failing open", error instanceof Error ? error.message : error);
    return null;
  }
}
