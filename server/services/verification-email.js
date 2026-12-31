import crypto from "node:crypto";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import { fail } from "../utils/http.js";
import { verificationReturnTo } from "../../shared/verification.js";

const lifetime = 15 * 60_000;
const hash = (token) => crypto.createHash("sha256").update(token).digest("hex");
class MailDeliveryError extends Error {}

export function verificationMailer(env) {
  return async ({ email, link, language }) => {
    if (!env.RESEND_API_KEY)
      throw new MailDeliveryError("RESEND_API_KEY is missing.");
    if (env.RESEND_API_KEY.startsWith("RESEND_API_KEY="))
      throw new MailDeliveryError(
        "RESEND_API_KEY contains the variable assignment.",
      );
    const fromDomain = env.RESEND_FROM_DOMAIN ?? "thehometownkart.in";
    const hindi = language === "hi";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        from: `TheHometownKart <accounts@${fromDomain}>`,
        reply_to: "support@thehometownkart.in",
        to: [email],
        subject: hindi
          ? "TheHometownKart पर अपना ईमेल सत्यापित करें"
          : "Verify your email for TheHometownKart",
        text: hindi
          ? `अपना ईमेल सत्यापित करने के लिए इस लिंक को 15 मिनट के अंदर खोलें।\n\n${link}\n\nअगर आपने अनुरोध नहीं किया है तो ईमेल को अनदेखा करें।`
          : `Verify your email by opening this link within 15 minutes.\n\n${link}\n\nIf you did not request this email, you can ignore it.`,
      }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (/not authorized to send emails from/i.test(body?.message || ""))
        throw new MailDeliveryError(
          `Resend HTTP ${response.status} (key cannot send from ${fromDomain}).`,
        );
      const reason = /domain.{0,120}not verified/i.test(body?.message || "")
        ? "sender domain unverified"
        : /^[a-z]{2,}(?:_[a-z]+){1,8}$/.test(body?.name || "")
          ? body.name
          : "request rejected";
      throw new MailDeliveryError(`Resend HTTP ${response.status} (${reason}).`);
    }
  };
}

export async function sendVerification(user, email, next, env, sendMail) {
  const token = crypto.randomBytes(32).toString("hex");
  const verification = {
    email,
    hash: hash(token),
    expiresAt: new Date(Date.now() + lifetime),
    sendingUntil: new Date(Date.now() + 30_000),
  };
  const previous = await User.findOneAndUpdate(
    {
      _id: user.id,
      email: user.email,
      emailVerifiedAt: null,
      accountStatus: "active",
      $or: [
        { "verification.sendingUntil": null },
        { "verification.sendingUntil": mongoose.trusted({ $lt: new Date() }) },
      ],
      passwordVersion:
        user.passwordVersion || mongoose.trusted({ $in: [0, null] }),
    },
    { $set: { verification } },
  ).select("+verification");
  if (!previous)
    fail(
      409,
      "A verification request is already in progress or your account has changed. Please try again.",
    );
  const link = new URL("/verify-email", env.CLIENT_URL);
  link.searchParams.set("next", verificationReturnTo(next));
  link.hash = token;
  try {
    await sendMail({ email, link: link.href, language: user.language });
  } catch (error) {
    // A failed send must not overwrite a more recent request or a confirmation.
    await User.updateOne(
      { _id: user.id, "verification.hash": verification.hash },
      previous.verification
        ? { $set: { verification: previous.verification } }
        : { $unset: { verification: 1 } },
    );
    const reason =
      error instanceof MailDeliveryError
        ? error.message
        : error?.name === "TimeoutError"
          ? "Mail request timed out."
          : "Mail transport failed.";
    console.error("Verification email delivery failed.", reason);
    fail(503, "Email delivery is unavailable. Please try again later.");
  }
  await User.updateOne(
    { _id: user.id, "verification.hash": verification.hash },
    { $unset: { "verification.sendingUntil": 1 } },
  );
}

export async function confirmVerification(user, token) {
  const filter = {
    _id: user.id,
    email: user.email,
    emailVerifiedAt: null,
    accountStatus: "active",
    "verification.hash": hash(token),
    "verification.expiresAt": mongoose.trusted({ $gt: new Date() }),
  };
  const pending = await User.findOne(filter).select("+verification");
  if (!pending)
    fail(
      400,
      "This link is invalid or expired for this account. Request a new email.",
    );
  const updated = await User.findOneAndUpdate(
    filter,
    {
      $set: { email: pending.verification.email, emailVerifiedAt: new Date() },
      $unset: { verification: 1, signupEmailPending: 1 },
    },
    { returnDocument: "after" },
  );
  if (!updated)
    fail(
      400,
      "This link is invalid or expired for this account. Request a new email.",
    );
  return updated;
}
