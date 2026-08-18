import type { Product } from "@prisma/client";

// Pure helpers/constants shared between server code (dashboard, inventory
// API routes) and client components (adjust-stock dialog, inventory table).
// Deliberately has NO import of `@/lib/prisma` or anything else server-only
// — importing prisma here would pull `pg` into the browser bundle for any
// client component that needs so much as `adjustmentReasons`.

export const DEFAULT_HIGH_STOCK_MULTIPLIER = 3;

export type StockStatus = "OUT_OF_STOCK" | "LOW_STOCK" | "HIGH_STOCK" | "NORMAL";

export function getEffectiveMaxThreshold(
  product: Pick<Product, "lowStockThreshold" | "maxStockThreshold">,
  multiplier: number
): number {
  return product.maxStockThreshold ?? product.lowStockThreshold * multiplier;
}

export function classifyStock(
  product: Pick<Product, "stockQuantity" | "lowStockThreshold" | "maxStockThreshold">,
  multiplier: number
): StockStatus {
  if (product.stockQuantity <= 0) return "OUT_OF_STOCK";
  if (product.stockQuantity <= product.lowStockThreshold) return "LOW_STOCK";
  const effectiveMax = getEffectiveMaxThreshold(product, multiplier);
  if (product.stockQuantity >= effectiveMax) return "HIGH_STOCK";
  return "NORMAL";
}

export const stockStatusLabels: Record<StockStatus, string> = {
  OUT_OF_STOCK: "Out of Stock",
  LOW_STOCK: "Low Stock",
  HIGH_STOCK: "High Stock",
  NORMAL: "Normal",
};

export const adjustmentReasons = [
  "Damaged item",
  "Expired item",
  "Physical stock correction",
  "Lost item",
  "Manual correction",
  "Return",
  "Other",
] as const;

export type AdjustmentReason = (typeof adjustmentReasons)[number];

/** Maps a human reason to the closest InventoryAction enum value for the log. */
export function reasonToInventoryAction(reason: string): "ADJUSTMENT" | "DAMAGED" | "EXPIRED" | "RETURN" {
  switch (reason) {
    case "Damaged item":
      return "DAMAGED";
    case "Expired item":
      return "EXPIRED";
    case "Return":
      return "RETURN";
    default:
      return "ADJUSTMENT";
  }
}
