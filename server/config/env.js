import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "node:url";
import { z } from "zod";
dotenv.config({
  path: fileURLToPath(new URL("../../.env", import.meta.url)),
  quiet: true,
});
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_URL: z.url().default("http://localhost:5173"),
  MONGODB_URI: z.string().min(1),
  MONGODB_EXPECTED_DATABASE: z.string().min(1).optional(),
  JWT_SECRET: z.string().min(32),
  PICKUP_ENCRYPTION_SECRET: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(32).optional(),
  ),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_DOMAIN: z.hostname().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(3).default(0),
  SERVE_CLIENT: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});
export function readEnv(source = process.env) {
  const env = schema.parse(source);
  if (env.MONGODB_EXPECTED_DATABASE) {
    // The driver resolves the database name without opening a connection.
    const client = new mongoose.mongo.MongoClient(env.MONGODB_URI);
    if (client.db().databaseName !== env.MONGODB_EXPECTED_DATABASE) {
      const error = new Error("MONGODB_URI must select MONGODB_EXPECTED_DATABASE.");
      error.publicMessage = error.message;
      throw error;
    }
  }
  return env;
}
