import { matchesPasswordRule, passwordHint } from "../../shared/password.js";
import crypto from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { User, publicUser } from "../models/User.js";
import { Session } from "../models/Session.js";
import {
  registerSchema,
  loginSchema,
  changePasswordSchema,
} from "../validators/auth.js";
import { recordLoginFailure } from "../services/security-events.js";
import {
  sendVerification,
  confirmVerification,
} from "../services/verification-email.js";
import { z } from "zod";
import { fail } from "../utils/http.js";
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const lifetime = 7 * 24 * 60 * 60 * 1000;
export function authController(env, sendMail) {
  const cookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
  };
  const accessToken = (user) =>
    jwt.sign({ pv: user.passwordVersion }, env.JWT_SECRET, {
      subject: user.id,
      expiresIn: "15m",
      algorithm: "HS256",
      issuer: "thehometownkart",
      audience: "thehometownkart-client",
    });
  async function issue(user, res) {
    const token = crypto.randomBytes(48).toString("hex");
    await Session.create({
      userId: user.id,
      passwordVersion: user.passwordVersion,
      tokenHash: hash(token),
      expiresAt: new Date(Date.now() + lifetime),
    });
    res.cookie("lc_refresh", token, { ...cookieOptions, maxAge: lifetime });
    return { user: publicUser(user), accessToken: accessToken(user) };
  }
  return {
    register: async (req, res) => {
      const data = registerSchema
        .extend({ next: z.string().max(450).optional() })
        .parse(req.body);
      const passwordHash = await bcrypt.hash(data.password, 12);
      const user = await User.create({
        name: data.name,
        language: data.language,
        email: data.email,
        phone: data.phone,
        passwordHash,
        signupEmailPending: true,
        role: "customer",
      });
      try {
        await sendVerification(user, user.email, data.next, env, sendMail);
      } catch (error) {
        // The account exists and can retry delivery from its verification screen.
        if (error.status !== 503) throw error;
      }
      res.status(201).json(await issue(user, res));
    },
    verificationStatus: async (req, res) => {
      const user = await User.findById(req.user.id).select("+verification");
      res.json({
        canCorrectEmail: user.signupEmailPending === true,
        pendingEmail:
          user.verification?.expiresAt > new Date()
            ? user.verification.email
            : null,
      });
    },
    requestVerification: async (req, res) => {
      const { email, password, next } = z
        .strictObject({
          email: registerSchema.shape.email.optional(),
          password: z.string().max(256).optional(),
          next: z.string().max(450).optional(),
        })
        .parse(req.body);
      const user = await User.findById(req.user.id).select(
        "+verification +passwordHash",
      );
      if (user.emailVerifiedAt) fail(409, "Your email is already verified.");
      const target = email || user.verification?.email || user.email;
      if (email && email !== user.email) {
        if (!user.signupEmailPending)
          fail(403, "Verify the email already associated with this account.");
        if (!password || !(await bcrypt.compare(password, user.passwordHash)))
          fail(400, "Current password is incorrect.");
        if (await User.exists({ email }))
          fail(409, "This email address is unavailable.");
      }
      await sendVerification(user, target, next, env, sendMail);
      res.json({ pendingEmail: target });
    },
    confirmVerification: async (req, res) => {
      const { token } = z
        .strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/) })
        .parse(req.body);
      const user = await confirmVerification(req.user, token);
      res.json({ user: publicUser(user) });
    },
    login: async (req, res) => {
      const data = loginSchema.parse(req.body);
      const user = await User.findOne({ email: data.email }).select(
        "+passwordHash",
      );
      // Always perform bcrypt work to reduce account enumeration via timing.
      const fallback =
        "$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";
      const valid = await bcrypt.compare(
        data.password,
        user?.passwordHash || fallback,
      );
      if (!user || !valid || user.accountStatus !== "active") {
        await recordLoginFailure(req, data.email, env.JWT_SECRET, user?._id);
        return res.status(401).json({ message: "Invalid email or password." });
      }
      res.json(await issue(user, res));
    },
    changePassword: async (req, res) => {
      const { currentPassword, newPassword } = changePasswordSchema.parse(
        req.body,
      );
      const user = await User.findById(req.user.id).select("+passwordHash");
      if (
        !user ||
        user.accountStatus !== "active" ||
        user.passwordVersion !== req.user.passwordVersion ||
        !(await bcrypt.compare(currentPassword, user.passwordHash))
      )
        return res
          .status(400)
          .json({ message: "Current password is incorrect." });
      if (!matchesPasswordRule(newPassword))
        return res.status(400).json({ message: passwordHint });
      if (await bcrypt.compare(newPassword, user.passwordHash))
        return res
          .status(400)
          .json({ message: "Choose a different password." });

      // Compare the previous hash so two concurrent changes cannot both succeed.
      const updated = await User.findOneAndUpdate(
        {
          _id: user.id,
          accountStatus: "active",
          passwordHash: user.passwordHash,
          role: user.role,
        },
        {
          $set: { passwordHash: await bcrypt.hash(newPassword, 12) },
          $inc: { passwordVersion: 1 },
        },
        { returnDocument: "after" },
      );
      if (!updated)
        return res.status(409).json({ message: "Please sign in again." });
      req.app.get("io")?.in(user.id).disconnectSockets(true);
      // The version check also rejects old sessions racing the cleanup.
      await Session.deleteMany({
        userId: user.id,
        passwordVersion: mongoose.trusted({ $ne: updated.passwordVersion }),
      });
      res.json(await issue(updated, res));
    },
    refresh: async (req, res) => {
      const token = req.cookies.lc_refresh;
      if (typeof token !== "string" || token.length !== 96)
        return res.status(401).json({ message: "Please sign in." });
      // Atomic consumption prevents simultaneous use of the same refresh token.
      const session = await Session.findOneAndDelete({
        tokenHash: hash(token),
        expiresAt: mongoose.trusted({ $gt: new Date() }),
      });
      if (!session)
        return res.status(401).json({ message: "Please sign in again." });
      const user = await User.findById(session.userId);
      if (
        !user ||
        user.accountStatus !== "active" ||
        user.passwordVersion !== session.passwordVersion
      )
        return res.status(401).json({ message: "Account unavailable." });
      res.json(await issue(user, res));
    },
    logout: async (req, res) => {
      if (typeof req.cookies.lc_refresh === "string")
        await Session.deleteOne({ tokenHash: hash(req.cookies.lc_refresh) });
      res.clearCookie("lc_refresh", cookieOptions);
      res.status(204).end();
    },
    me: (req, res) => res.json({ user: publicUser(req.user) }),
  };
}
