import mongoose from "mongoose";
import { address } from "./marketplace.js";
import { passTiers } from "../../shared/membership.js";
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true,
    },
    phone: { type: String, required: true },
    emailVerifiedAt: Date,
    signupEmailPending: Boolean,
    verification: {
      type: new mongoose.Schema({
        hash: String,
        email: String,
        expiresAt: Date,
        sendingUntil: Date,
      }, { _id: false }),
      select: false,
    },
    language: { type: String, enum: ["en", "hi"] },
    passwordVersion: { type: Number, default: 0 },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ["customer", "shopkeeper", "admin"],
      default: "customer",
    },
    accountStatus: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
    },
    addresses: { type: [address], default: [] },
    membershipTier: { type: String, enum: passTiers },
    membershipActive: { type: Boolean, default: false },
  },
  { timestamps: true },
);
export const User = mongoose.model("User", schema);
export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    phone: user.phone,
    language: user.language,
    role: user.role,
    accountStatus: user.accountStatus,
    addresses: user.addresses,
    membershipTier: user.membershipTier ?? null,
    membershipActive: user.membershipActive === true,
  };
}
