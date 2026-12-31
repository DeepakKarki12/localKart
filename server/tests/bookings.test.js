import { before, after, beforeEach, test } from "node:test";
import "./helpers/mongo.js";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { createApp } from "../app.js";
import { connectDatabase } from "../config/database.js";
import { User } from "../models/User.js";
import { Shop, Notification } from "../models/marketplace.js";
import {
  ClassSession,
  ClassBooking,
  BarberTicket,
  HomeVisitLocation,
} from "../models/bookings.js";
import { nextIndiaMidnight } from "../routes/bookings.js";

let mongo, app, teacher, barber, stranger, customers, studio, salon;
const env = {
  JWT_SECRET: "booking-tests-secret-longer-than-thirty-two-characters",
  CLIENT_URL: "http://localhost:5173",
  NODE_ENV: "test",
};
const auth = (user) => ({
  Authorization: `Bearer ${jwt.sign({}, env.JWT_SECRET, { subject: user.id, issuer: "thehometownkart", audience: "thehometownkart-client", expiresIn: "1h" })}`,
});
const details = (extra = {}) => ({
  title: "Morning yoga",
  discipline: "YOGA",
  description: "Beginner online yoga",
  startsAt: new Date(Date.now() + 3600000).toISOString(),
  endsAt: new Date(Date.now() + 7200000).toISOString(),
  capacity: 2,
  joinUrl: "https://meet.example.com/private-yoga",
  ...extra,
});
const createClass = async (extra = {}) =>
  (
    await request(app)
      .post(`/api/shops/${studio.id}/class-sessions`)
      .set(auth(teacher))
      .send(details(extra))
      .expect(201)
  ).body.session;
const book = (item, user) =>
  request(app).post(`/api/class-sessions/${item._id}/book`).set(auth(user));
const join = (user) =>
  request(app).post(`/api/shops/${salon.id}/barber-queue/join`).set(auth(user));
const change = (ticket, user, status, reason) =>
  request(app)
    .patch(`/api/barber-bookings/${ticket._id}`)
    .set(auth(user))
    .send({ status, ...(reason ? { reason } : {}) });
