import { getSharedRedis, type EnvLike } from "./redisClient";

type Budget = {
  ip: string;
  proof?: string;
  windowSeconds: number;
  max: number;
  inspect: boolean;
  enforce: boolean;
  blockEligible: boolean;
  strikeLimit: number;
  strikeWindowMs: number;
  blockMs: number;
};

type Result = { count: number; resetAt: number; blocked?: boolean; retryAfter?: number; wouldBlock?: boolean; challenge?: string };
export interface RateLimitStore {
  check(budget: Budget, nowMs: number): Promise<Result>;
}

function boundedSet<T>(map: Map<string, T>, key: string, value: T, capacity: number) {
  map.delete(key);
  if (map.size >= capacity) map.delete(map.keys().next().value!);
  map.set(key, value);
}

type Challenge = { id: string; until: number };

function temporaryBlock(nowMs: number, remainingMs: number): Result {
  return {
    count: 0, blocked: true, resetAt: Math.ceil((nowMs + remainingMs) / 1000),
    retryAfter: Math.max(1, Math.ceil(remainingMs / 1000)),
  };
}

export function createMemoryRateLimitStore(capacity = 10_000): RateLimitStore {
  const views = new Map<string, number[]>();
  const strikes = new Map<string, number[]>();
  const blocks = new Map<string, number>();
  const observations = new Map<string, number>();
  const challenges = new Map<string, Challenge>();
  return {
    async check({ ip, proof, windowSeconds, max, inspect, enforce, blockEligible, strikeLimit, strikeWindowMs, blockMs }, now) {
      const duration = windowSeconds * 1000;
      const blockedUntil = blocks.get(ip);
      if (blockEligible && blockedUntil && blockedUntil > now) {
        return temporaryBlock(now, blockedUntil - now);
      }
      if (blockedUntil && blockedUntil <= now) blocks.delete(ip);
      const pending = challenges.get(ip);
      if (pending && pending.until > now) {
        if (!enforce || proof !== pending.id) {
          return { count: max + 1, resetAt: Math.ceil(Math.min(pending.until, now + duration) / 1000),
            challenge: pending.id };
        }
        // Start the grace period only when a verified browser comes back.
        if (!inspect && pending.until === Infinity) pending.until = now + duration;
      } else if (pending) challenges.delete(ip);
      if (inspect) return { count: 0, resetAt: 0 };

      const recent = (views.get(ip) ?? []).filter(time => time > now - duration);
      recent.push(now);
      const resetAt = Math.ceil((recent[0] + duration) / 1000);
      if (recent.length <= max) {
        boundedSet(views, ip, recent, capacity);
        return { count: recent.length, resetAt };
      }
      views.delete(ip);
      const violations = (strikes.get(ip) ?? []).filter(time => time > now - strikeWindowMs);
      violations.push(now);
      let wouldBlock = false;
      if (violations.length >= strikeLimit) {
        strikes.delete(ip);
        if (blockEligible) {
          challenges.delete(ip);
          boundedSet(blocks, ip, now + blockMs, capacity);
          return temporaryBlock(now, blockMs);
        }
        if ((observations.get(ip) ?? 0) <= now) {
          boundedSet(observations, ip, now + blockMs, capacity);
          wouldBlock = true;
        }
      } else {
        boundedSet(strikes, ip, violations, capacity);
      }
      const id = (wouldBlock ? "observe:" : "") + crypto.randomUUID();
      boundedSet(challenges, ip, { id, until: enforce ? Infinity : recent[0] + duration }, capacity);
      return { count: max + 1, resetAt, challenge: id, wouldBlock };
    },
  };
}

// All keys share a hash slot. Redis time and a single script serialize requests across
// ECS tasks. Lists preserve ties at millisecond precision, including simultaneous views.
const CHECK_LIMIT = `
local views, strikes, block, gate, observed = unpack(KEYS)
local duration, max = tonumber(ARGV[1]), tonumber(ARGV[2])
local inspect, enforce = ARGV[3] == '1', ARGV[4] == '1'
local strikeLimit, strikeWindowMs, blockMs = tonumber(ARGV[8]), tonumber(ARGV[9]), tonumber(ARGV[10])
local blockEligible = ARGV[7] == '1'
local ttl = blockEligible and redis.call('PTTL', block) or -1
if ttl >= 0 then return {0, ttl, 1, ''} end

local pending = redis.call('GET', gate)
if pending then
  local remaining = redis.call('PTTL', gate)
  if not enforce or pending ~= ARGV[5] then
    return {max + 1, remaining < 0 and duration or remaining, 0, pending}
  end
  if not inspect and remaining < 0 then redis.call('PEXPIRE', gate, duration) end
end
if inspect then return {0, 0, 0, ''} end

local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local oldest = redis.call('LINDEX', views, -1)
while oldest and tonumber(oldest) <= now - duration do
  redis.call('RPOP', views)
  oldest = redis.call('LINDEX', views, -1)
end
local count = redis.call('LPUSH', views, now)
ttl = (tonumber(oldest) or now) + duration - now
if count <= max then
  redis.call('PEXPIRE', views, duration)
  return {count, ttl, 0, ''}
end

redis.call('DEL', views)
local previous = redis.call('LINDEX', strikes, strikeLimit - 2)
local id, status = ARGV[6], 0
if previous and tonumber(previous) > now - strikeWindowMs then
  redis.call('DEL', strikes)
  if blockEligible then
    redis.call('SET', block, '1', 'PX', blockMs)
    redis.call('DEL', gate)
    return {0, blockMs, 1, ''}
  end
  -- Record one hypothetical ban per IP per block interval without denying verification.
  if redis.call('SET', observed, '1', 'PX', blockMs, 'NX') then
    id, status = 'observe:' .. id, 2
  end
else
  redis.call('LPUSH', strikes, now)
  redis.call('LTRIM', strikes, 0, strikeLimit - 2)
  redis.call('PEXPIRE', strikes, strikeWindowMs)
end
redis.call('SET', gate, id)
if not enforce then redis.call('PEXPIRE', gate, ttl) end
return {count, ttl, status, id}
`;

export function createRedisRateLimitStore(env: EnvLike, provider = getSharedRedis): RateLimitStore | null {
  const redis = provider(env);
  if (!redis) return null;
  return {
    async check({ ip, proof, windowSeconds, max, inspect, enforce, blockEligible, strikeLimit, strikeWindowMs, blockMs }, nowMs) {
      const prefix = "rl:{" + ip + "}:";
      const result = await redis.send("EVAL", [
        CHECK_LIMIT, "5", prefix + "views", prefix + "strikes", prefix + "block", prefix + "gate", prefix + "observed",
        String(windowSeconds * 1000), String(max), inspect ? "1" : "0", enforce ? "1" : "0",
        proof ?? "", crypto.randomUUID(), blockEligible ? "1" : "0",
        String(strikeLimit), String(strikeWindowMs), String(blockMs),
      ]);
      if (!Array.isArray(result) || result.length !== 4 || !result.slice(0, 3).every(Number.isSafeInteger)
        || typeof result[3] !== "string") throw new Error("Invalid Redis rate limit reply");
      const [count, ttlMs, status, id] = result;
      if (status === 1) return temporaryBlock(nowMs, ttlMs);
      return { count, resetAt: Math.ceil((nowMs + ttlMs) / 1000), blocked: false,
        wouldBlock: status === 2, challenge: id || undefined };
    },
  };
}
