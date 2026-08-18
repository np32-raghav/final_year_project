import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import type { Prisma } from "@prisma/client"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Type utility to convert Prisma Decimal fields to number.
 * Recursively transforms all Decimal types in a type to number.
 */
export type Serialized<T> = T extends Prisma.Decimal
  ? number
  : T extends Date
  ? Date
  : T extends (infer U)[]
  ? Serialized<U>[]
  : T extends object
  ? { [K in keyof T]: Serialized<T[K]> }
  : T;

/**
 * Serialize Prisma data for Client Components.
 * Converts Decimal objects to numbers and handles Date serialization.
 */
export function serialize<T>(data: T): Serialized<T> {
  return JSON.parse(JSON.stringify(data, (_, value) =>
    typeof value === 'object' && value !== null && 'toNumber' in value
      ? Number(value)
      : value
  ));
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[\d\s()-]{7,20}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

export function isValidPhone(value: string): boolean {
  return PHONE_REGEX.test(value.trim());
}

/**
 * Coerce a value to a non-negative finite number, clamping negatives to 0.
 * Used to guard against negative stock/price/discount/tax values at API boundaries.
 */
export function nonNegative(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, num);
}

// Nepal mobile numbers: 10 local digits starting with 96/97/98, optionally
// prefixed with the +977 (or 977 / 00977) country code. Used for Customer
// records specifically (see /api/customers) — isValidPhone above stays as
// the generic, country-agnostic check already used for the POS/sale
// customer-info fields elsewhere.
const NEPAL_MOBILE_PREFIXES = ["96", "97", "98"];

/**
 * Normalizes a Nepal mobile number to its local 10-digit form (e.g.
 * "9812345678"), stripping spaces/dashes/parens and a leading country code.
 * Returns null if the value isn't a recognizable Nepal mobile number.
 */
export function normalizeNepalPhone(value: string): string | null {
  let digits = value.trim().replace(/[\s()-]/g, "");
  if (digits.startsWith("+977")) digits = digits.slice(4);
  else if (digits.startsWith("00977")) digits = digits.slice(5);
  else if (digits.startsWith("977") && digits.length > 10) digits = digits.slice(3);

  if (!/^\d{10}$/.test(digits)) return null;
  if (!NEPAL_MOBILE_PREFIXES.includes(digits.slice(0, 2))) return null;
  return digits;
}

export function isValidNepalPhone(value: string): boolean {
  return normalizeNepalPhone(value) !== null;
}
