import { z } from "zod";
export const languageSchema = z.enum(["en", "hi"]);
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: z
      .string()
      .min(1)
      .refine(
        (value) => Buffer.byteLength(value, "utf8") <= 72,
        "Password must fit within 72 bytes.",
      ),
  })
  .strict();
export const registerSchema = z
  .object({
    language: languageSchema.optional(),
    name: z.string().trim().min(2).max(100),
    email: z
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
    phone: z
      .string()
      .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
    password: z.string().regex(/^\d{4}$/, "Use exactly 4 digits."),
  })
  .strict();
export const loginSchema = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
    password: z.string().min(1).max(256),
  })
  .strict();
