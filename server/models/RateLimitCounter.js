import mongoose from "mongoose";

// Shared counters survive serverless cold starts and are removed automatically.
export const RateLimitCounter = mongoose.model(
  "RateLimitCounter",
  new mongoose.Schema(
    {
      _id: { type: String, required: true },
      hits: { type: Number, required: true },
      expiresAt: { type: Date, required: true, expires: 0 },
    },
    { versionKey: false },
  ),
);
