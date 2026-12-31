import { before, after, test } from "node:test";
import "./helpers/mongo.js";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../app.js";
import { connectDatabase, requireTransactions } from "../config/database.js";
import { User } from "../models/User.js";
import { Session } from "../models/Session.js";
import { RateLimitCounter } from "../models/RateLimitCounter.js";
import { MongoRateLimitStore } from "../services/rate-limit-store.js";
let mongo, app, token, cookie, customerId;
const customer = {
  name: "Asha Sharma",
  email: "asha@example.com",
  phone: "9876543210",
  password: "0246",
};
before(
  async () => {
    mongo = await MongoMemoryServer.create();
    await connectDatabase(mongo.getUri());
    await Promise.all([User.init(), Session.init(), RateLimitCounter.init()]);
    app = createApp({
      JWT_SECRET: "test-secret-that-is-longer-than-thirty-two-characters",
      CLIENT_URL: "http://localhost:5173",
      NODE_ENV: "test",
    });
  },
  { timeout: 180000 },
);
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
test("health reflects actual database connection", async () => {
  await request(app).get("/api/health").expect(200);
});
test("verification protects writes, binds one-use links to the account and confirms corrected addresses", async () => {
  const sent = new Map();
  const env = {
    NODE_ENV: "test",
    CLIENT_URL: "https://qa.example.test",
    JWT_SECRET: "isolated-verification-test-secret-string",
  };
  let deliveryUnavailable = false;
  const instance = createApp(env, {
    sendMail: async ({ email, link }) => {
      if (deliveryUnavailable) throw new Error("Provider unavailable");
      sent.set(email, new URL(link));
    },
  });
  const signup = async (email) =>
    (
      await request(instance)
        .post("/api/auth/register")
        .send({ ...customer, email, next: "/checkout" })
        .expect(201)
    ).body;
  const first = await signup("typo@verification.test");
  const other = await signup("other@verification.test");
  const bearer = (account) => ({
    Authorization: "Bearer " + account.accessToken,
  });
  for (const path of [
    "/orders",
    "/class-sessions/1/book",
    "/shops/1/home-visits",
    "/shops/1/barber-queue/join",
    "/shops/apply",
  ]) {
    const denied = await request(instance)
      .post("/api" + path)
      .set(bearer(first))
      .send({})
      .expect(403);
    assert.equal(denied.body.code, "EMAIL_VERIFICATION_REQUIRED");
  }
  await request(instance).get("/api/orders/my").set(bearer(first)).expect(200);
  const original = sent.get(first.user.email);
  assert.equal(original.origin, env.CLIENT_URL);
  assert.equal(original.searchParams.get("next"), "/checkout");
  const confirm = (account, link) =>
    request(instance)
      .post("/api/auth/verification/confirm")
      .set(bearer(account))
      .send({ token: link.hash.slice(1) });
  const send = (body) =>
    request(instance)
      .post("/api/auth/verification/send")
      .set(bearer(first))
      .send(body);
  await confirm(other, original).expect(400);
  await send({ email: "fixed@verification.test", password: "wrong" }).expect(
    400,
  );
  await send({
    email: "fixed@verification.test",
    password: customer.password,
    next: "//external.test",
  }).expect(200);
  const corrected = sent.get("fixed@verification.test");
  assert.equal(corrected.searchParams.get("next"), "/account");
  assert.equal((await User.findById(first.user.id)).email, first.user.email);
  await confirm(first, original).expect(400);
  deliveryUnavailable = true;
  await send({}).expect(503);
  const results = await Promise.all([
    confirm(first, corrected),
    confirm(first, corrected),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
  assert.equal(
    results.find((result) => result.status === 200).body.user.email,
    "fixed@verification.test",
  );
  assert.equal(
    (await User.findById(first.user.id).select("+verification")).verification,
    undefined,
  );
  await request(instance)
    .post("/api/orders")
    .set(bearer(first))
    .send({})
    .expect(400);
  await User.updateOne(
    { _id: other.user.id },
    { $set: { "verification.expiresAt": new Date(0) } },
  );
  await confirm(other, sent.get(other.user.email)).expect(400);
  const retry = await signup("retry@verification.test");
  assert.equal(retry.user.emailVerified, false);
  deliveryUnavailable = false;
  await request(instance)
    .post("/api/auth/verification/send")
    .set(bearer(retry))
    .send({})
    .expect(200);
  await confirm(retry, sent.get(retry.user.email)).expect(200);
});
test("registration persists a bcrypt hash and returns a safe customer", async () => {
  const response = await request(app)
    .post("/api/auth/register")
    .send(customer)
    .expect(201);
  token = response.body.accessToken;
  cookie = response.headers["set-cookie"][0].split(";")[0];
  customerId = response.body.user.id;
  assert.equal(response.body.user.role, "customer");
  assert.equal(response.body.user.passwordHash, undefined);
  assert.match(response.headers["set-cookie"][0], /HttpOnly/);
  const saved = await User.findById(customerId).select("+passwordHash");
  assert.notEqual(saved.passwordHash, customer.password);
  assert.match(saved.passwordHash, /^\$2b\$/);
  assert.equal(
    (await Session.findOne({ userId: customerId })).tokenHash.length,
    64,
  );
});
test("duplicate account conflicts and public admin escalation is rejected", async () => {
  await request(app).post("/api/auth/register").send(customer).expect(409);
  await request(app)
    .post("/api/auth/register")
    .send({ ...customer, email: "other@example.com", role: "admin" })
    .expect(400);
});
test("registration requires exactly four digits", async () => {
  for (const password of ["123", "12345", "1e03", "abcd", " 123", 1234]) {
    await request(app)
      .post("/api/auth/register")
      .send({ ...customer, password })
      .expect(400);
  }
});
test("invalid fields, NoSQL operator payloads, and long UTF-8 passwords are rejected", async () => {
  await request(app)
    .post("/api/auth/register")
    .send({ ...customer, phone: "123" })
    .expect(400);
  await request(app)
    .post("/api/auth/login")
    .send({ email: { $ne: null }, password: "anything" })
    .expect(400);
  await request(app)
    .post("/api/auth/register")
    .send({ ...customer, password: "😀".repeat(25) })
    .expect(400);
});
test("login accepts correct credentials and rejects incorrect credentials", async () => {
  await request(app)
    .post("/api/auth/login")
    .send({ email: customer.email, password: "incorrect" })
    .expect(401);
  const response = await request(app)
    .post("/api/auth/login")
    .send({ email: customer.email, password: customer.password })
    .expect(200);
  assert.equal(response.body.user.id, customerId);
});
test("me requires valid authentication and does not expose secrets", async () => {
  await request(app).get("/api/auth/me").expect(401);
  await request(app)
    .get("/api/auth/me")
    .set("Authorization", "Bearer forged")
    .expect(401);
  const response = await request(app)
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  assert.equal(response.body.user.email, customer.email);
  assert.equal(response.body.user.passwordHash, undefined);
  assert.equal(response.headers["cache-control"], "no-store");
});
test("failed PIN attempts are limited per account across email casing", async () => {
  const attempt = (email) =>
    request(app).post("/api/auth/login").send({ email, password: "0000" });
  for (let i = 0; i < 5; i++) await attempt("pin@example.com").expect(401);
  await attempt("PIN@example.com").expect(429);
  await attempt("different@example.com").expect(401);
});
test("backend role enforcement denies customers and permits database-assigned admins", async () => {
  await request(app)
    .get("/api/admin/access")
    .set("Authorization", `Bearer ${token}`)
    .expect(403);
  await request(app)
    .get("/api/shopkeeper/access")
    .set("Authorization", `Bearer ${token}`)
    .expect(403);
  await User.findByIdAndUpdate(customerId, { role: "admin" });
  await request(app)
    .get("/api/admin/access")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  await User.findByIdAndUpdate(customerId, { role: "customer" });
});
test("refresh rotates tokens, rejects replay, and logout revokes the session", async () => {
  const response = await request(app)
    .post("/api/auth/refresh")
    .set("Cookie", cookie)
    .expect(200);
  await request(app)
    .post("/api/auth/refresh")
    .set("Cookie", cookie)
    .expect(401);
  const nextCookie = response.headers["set-cookie"][0].split(";")[0];
  await request(app)
    .post("/api/auth/logout")
    .set("Cookie", nextCookie)
    .expect(204);
  await request(app)
    .post("/api/auth/refresh")
    .set("Cookie", nextCookie)
    .expect(401);
});
test("concurrent refresh attempts consume the token exactly once", async () => {
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: customer.email, password: customer.password })
    .expect(200);
  const sharedCookie = login.headers["set-cookie"][0].split(";")[0];
  const responses = await Promise.all(
    [1, 2].map(() =>
      request(app).post("/api/auth/refresh").set("Cookie", sharedCookie),
    ),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
});
test("suspension immediately blocks existing access tokens and new login", async () => {
  await User.findByIdAndUpdate(customerId, { accountStatus: "suspended" });
  await request(app)
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${token}`)
    .expect(401);
  await request(app)
    .post("/api/auth/login")
    .send({ email: customer.email, password: customer.password })
    .expect(401);
});
test("untrusted origins, cross-site requests, invalid JSON and unknown routes fail safely", async () => {
  await request(app)
    .post("/api/auth/refresh")
    .set("Origin", "https://untrusted.example")
    .expect(403);
  await request(app)
    .post("/api/auth/refresh")
    .set("Sec-Fetch-Site", "cross-site")
    .expect(403);
  await request(app)
    .post("/api/auth/login")
    .set("Content-Type", "application/json")
    .send("{")
    .expect(400);
  await request(app).get("/api/missing").expect(404);
});
test("password-attempt throttling does not consume the valid refresh-session budget", async () => {
  await User.findByIdAndUpdate(customerId, { accountStatus: "active" });
  await RateLimitCounter.deleteMany({});
  const isolated = createApp({
    JWT_SECRET: "test-secret-that-is-longer-than-thirty-two-characters",
    CLIENT_URL: "http://localhost:5173",
    NODE_ENV: "test",
  });
  const loggedIn = await request(isolated)
    .post("/api/auth/login")
    .send({ email: customer.email, password: customer.password })
    .expect(200);
  // Alternate instances to verify all replicas share one durable budget.
  for (let i = 0; i < 39; i++)
    await request(i % 2 ? isolated : app)
      .post("/api/auth/login")
      .send({ email: "invalid", password: "wrong" })
      .expect(400);
  const throttled = await request(app)
    .post("/api/auth/login")
    .send({ email: "invalid", password: "wrong" })
    .expect(429);
  assert.match(throttled.body.message, /attempts/);
  await request(isolated)
    .post("/api/auth/refresh")
    .set("Cookie", loggedIn.headers["set-cookie"][0].split(";")[0])
    .expect(200);
});
test("standalone MongoDB is rejected by the marketplace startup transaction check", async () => {
  await assert.rejects(
    () => requireTransactions(),
    (error) => /replica set/.test(error.message),
  );
});

test("rate limit increments are atomic, namespaced and expire", async () => {
  const a = new MongoRateLimitStore("test-atomic", "test-key");
  const b = new MongoRateLimitStore("test-atomic", "test-key");
  const independent = new MongoRateLimitStore("test-other", "test-key");
  for (const store of [a, b, independent]) store.init({ windowMs: 3600000 });
  const results = await Promise.all(
    Array.from({ length: 25 }, (_, i) => (i % 2 ? a : b).increment("client")),
  );
  assert.deepEqual(
    results.map((r) => r.totalHits).sort((a, b) => a - b),
    Array.from({ length: 25 }, (_, i) => i + 1),
  );
  assert.equal((await independent.increment("client")).totalHits, 1);
  assert.ok(results[0].resetTime > new Date());
  await a.resetKey("client");
  assert.equal((await b.increment("client")).totalHits, 1);
});

test("account language is private to the account and persists at sign-in", async () => {
  await RateLimitCounter.deleteMany({});
  const data = { ...customer, email: "language@example.com", language: "hi" };
  const signup = await request(app)
    .post("/api/auth/register")
    .send(data)
    .expect(201);
  assert.equal(signup.body.user.language, "hi");
  const change = (language) =>
    request(app)
      .patch("/api/profile/language")
      .set("Authorization", "Bearer " + signup.body.accessToken)
      .send({ language });
  await request(app)
    .patch("/api/profile/language")
    .send({ language: "en" })
    .expect(401);
  await change("invalid").expect(400);
  await change("en").expect(200);
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: data.email, password: data.password })
    .expect(200);
  assert.equal(login.body.user.language, "en");
});

for (const role of ["customer", "shopkeeper", "admin"])
  test(
    role + " can change only their own password and revoke prior sessions",
    async () => {
      await RateLimitCounter.deleteMany({});
      const email = role + "-security@example.com";
      const signup = await request(app)
        .post("/api/auth/register")
        .send({ ...customer, email })
        .expect(201);
      await User.updateOne({ email }, { role });
      const change = (currentPassword, newPassword, extra = {}) =>
        request(app)
          .patch("/api/auth/password")
          .set("Authorization", "Bearer " + signup.body.accessToken)
          .send({ currentPassword, newPassword, ...extra });
      const next = role === "shopkeeper" ? "long-test-password" : "0418";
      await request(app).patch("/api/auth/password").send({}).expect(401);
      await change("9999", next).expect(400);
      await change(customer.password, next, { userId: customerId }).expect(400);
      await change(customer.password, role === "admin" ? "12a4" : "12").expect(
        400,
      );
      await change(customer.password, customer.password).expect(400);
      const updated = await change(customer.password, next).expect(200);
      assert.equal(updated.body.user.passwordHash, undefined);
      await request(app)
        .get("/api/auth/me")
        .set("Authorization", "Bearer " + signup.body.accessToken)
        .expect(401);
      await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", signup.headers["set-cookie"][0].split(";")[0])
        .expect(401);
      await request(app)
        .get("/api/auth/me")
        .set("Authorization", "Bearer " + updated.body.accessToken)
        .expect(200);
      await request(app)
        .post("/api/auth/login")
        .send({ email, password: customer.password })
        .expect(401);
      await request(app)
        .post("/api/auth/login")
        .send({ email, password: next })
        .expect(200);
    },
  );