before(
  async () => {
    mongo = await MongoMemoryReplSet.create({
      replSet: {
        count: 1,
        storageEngine: "wiredTiger",
        configSettings: { electionTimeoutMillis: 10000 },
      },
    });
    await connectDatabase(mongo.getUri());
    app = createApp(env);
    for (const model of Object.values(mongoose.models)) await model.init();
    const people = await User.create(
      [
        "teacher",
        "barber",
        "stranger",
        "customer1",
        "customer2",
        "customer3",
      ].map((name, index) => ({
        name,
        email: `${name}@bookings.test`,
        emailVerifiedAt: new Date(),
        phone: "9876543210",
        passwordHash: "not-used-in-these-token-tests",
        role: index < 3 ? "shopkeeper" : "customer",
      })),
    );
    [teacher, barber, stranger] = people;
    customers = people.slice(3);
    await User.create({
      name: "Admin",
      email: "admin@bookings.test",
      phone: "9876543211",
      passwordHash: "not-used",
      role: "admin",
    });
    [studio, salon] = await Shop.create([
      {
        ownerId: teacher.id,
        name: "Online studio",
        slug: "studio",
        category: "Yoga",
        businessType: "CLASSES",
        phone: "9876543221",
        phoneVisibility: "AFTER_ORDER",
        approvalStatus: "APPROVED",
        active: true,
      },
      {
        ownerId: barber.id,
        name: "Neighbour salon",
        slug: "salon",
        category: "Barber",
        businessType: "BARBER",
        phone: "9876543222",
        phoneVisibility: "AFTER_ORDER",
        approvalStatus: "APPROVED",
        active: true,
      },
    ]);
  },
  { timeout: 180000 },
);
beforeEach(async () => {
  await Promise.all([
    ClassSession.deleteMany({}),
    ClassBooking.deleteMany({}),
    BarberTicket.deleteMany({}),
    HomeVisitLocation.deleteMany({}),
    Notification.deleteMany({}),
  ]);
  await Shop.updateMany(
    {},
    {
      $set: {
        active: true,
        approvalStatus: "APPROVED",
        barberQueueOpen: true,
        temporarilyClosed: false,
        openingHours: [],
        barberSequence: 0,
      },
    },
  );
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

test("public class discovery filters type, shows seats and never exposes meeting links or participants", async () => {
  await createClass();
  await createClass({ discipline: "GYM", title: "Strength training" });
  const result = (
    await request(app).get("/api/class-sessions?discipline=YOGA").expect(200)
  ).body;
  assert.equal(result.total, 1);
  assert.equal(result.items[0].capacity, 2);
  assert.equal(result.items[0].reservedSeats, 0);
  assert.equal(result.items[0].shopId.name, studio.name);
  assert.equal(result.items[0].joinUrl, undefined);
  assert.equal(
    (
      await request(app)
        .get(`/api/shops/${studio.id}/class-sessions`)
        .expect(200)
    ).body.items[0].joinUrl,
    undefined,
  );
  await request(app)
    .get(`/api/class-sessions/${result.items[0]._id}/attendees`)
    .set(auth(customers[0]))
    .expect(403);
  await Shop.findByIdAndUpdate(studio.id, { active: false });
  assert.equal(
    (await request(app).get("/api/class-sessions").expect(200)).body.total,
    0,
  );
});

test("class scheduling validates ownership, type, HTTPS links, capacity and future timing", async () => {
  await request(app)
    .post(`/api/shops/${studio.id}/class-sessions`)
    .send(details())
    .expect(401);
  await request(app)
    .post(`/api/shops/${studio.id}/class-sessions`)
    .set(auth(stranger))
    .send(details())
    .expect(403);
  await request(app)
    .post(`/api/shops/${studio.id}/class-sessions`)
    .set(auth(customers[0]))
    .send(details())
    .expect(403);
  await request(app)
    .post(`/api/shops/${salon.id}/class-sessions`)
    .set(auth(barber))
    .send(details())
    .expect(400);
  for (const extra of [
    { capacity: 0 },
    { capacity: 1.5 },
    { joinUrl: "javascript:alert(1)" },
    { joinUrl: "http://meet.example.com" },
    { endsAt: new Date(Date.now() - 1000).toISOString() },
    { startsAt: new Date(Date.now() - 1000).toISOString() },
  ]) {
    await request(app)
      .post(`/api/shops/${studio.id}/class-sessions`)
      .set(auth(teacher))
      .send(details(extra))
      .expect(400);
  }
});

test("service businesses stay outside retail results and keep private phones off their pages", async () => {
  for (const path of ["/api/shops", "/api/shops?businessType=RETAIL&limit=1"]) {
    const { body } = await request(app).get(path).expect(200);
    assert.equal(body.total, 0);
  }
  const { body } = await request(app)
    .get("/api/shops?businessType=BARBER")
    .expect(200);
  assert.equal(body.items[0].slug, salon.slug);
  assert.equal(body.items[0].phone, undefined);
  const preview = await request(app)
    .get("/api/shops?view=preview&businessType=BARBER&limit=3")
    .expect(200);
  assert.deepEqual(preview.body.items.map(shop => shop.slug), [salon.slug]);
  assert.equal(preview.body.items[0].phone, undefined);
  assert.equal(preview.body.items[0].ownerId, undefined);
  assert.equal(preview.headers["vercel-cdn-cache-control"], "public, s-maxage=15");
  assert.equal(preview.headers["ratelimit-policy"], undefined);
  await request(app)
    .get("/api/shops?view=preview&businessType=BARBER&city=unlisted")
    .expect(200, { items: [] });
  for (const shop of [salon, studio]) {
    const page = await request(app)
      .get(`/api/shops/${shop.slug}?storefront=1`)
      .expect(200);
    assert.equal(page.body.shop.phone, undefined);
    assert.equal(page.body.products, undefined);
  }
});

test("concurrent class bookings cannot oversell; cancellation releases a seat and links remain customer-scoped", async () => {
  const item = await createClass({ capacity: 1 });
  const results = await Promise.all(
    customers.slice(0, 2).map((user) => book(item, user)),
  );
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  const winner =
    customers[results.findIndex((result) => result.status === 201)];
  const loser = customers.find((user) => user.id !== winner.id);
  const booking = results.find((result) => result.status === 201).body.booking;
  assert.equal((await ClassSession.findById(item._id)).reservedSeats, 1);
  await book(item, winner).expect(409);
  const mine = (
    await request(app)
      .get("/api/class-bookings/my")
      .set(auth(winner))
      .expect(200)
  ).body.items;
  assert.equal(mine[0].sessionId.joinUrl, item.joinUrl);
  assert.equal(mine[0].shopId.phone, studio.phone);
  assert.equal(
    (
      await request(app)
        .get("/api/class-bookings/my")
        .set(auth(loser))
        .expect(200)
    ).body.total,
    0,
  );
  await request(app)
    .patch(`/api/class-bookings/${booking._id}/cancel`)
    .set(auth(loser))
    .expect(404);
  await request(app)
    .patch(`/api/class-bookings/${booking._id}/cancel`)
    .set(auth(winner))
    .expect(200);
  await request(app)
    .patch(`/api/class-bookings/${booking._id}/cancel`)
    .set(auth(winner))
    .expect(200);
  assert.equal((await ClassSession.findById(item._id)).reservedSeats, 0);
  assert.equal(
    (
      await request(app)
        .get("/api/class-bookings/my")
        .set(auth(winner))
        .expect(200)
    ).body.items[0].sessionId.joinUrl,
    undefined,
  );
  await book(item, loser).expect(201);
  assert.equal((await ClassSession.findById(item._id)).reservedSeats, 1);
});

test("owner cancellation closes all class bookings, removes links and sends one cancellation per participant", async () => {
  const item = await createClass();
  await book(item, customers[0]).expect(201);
  await book(item, customers[1]).expect(201);
  await request(app)
    .get(`/api/class-sessions/${item._id}/attendees`)
    .set(auth(stranger))
    .expect(403);
  const roster = (
    await request(app)
      .get(`/api/class-sessions/${item._id}/attendees`)
      .set(auth(teacher))
      .expect(200)
  ).body;
  assert.equal(roster.total, 2);
  assert.equal(roster.items[0].customerId, undefined);
  await request(app)
    .patch(`/api/class-sessions/${item._id}/cancel`)
    .set(auth(stranger))
    .expect(403);
  await request(app)
    .patch(`/api/class-sessions/${item._id}/cancel`)
    .set(auth(teacher))
    .expect(200);
  await request(app)
    .patch(`/api/class-sessions/${item._id}/cancel`)
    .set(auth(teacher))
    .expect(200);
  assert.equal(await ClassBooking.countDocuments({ status: "CONFIRMED" }), 0);
  const admin = await User.findOne({ role: "admin" });
  const notices = await Notification.find({
    type: "BOOKING_UPDATE",
    bookingStatus: "CANCELLED",
  });
  assert.deepEqual(
    notices.map((n) => String(n.recipientId)).sort(),
    [admin.id, customers[0].id, customers[1].id].sort(),
  );
  await book(item, customers[2]).expect(409);
  const mine = (
    await request(app)
      .get("/api/class-bookings/my")
      .set(auth(customers[0]))
      .expect(200)
  ).body.items[0];
  assert.equal(mine.status, "CANCELLED");
  assert.equal(mine.shopId.phone, undefined);
  assert.equal(mine.sessionId.joinUrl, undefined);
});

test("barber queue numbers are ordered, private, and positions one and two carry the arrival alert", async () => {
  for (const user of customers) await join(user).expect(201);
  for (let index = 0; index < customers.length; index++) {
    const ticket = (
      await request(app)
        .get("/api/barber-bookings/my")
        .set(auth(customers[index]))
        .expect(200)
    ).body.items[0];
    assert.equal(ticket.number, index + 1);
    assert.equal(ticket.position, index + 1);
    assert.equal(ticket.shopId.phone, salon.phone);
    assert.equal(ticket.arriveNow, index < 2);
  }
  const publicQueue = (
    await request(app).get(`/api/shops/${salon.id}/barber-queue`).expect(200)
  ).body;
  assert.deepEqual(publicQueue, { waiting: 3, serving: null, accepting: true });
  await request(app)
    .get(`/api/manage/shops/${salon.id}/barber-queue`)
    .set(auth(customers[0]))
    .expect(403);
  await request(app)
    .get(`/api/manage/shops/${salon.id}/barber-queue`)
    .set(auth(stranger))
    .expect(403);
});

const point = { lat: 18.52, lng: 73.87, accuracy: 12 };
const visit = (user, data = point) =>
  request(app)
    .post(`/api/shops/${salon.id}/home-visits`)
    .set(auth(user))
    .send(data);
const locationFor = (ticket, user) =>
  request(app)
    .get(`/api/barber-bookings/${ticket._id}/location`)
    .set(auth(user));

test("home visits have a private location, an owner decision and no effect on waiting positions", async () => {
  await Shop.findByIdAndUpdate(salon.id, {
    coordinates: { lat: 18.53, lng: 73.87 },
  });
  const ticket = (await visit(customers[0]).expect(201)).body.ticket;
  assert.equal(ticket.status, "REQUESTED");
  assert.equal(ticket.homeVisit, true);
  assert.equal(ticket.lat, undefined);
  const notice = await Notification.findOne({
    recipientId: barber.id,
    type: "HOME_VISIT_REQUEST",
  });
  const admin = await User.findOne({ role: "admin" });
  const adminAlerts = await Notification.find({ recipientId: admin.id });
  assert.equal(adminAlerts.length, 1);
  assert.equal(adminAlerts[0].type, "HOME_VISIT_REQUEST");
  assert.equal(adminAlerts[0].barberTicketId, undefined);
  assert.ok(!JSON.stringify(adminAlerts).includes(String(point.lat)));
  assert.equal(String(notice.barberTicketId), ticket._id);
  assert.equal(notice.read, false);
  assert.ok(!JSON.stringify(notice).includes(String(point.lat)));
  await join(customers[0]).expect(409);
  await visit(customers[0]).expect(409);
  await change(ticket, stranger, "ACCEPTED").expect(403);
  await change(ticket, customers[0], "ACCEPTED").expect(409);
  await change(ticket, barber, "ONGOING").expect(409);
  await request(app)
    .patch(`/api/shops/${salon.id}`)
    .set(auth(barber))
    .send({ businessType: "CLASSES" })
    .expect(409);
  for (const person of [customers[0], customers[1], stranger])
    await locationFor(ticket, person).expect(403);
  assert.deepEqual(
    (await locationFor(ticket, barber).expect(200)).body.location,
    { ...point, phone: customers[0].phone },
  );
  const regular = (await join(customers[1]).expect(201)).body.ticket;
  const queue = (
    await request(app)
      .get(`/api/manage/shops/${salon.id}/barber-queue`)
      .set(auth(barber))
      .expect(200)
  ).body.items;
  assert.equal(queue[0].position, null);
  assert.equal(queue[0].arriveNow, false);
  assert.equal(queue[0].distanceKm.toFixed(2), "1.11");
  assert.equal(queue[0].phone, undefined);
  assert.equal(queue[1].position, 1);
  await change(regular, barber, "ACCEPTED").expect(409);
  await change(ticket, barber, "ACCEPTED").expect(200);
  assert.equal((await Notification.findById(notice.id)).read, true);
  assert.ok(
    await Notification.exists({
      recipientId: customers[0].id,
      type: "HOME_VISIT_UPDATE",
      bookingStatus: "ACCEPTED",
    }),
  );
  await change(ticket, barber, "REJECTED").expect(409);
  await change(ticket, barber, "ONGOING").expect(200);
  assert.equal(
    (await HomeVisitLocation.findById(ticket._id)).expiresAt,
    undefined,
  );
  await change(regular, barber, "ONGOING").expect(409);
  assert.deepEqual(
    (await request(app).get(`/api/shops/${salon.id}/barber-queue`).expect(200))
      .body,
    { waiting: 1, serving: null, accepting: true },
  );
  await change(ticket, barber, "COMPLETED").expect(200);
  await locationFor(ticket, barber).expect(404);
  assert.equal(await HomeVisitLocation.countDocuments(), 0);
  await change(regular, barber, "ONGOING").expect(200);
});

test("home visits validate precision, handle races, cancellation, rejection and expiry", async () => {
  for (const data of [
    {},
    { ...point, lat: 91 },
    { ...point, lng: -181 },
    { ...point, accuracy: 101 },
    { ...point, accuracy: -1 },
    { ...point, phone: "fake" },
  ])
    await visit(customers[0], data).expect(400);
  await visit(barber).expect(403);
  await Shop.findByIdAndUpdate(salon.id, { barberQueueOpen: false });
  await visit(customers[0]).expect(409);
  await Shop.findByIdAndUpdate(salon.id, { barberQueueOpen: true });
  const requests = await Promise.all([
    visit(customers[0]),
    visit(customers[0]),
  ]);
  assert.deepEqual(requests.map((r) => r.status).sort(), [201, 409]);
  const ticket = requests.find((r) => r.status === 201).body.ticket;
  await change(ticket, barber, "REJECTED").expect(200);
  await locationFor(ticket, barber).expect(404);
  assert.ok(
    await Notification.exists({
      recipientId: customers[0].id,
      bookingStatus: "REJECTED",
    }),
  );
  const next = (await visit(customers[0]).expect(201)).body.ticket;
  await change(next, customers[1], "CANCELLED").expect(403);
  await change(next, customers[0], "CANCELLED").expect(200);
  assert.equal(await HomeVisitLocation.countDocuments(), 0);
  const expired = (await visit(customers[0]).expect(201)).body.ticket;
  await BarberTicket.findByIdAndUpdate(expired._id, {
    expiresAt: new Date(Date.now() - 1000),
  });
  await locationFor(expired, barber).expect(404);
  await change(expired, barber, "ACCEPTED").expect(409);
  const mine = (
    await request(app)
      .get("/api/barber-bookings/my")
      .set(auth(customers[0]))
      .expect(200)
  ).body.items;
  assert.equal(mine[0].status, "EXPIRED");
  await join(customers[0]).expect(201);
});

test("duplicate queue joins are rejected atomically", async () => {
  const results = await Promise.all([join(customers[0]), join(customers[0])]);
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  assert.equal(await BarberTicket.countDocuments({ status: "WAITING" }), 1);
  assert.equal((await Shop.findById(salon.id)).barberSequence, 1);
});

test("barber starts only the next customer, completes one ongoing job, rejects absentees and advances waiting positions", async () => {
  const tickets = [];
  for (const user of customers)
    tickets.push((await join(user).expect(201)).body.ticket);
  await change(tickets[1], barber, "ONGOING").expect(409);
  await change(tickets[0], stranger, "ONGOING").expect(403);
  await change(tickets[0], customers[0], "ONGOING").expect(409);
  await change(tickets[0], barber, "COMPLETED").expect(409);
  const started = await Promise.all([
    change(tickets[0], barber, "ONGOING"),
    change(tickets[0], barber, "ONGOING"),
  ]);
  assert.deepEqual(started.map((result) => result.status).sort(), [200, 409]);
  await change(tickets[1], barber, "ONGOING").expect(409);
  assert.equal(
    (
      await request(app)
        .get("/api/barber-bookings/my")
        .set(auth(customers[2]))
        .expect(200)
    ).body.items[0].position,
    2,
  );
  await change(tickets[1], barber, "REJECTED").expect(409);
  await change(
    tickets[1],
    barber,
    "REJECTED",
    "Customer not present when called",
  ).expect(200);
  await change(tickets[0], barber, "COMPLETED").expect(200);
  await change(tickets[2], barber, "ONGOING").expect(200);
  assert.equal(await BarberTicket.countDocuments({ status: "ONGOING" }), 1);
  const history = (
    await request(app)
      .get(`/api/manage/shops/${salon.id}/barber-history`)
      .set(auth(barber))
      .expect(200)
  ).body;
  assert.equal(history.total, 2);
});

test("customers can cancel only their own waiting tickets and old tickets expire at India midnight", async () => {
  assert.equal(
    nextIndiaMidnight(new Date("2026-11-14T18:29:59Z")).toISOString(),
    "2026-11-14T18:30:00.000Z",
  );
  assert.equal(
    nextIndiaMidnight(new Date("2026-11-14T18:30:01Z")).toISOString(),
    "2026-11-15T18:30:00.000Z",
  );
  const first = (await join(customers[0]).expect(201)).body.ticket;
  await change(first, customers[1], "CANCELLED").expect(403);
  await BarberTicket.findByIdAndUpdate(first._id, {
    expiresAt: new Date(Date.now() - 1000),
  });
  const mine = (
    await request(app)
      .get("/api/barber-bookings/my")
      .set(auth(customers[0]))
      .expect(200)
  ).body.items[0];
  assert.equal(mine.status, "EXPIRED");
  assert.equal(mine.position, null);
  assert.equal(mine.arriveNow, false);
  await change(first, barber, "ONGOING").expect(409);
  const next = (await join(customers[0]).expect(201)).body.ticket;
  assert.equal(next.number, 2);
  assert.equal((await BarberTicket.findById(first._id)).status, "EXPIRED");
  await change(next, customers[0], "CANCELLED").expect(200);
  assert.equal(
    (await request(app).get(`/api/shops/${salon.id}/barber-queue`).expect(200))
      .body.waiting,
    0,
  );
});

test("closed or suspended businesses stop accepting bookings; business type cannot change with active appointments", async () => {
  const item = await createClass();
  await request(app)
    .patch(`/api/shops/${studio.id}`)
    .set(auth(teacher))
    .send({ businessType: "BARBER" })
    .expect(409);
  await Shop.findByIdAndUpdate(studio.id, { active: false });
  await book(item, customers[0]).expect(404);
  await request(app)
    .patch(`/api/shops/${salon.id}`)
    .set(auth(barber))
    .send({ barberQueueOpen: false })
    .expect(200);
  await join(customers[0]).expect(409);
  await Shop.findByIdAndUpdate(salon.id, { barberQueueOpen: true });
  await join(customers[0]).expect(201);
  await request(app)
    .patch(`/api/shops/${salon.id}`)
    .set(auth(barber))
    .send({ businessType: "CLASSES" })
    .expect(409);
  await Shop.findByIdAndUpdate(salon.id, { temporarilyClosed: true });
  await join(customers[1]).expect(409);
});
