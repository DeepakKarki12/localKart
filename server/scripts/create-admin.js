import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { readEnv } from "../config/env.js";
import { connectDatabase } from "../config/database.js";
import { changePasswordSchema, registerSchema } from "../validators/auth.js";
import { matchesPasswordRule, passwordHint } from "../../shared/password.js";
import { User } from "../models/User.js";

const uriKeys = {
  dev: "MONGODB_URI",
  qa: "qamongouri",
  prod: "prodmongouri",
};
class SetupError extends Error {}

const adminSchema = registerSchema.extend({
  password: changePasswordSchema.shape.newPassword.refine(
    matchesPasswordRule,
    passwordHint,
  ),
});

function adminEnvironment(target) {
  // A single deployed backend can still use admin:create with its own URI.
  if (target === undefined) return readEnv();
  if (!Object.hasOwn(uriKeys, target)) {
    throw new SetupError("Choose dev, qa or prod.");
  }
  const key = uriKeys[target];
  if (!process.env[key]) throw new SetupError(`Missing ${key} for ${target}.`);
  return readEnv({
    ...process.env,
    MONGODB_URI: process.env[key],
    MONGODB_EXPECTED_DATABASE: `db_${target}`,
  });
}

async function createAdmin(target) {
  const env = adminEnvironment(target);
  const passwordKey = target
    ? `ADMIN_PASSWORD_${target.toUpperCase()}`
    : "ADMIN_PASSWORD";
  const data = adminSchema.parse({
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    phone: process.env.ADMIN_PHONE,
    password: process.env[passwordKey] ?? process.env.ADMIN_PASSWORD,
  });
  await connectDatabase(env.MONGODB_URI);
  await User.init();
  const database = mongoose.connection.name;
  const existing = await User.findOne({ email: data.email }).select(
    "role accountStatus",
  );
  if (existing) {
    if (existing.role !== "admin") {
      throw new SetupError(
        `Email already belongs to a non-admin in ${database}. Choose another ADMIN_EMAIL.`,
      );
    }
    if (existing.accountStatus === "suspended") {
      throw new SetupError(`Administrator is suspended in ${database}.`);
    }
    console.log(
      `Administrator already exists in ${database}. Existing password kept.`,
    );
    return;
  }
  await User.create({
    name: data.name,
    email: data.email,
    phone: data.phone,
    passwordHash: await bcrypt.hash(data.password, 12),
    role: "admin",
  });
  console.log(
    `Administrator created in ${database}. Remove setup passwords when finished.`,
  );
}

try {
  await createAdmin(process.argv[2]);
} catch (error) {
  if (error.name === "ZodError") {
    for (const issue of error.issues) {
      console.error(`Invalid ${issue.path.join(".")}. ${issue.message}`);
    }
  } else {
    const reason =
      error instanceof SetupError
        ? error.message
        : error.publicMessage || error.name;
    console.error("Admin setup failed:", reason);
  }
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
