import { expect, test } from "bun:test";
import { handleRequest } from "../../server";
import type { EnvLike } from "./redisClient";
import { isSsrBypassPath } from "./ssrCache";

const env = { CACHE_PURGE_API_KEY: " secret ", NODE_ENV: "test" };
const prefix = "velog-web:test:ssr:v1:";
const bearer = { Authorization: "Bearer secret" };

function fakeRedis(...pages: [string, string[]][]) {
  const scans: string[][] = [];
  const batches: string[][] = [];
  const deleted = new Set<string>();
  return {
    scans, batches, deleted,
    async send(command: string, args: string[]) {
      if (command === "SCAN") {
        scans.push(args);
        return pages.shift() ?? ["0", []];
      }
      if (command !== "DEL") throw new Error("Unexpected command");
      batches.push(args);
      const before = deleted.size;
      for (const key of args) deleted.add(key);
      return deleted.size - before;
    },
  };
}

async function purge(body?: string, headers: HeadersInit = bearer, redis = fakeRedis(), config: EnvLike = env, method = "POST") {
  const request = new Request("https://example.com/api/cache/purge", { method, headers, body });
  const response = await handleRequest(request, false, {
    async fetch() { throw new Error("Unexpected SSR"); },
  }, { env: config, cachePurge: { redisProvider: () => redis } });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(response.headers.get("content-type")).toBe("application/json");
  expect(response.headers.has("vary")).toBe(false);
  expect(response.headers.has("x-velog-cache")).toBe(false);
  return response;
}

test("GET bypasses SSR and returns JSON with Allow even when disabled", async () => {
  expect(isSsrBypassPath("/api/cache/purge")).toBe(true);
  const response = await purge(undefined, {}, fakeRedis(), {}, "GET");
  expect(response.status).toBe(405);
  expect(response.headers.get("allow")).toBe("POST");
  expect(await response.json()).toMatchObject({ ok: false });
});

test("unset or blank secret disables purge", async () => {
  for (const config of [{}, { CACHE_PURGE_API_KEY: "  " }]) {
    const response = await purge(undefined, bearer, fakeRedis(), config);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: "cache purge disabled" });
  }
});

test("missing or incorrect credentials fail before parsing or executing", async () => {
  const redis = fakeRedis();
  const invalid: HeadersInit[] = [{}, { Authorization: "Basic secret" }, { Authorization: "Bearer x" }, { "X-Cache-Purge-Key": "wrong!" }];
  for (const headers of invalid) {
    const response = await purge("{", headers, redis);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, error: "unauthorized" });
  }
  expect(redis.scans).toEqual([]);
});

test("invalid requests never partially purge", async () => {
  const redis = fakeRedis();
  for (const body of ["{", " ", "null", "true", "[]", "{}", '{"all":false}', '{"all":true,"other":1}',
    '{"all":true,"paths":["/"]}', '{"paths":[]}', '{"paths":"/"}', '{"paths":["/",1]}',
    '{"paths":["relative"]}', '{"paths":["//host"]}', '{"paths":["/#frag"]}']) {
    expect((await purge(body, bearer, redis)).status).toBe(400);
  }
  expect(redis.scans).toEqual([]);
  expect(redis.batches).toEqual([]);
});

test("Bearer homepage purge removes only the exact path and query variants", async () => {
  const root = prefix + "/";
  const redis = fakeRedis(["0", [root + "?page=2", root + "recent", root + "@user/post?x=1"]]);
  const response = await purge('{"paths":["/"]}', bearer, redis);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, scope: "paths", paths: ["/"], deleted: 2 });
  expect(redis.scans).toEqual([["0", "MATCH", root + "\\?*", "COUNT", "200"]]);
  expect(redis.batches).toEqual([[root], [root + "?page=2"]]);
});

test("custom key header, escaped namespace and paths, query stripping and deduplication", async () => {
  const redis = fakeRedis();
  const path = "/@user/a[*]\\b";
  const response = await purge(JSON.stringify({ paths: [path + "?x=1", path, "/post"] }),
    { "X-Cache-Purge-Key": "secret" }, redis, { ...env, SSR_CACHE_NAMESPACE: " prod*? " });
  expect(await response.json()).toEqual({ ok: true, scope: "paths", paths: [path, "/post"], deleted: 2 });
  expect(redis.scans[0][2]).toBe("velog-web:prod\\*\\?:ssr:v1:/@user/a\\[\\*\\]\\\\b\\?*");
  expect(redis.batches).toEqual([["velog-web:prod*?:ssr:v1:" + path], ["velog-web:prod*?:ssr:v1:/post"]]);
});

test("all and empty body follow SCAN cursors, bound DEL batches and count actual deletions", async () => {
  const keys = Array.from({ length: 201 }, (_, i) => prefix + "/" + i);
  for (const body of ['{"all":true}', undefined]) {
    const redis = fakeRedis(["31", []], ["8", [...keys, "velog-web:test:rl:ip", "velog-web:other:ssr:v1:/"]],
      ["0", [keys[0], prefix + "/last"]]);
    const response = await purge(body, bearer, redis);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, scope: "all", deleted: 202 });
    expect(redis.scans).toEqual(["0", "31", "8"].map(cursor => [cursor, "MATCH", prefix + "*", "COUNT", "200"]));
    expect(redis.batches.map(batch => batch.length)).toEqual([200, 1, 2]);
    expect([...redis.deleted]).toEqual([...keys, prefix + "/last"]);
  }
});

test("unconfigured Redis and command failures return 503 without error details", async () => {
  const response = await handleRequest(new Request("https://example.com/api/cache/purge", {
    method: "POST", headers: bearer,
  }), false, { async fetch() { throw new Error("Unexpected SSR"); } }, { env });
  expect(response.status).toBe(503);
  const redis = fakeRedis();
  redis.send = async () => { throw new Error("sensitive"); };
  for (const body of [undefined, '{"paths":["/"]}']) {
    const failed = await purge(body, bearer, redis);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ ok: false, error: "redis unavailable" });
  }
});
