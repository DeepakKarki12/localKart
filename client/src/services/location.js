import { z } from "zod";

const locationSchema = z.object({
  city: z.string().max(100),
  neighborhood: z.string().max(100),
  pinCode: z.string().regex(/^$|^[1-9]\d{5}$/),
  coordinates: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
});

export function readLocation() {
  if (typeof window !== "undefined") {
    try {
      const saved = JSON.parse(localStorage.getItem("lc-location"));
      const parsed = locationSchema.safeParse(saved);
      if (parsed.success) return parsed.data;
    } catch {}
  }
  return { city: "", neighborhood: "", pinCode: "" };
}
