export const passwordHint = "Use 4 digits or at least 12 characters.";

export function matchesPasswordRule(value) {
  return /^\d{4}$/.test(value) || value.trim().length >= 12;
}
