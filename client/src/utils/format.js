export const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format((value || 0) / 100);
export const dateTime = (value) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
export const label = (value) =>
  String(value || "")
    .replaceAll("_", " ")
    .toLowerCase();
export const rupeesToPaise = (value) => Math.round(Number(value) * 100);
export { openingState as shopOpen } from "../../../shared/opening-hours.js";
export { distanceKm } from "../../../shared/location.js";
