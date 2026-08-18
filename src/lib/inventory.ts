import prisma from "@/lib/prisma";
import {
  DEFAULT_HIGH_STOCK_MULTIPLIER,
  classifyStock,
} from "@/lib/inventory-shared";

// Server-only inventory helpers (touch Prisma/the DB). Client components
// must import the pure pieces (classifyStock, adjustmentReasons, stock
// status labels/types, etc.) from "@/lib/inventory-shared" instead — never
// from this file — so `pg`/Prisma never end up in a browser bundle.
export * from "@/lib/inventory-shared";

let cachedMultiplier: { value: number; expiresAt: number } | null = null;

/**
 * The multiplier applied to a product's lowStockThreshold to compute its
 * effective "high stock" ceiling when maxStockThreshold isn't set on the
 * product itself. Configurable via the `high_stock_multiplier` setting.
 * Cached briefly in-process to avoid a settings lookup on every request.
 */
export async function getHighStockMultiplier(): Promise<number> {
  if (cachedMultiplier && cachedMultiplier.expiresAt > Date.now()) {
    return cachedMultiplier.value;
  }
  try {
    const setting = await prisma.setting.findUnique({
      where: { key: "high_stock_multiplier" },
    });
    const parsed = setting ? Number(setting.value) : NaN;
    const value = Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_HIGH_STOCK_MULTIPLIER;
    cachedMultiplier = { value, expiresAt: Date.now() + 60_000 };
    return value;
  } catch {
    return DEFAULT_HIGH_STOCK_MULTIPLIER;
  }
}

export interface InventorySummary {
  totalItems: number;
  totalStockQuantity: number;
  totalInventoryValue: number;
  outOfStock: number;
  lowStock: number;
  highStock: number;
  normal: number;
}

/**
 * Aggregates inventory-wide stats across all active products. Reused by the
 * dashboard and the dedicated Inventory page so the numbers never diverge.
 */
export async function getInventorySummary(): Promise<InventorySummary> {
  const [products, multiplier] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true },
      select: {
        stockQuantity: true,
        lowStockThreshold: true,
        maxStockThreshold: true,
        costPrice: true,
      },
    }),
    getHighStockMultiplier(),
  ]);

  const summary: InventorySummary = {
    totalItems: products.length,
    totalStockQuantity: 0,
    totalInventoryValue: 0,
    outOfStock: 0,
    lowStock: 0,
    highStock: 0,
    normal: 0,
  };

  for (const product of products) {
    summary.totalStockQuantity += product.stockQuantity;
    summary.totalInventoryValue += product.stockQuantity * Number(product.costPrice);

    switch (classifyStock(product, multiplier)) {
      case "OUT_OF_STOCK":
        summary.outOfStock++;
        break;
      case "LOW_STOCK":
        summary.lowStock++;
        break;
      case "HIGH_STOCK":
        summary.highStock++;
        break;
      default:
        summary.normal++;
    }
  }

  return summary;
}
