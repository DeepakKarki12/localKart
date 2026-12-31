// Only destinations that can initiate this flow may be put in an email link.
export function verificationReturnTo(value, fallback = "/account") {
  if (typeof value !== "string" || value.length > 450) return fallback;
  if (
    /^\/(checkout|apply|classes|account|bookings|cart|shops|barbers)$/.test(
      value,
    )
  )
    return value;
  if (/^\/shop\/[a-z0-9-]+$/i.test(value)) return value;
  if (
    value === "/" ||
    value === "/?service=classes" ||
    value === "/?service=barbers"
  )
    return value;
  return fallback;
}
