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
