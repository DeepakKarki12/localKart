import { test } from "node:test";
import assert from "node:assert/strict";
import { MongoRateLimitStore } from "../services/rate-limit-store.js";
import { RateLimitCounter } from "../models/RateLimitCounter.js";

test("shared limiter uses a private key, atomic update, and separate buckets", async (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const calls = [];
  const data = new Map();
  t.mock.method(
    RateLimitCounter,
    "findOneAndUpdate",
    (filter, update, options) => ({
      async lean() {
        calls.push({ filter, update, options });
        const row = data.get(filter._id) ?? { hits: 0 };
        row.hits += update.$inc.hits;
        data.set(filter._id, row);
        return row;
      },
    }),
  );
  const a = new MongoRateLimitStore("login", "fake-test-key");
  const b = new MongoRateLimitStore("login", "fake-test-key");
  const c = new MongoRateLimitStore("refresh", "fake-test-key");
  for (const store of [a, b, c]) store.init({ windowMs: 60000 });
  assert.equal((await a.increment("example@example.test")).totalHits, 1);
  assert.equal((await b.increment("example@example.test")).totalHits, 2);
  assert.equal((await c.increment("example@example.test")).totalHits, 1);
  assert.equal(calls[0].filter._id, calls[1].filter._id);
  assert.notEqual(calls[0].filter._id, calls[2].filter._id);
  assert.match(calls[0].filter._id, /^[a-f0-9]{64}$/);
  assert.equal(calls[0].options.upsert, true);
  assert.equal(
    calls[0].update.$setOnInsert.expiresAt.getTime(),
    (Math.floor(now / 60000) + 1) * 60000,
  );
  assert.equal(RateLimitCounter.schema.path("expiresAt").options.expires, 0);
});

test("initial counter collision retries without a second upsert", async (t) => {
  let calls = 0;
  t.mock.method(
    RateLimitCounter,
    "findOneAndUpdate",
    (filter, update, options) => ({
      async lean() {
        calls++;
        if (calls === 1)
          throw Object.assign(new Error("duplicate id"), { code: 11000 });
        assert.equal(options.upsert, undefined);
        assert.equal(update.$inc.hits, 1);
        return { hits: 2 };
      },
    }),
  );
  const store = new MongoRateLimitStore("collision", "fake-test-key");
  store.init({ windowMs: 60000 });
  assert.equal((await store.increment("client")).totalHits, 2);
  assert.equal(calls, 2);
});

test("database errors fail closed instead of silently bypassing limits", async (t) => {
  t.mock.method(RateLimitCounter, "findOneAndUpdate", () => ({
    async lean() {
      throw new Error("database unavailable");
    },
  }));
  const store = new MongoRateLimitStore("outage", "fake-test-key");
  store.init({ windowMs: 60000 });
  await assert.rejects(store.increment("client"), /database unavailable/);
});
