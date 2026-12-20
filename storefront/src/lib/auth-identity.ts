import { createHash } from "node:crypto";

export function normalizePhone(value: string): string {
  return value.replace(/\D/g, "");
}

export function phoneToAuthEmail(phone: string): string {
  const normalized = normalizePhone(phone);
  const digest = createHash("sha256").update(normalized).digest("hex");
  return `py-${digest}@auth.pyinsara.invalid`;
}

export function isValidPhone(phone: string): boolean {
  const normalized = normalizePhone(phone);
  return normalized.length >= 7 && normalized.length <= 15;
}
