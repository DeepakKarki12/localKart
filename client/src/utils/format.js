const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});
const localTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "short",
});
export const money = (value) => currency.format((value || 0) / 100);
export const dateTime = (value) => localTime.format(new Date(value));
export const label = (value) =>
  String(value || "")
    .replaceAll("_", " ")
    .toLowerCase();
export const orderLabel = (value) =>
  value === "PREPARING" ? "Accepted & preparing" : label(value);
export const rupeesToPaise = (value) => Math.round(Number(value) * 100);
export { openingState as shopOpen } from "../../../shared/opening-hours.js";
export { distanceKm } from "../../../shared/location.js";
