import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { MongoRateLimitStore } from "../services/rate-limit-store.js";
import { authController } from "../controllers/auth.js";
import { authenticate } from "../middleware/auth.js";
export function authRoutes(env, sendMail) {
  const router = Router();
  const controller = authController(env, sendMail);
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const credentialsLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    store: new MongoRateLimitStore("credentials-ip", env.JWT_SECRET),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many sign-in attempts. Please try again in 15 minutes.",
    },
  });
  const pinLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    store: new MongoRateLimitStore("login-pin", env.JWT_SECRET),
    skip: ({ body }) =>
      typeof body?.email !== "string" ||
      typeof body.password !== "string" ||
      !/^\d{4}$/.test(body.password),
    keyGenerator: (req) => req.body.email.toLowerCase(),
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many sign-in attempts. Please try again in 15 minutes.",
    },
  });
  const refreshLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 300,
    store: new MongoRateLimitStore("refresh-ip", env.JWT_SECRET),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many session requests. Please wait before trying again.",
    },
  });
  // Per-account ceiling complements the IP limit across multiple source addresses.
  const emailSchema = z.email().max(254);
  const accountLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    store: new MongoRateLimitStore("login-account", env.JWT_SECRET),
    skip: (req) => !emailSchema.safeParse(req.body?.email).success,
    keyGenerator: (req) => req.body.email.toLowerCase(),
    message: {
      message: "Too many sign-in attempts. Please try again in 15 minutes.",
    },
  });
  const passwordLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    store: new MongoRateLimitStore("change-password", env.JWT_SECRET),
    keyGenerator: (req) => req.user.id,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many password attempts. Try again in 15 minutes.",
    },
  });
  router.patch(
    "/password",
    authenticate(env.JWT_SECRET),
    passwordLimit,
    controller.changePassword,
  );
  router.post("/register", credentialsLimit, controller.register);
  const verificationLimit = rateLimit({
    windowMs: 15 * 60_000,
    limit: 5,
    keyGenerator: (req) => req.user.id,
    store: new MongoRateLimitStore("verification-send", env.JWT_SECRET),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      message: "Too many verification emails. Please try again in 15 minutes.",
    },
  });
  const auth = authenticate(env.JWT_SECRET);
  router.get("/verification", auth, controller.verificationStatus);
  router.post(
    "/verification/send",
    credentialsLimit,
    auth,
    verificationLimit,
    controller.requestVerification,
  );
  router.post("/verification/confirm", auth, controller.confirmVerification);
  router.post(
    "/login",
    credentialsLimit,
    accountLimit,
    pinLimit,
    controller.login,
  );
  router.post("/refresh", refreshLimit, controller.refresh);
  router.post("/logout", controller.logout);
  router.get("/me", authenticate(env.JWT_SECRET), controller.me);
  return router;
}
