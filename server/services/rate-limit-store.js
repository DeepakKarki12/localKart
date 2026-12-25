import crypto from "node:crypto";
import mongoose from "mongoose";
import { RateLimitCounter } from "../models/RateLimitCounter.js";

// Each fixed window gets a separate key. Atomic increments share the budget
// among all Vercel function instances, even across concurrent requests.
export class MongoRateLimitStore {
  localKeys = false;

  constructor(namespace, secret) {
    this.namespace = namespace;
    this.prefix = namespace + ':'; // Distinguish independent limits in express-rate-limit diagnostics.
    this.secret = secret;
  }

  init({ windowMs }) {
    this.windowMs = windowMs;
  }

  window(key) {
    const bucket = Math.floor(Date.now() / this.windowMs);
    const _id = crypto
      .createHmac("sha256", this.secret)
      .update(JSON.stringify([this.namespace, bucket, key]))
      .digest("hex");
    return { _id, expiresAt: new Date((bucket + 1) * this.windowMs) };
  }

  async increment(key) {
    const { _id, expiresAt } = this.window(key);
    const filter = { _id };
    const update = {
      $inc: { hits: 1 },
      $setOnInsert: { expiresAt },
    };
    let counter;
    try {
      counter = await RateLimitCounter.findOneAndUpdate(filter, update, {
        upsert: true,
        returnDocument: "after",
      }).lean();
    } catch (error) {
      // Two simultaneous first requests can race on the unique _id.
      if (error.code !== 11000) throw error;
      counter = await RateLimitCounter.findOneAndUpdate(
        filter,
        { $inc: { hits: 1 } },
        { returnDocument: "after" },
      ).lean();
    }
    if (!counter) throw new Error("Rate limit counter unavailable");
    return { totalHits: counter.hits, resetTime: expiresAt };
  }

  async decrement(key) {
    const { _id } = this.window(key);
    await RateLimitCounter.updateOne(
      { _id, hits: mongoose.trusted({ $gt: 0 }) },
      { $inc: { hits: -1 } },
    );
  }

  async resetKey(key) {
    const { _id } = this.window(key);
    await RateLimitCounter.deleteOne({ _id });
  }
}
