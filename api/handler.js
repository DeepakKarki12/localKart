import mongoose from "mongoose";
import { createApp } from "../server/app.js";
import { readEnv } from "../server/config/env.js";
import { connectDatabase, requireTransactions } from "../server/config/database.js";

// Share startup across concurrent requests in a warm function instance.
let startup;
async function initialize() {
  process.env.NODE_ENV = "production";
  process.env.TRUST_PROXY_HOPS ??= "1";
  if (!process.env.CLIENT_URL && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    process.env.CLIENT_URL = "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL;
  }
  if (!process.env.CLIENT_URL) throw new Error("Missing production origin");
  const env = readEnv();
  await connectDatabase(env.MONGODB_URI);
  await requireTransactions();
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  return createApp(env);
}

export default async function handler(req, res) {
  let app;
  try {
    startup ??= initialize().catch(error => {
      startup = undefined;
      // Only report schema field names and rule codes. Values can contain secrets.
      const details = error.name === "ZodError"
        ? error.issues.map(issue => `${issue.path.join(".")} (${issue.code})`).join(", ")
        : "";
      console.error("API initialization failed:", error.name, details);
      throw error;
    });
    app = await startup;
  } catch {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({status: "unavailable", message: "Service temporarily unavailable."});
  }
  return app(req, res);
}
