import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import zlib from "zlib";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { BACKUP_DIR } from "@/lib/backup";

// Tables are cleared in this (child-first) order, then re-inserted in the
// reverse (parent-first) order, so foreign key constraints are respected in
// both directions. Categories are inserted with parentId cleared first, then
// patched in a second pass, since a category's parent may appear later in
// its own table's backup order.
const RESTORE_ORDER: (keyof RestoreData)[] = [
  "auditLogs",
  "inventoryLogs",
  "saleItems",
  "sales",
  "purchaseItems",
  "purchases",
  "paymentTransactions",
  "promotionProducts",
  "coupons",
  "promotions",
  "productVariants",
  "products",
  "categories",
  "suppliers",
  "settings",
  "users",
];

// Maps each backup data key (plural, matching lib/backup.ts's collected
// payload) to the actual Prisma client model accessor (singular).
const MODEL_ACCESSOR: Record<string, string> = {
  users: "user",
  categories: "category",
  products: "product",
  productVariants: "productVariant",
  inventoryLogs: "inventoryLog",
  suppliers: "supplier",
  purchases: "purchase",
  purchaseItems: "purchaseItem",
  promotions: "promotion",
  promotionProducts: "promotionProduct",
  coupons: "coupon",
  sales: "sale",
  saleItems: "saleItem",
  paymentTransactions: "paymentTransaction",
  settings: "setting",
  auditLogs: "auditLog",
};

interface RestoreData {
  users: Record<string, unknown>[];
  categories: Record<string, unknown>[];
  products: Record<string, unknown>[];
  productVariants: Record<string, unknown>[];
  inventoryLogs: Record<string, unknown>[];
  suppliers: Record<string, unknown>[];
  purchases: Record<string, unknown>[];
  purchaseItems: Record<string, unknown>[];
  promotions: Record<string, unknown>[];
  promotionProducts: Record<string, unknown>[];
  coupons: Record<string, unknown>[];
  sales: Record<string, unknown>[];
  saleItems: Record<string, unknown>[];
  paymentTransactions: Record<string, unknown>[];
  settings: Record<string, unknown>[];
  auditLogs: Record<string, unknown>[];
}

const DATE_FIELDS: Record<string, string[]> = {
  users: ["createdAt", "updatedAt"],
  categories: ["createdAt", "updatedAt"],
  products: ["createdAt", "updatedAt"],
  productVariants: ["createdAt", "updatedAt"],
  inventoryLogs: ["createdAt"],
  suppliers: ["createdAt", "updatedAt"],
  purchases: ["createdAt", "updatedAt", "expectedDate", "receivedDate"],
  purchaseItems: ["createdAt"],
  promotions: ["startDate", "endDate", "createdAt", "updatedAt"],
  coupons: ["startDate", "endDate", "createdAt", "updatedAt"],
  sales: ["createdAt", "updatedAt"],
  saleItems: ["createdAt"],
  paymentTransactions: ["verifiedAt", "createdAt", "updatedAt"],
  settings: ["createdAt", "updatedAt"],
  auditLogs: ["createdAt"],
};

function reviveDates<T extends Record<string, unknown>>(table: string, rows: T[]): T[] {
  const fields = DATE_FIELDS[table] || [];
  if (fields.length === 0) return rows;
  return rows.map((row) => {
    const copy: Record<string, unknown> = { ...row };
    for (const field of fields) {
      if (copy[field]) copy[field] = new Date(copy[field] as string);
    }
    return copy as T;
  });
}

/**
 * Restores all critical tables from a previously-created backup file.
 *
 * HIGH RISK: this replaces live data. Requires ADMIN and an explicit
 * `{ confirm: "RESTORE" }` in the request body — the UI additionally makes
 * the operator type "RESTORE" before this call is ever made.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    if (body?.confirm !== "RESTORE") {
      return NextResponse.json(
        { message: 'Restore not confirmed. Send { "confirm": "RESTORE" } to proceed.' },
        { status: 400 }
      );
    }

    const { id } = await params;
    const record = await prisma.backupRecord.findUnique({ where: { id } });
    if (!record || record.status !== "SUCCESS") {
      return NextResponse.json({ message: "Backup not found" }, { status: 404 });
    }

    const filePath = path.join(BACKUP_DIR, path.basename(record.filename));
    const compressed = await fs.readFile(filePath);
    const json = zlib.gunzipSync(compressed).toString("utf-8");
    const parsed = JSON.parse(json) as { data: RestoreData };
    const data = parsed.data;

    await prisma.$transaction(
      async (tx) => {
        // Delete child-first.
        for (const table of RESTORE_ORDER) {
          const accessor = MODEL_ACCESSOR[table];
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (tx as any)[accessor].deleteMany({});
        }

        // Re-insert parent-first (reverse of delete order).
        for (const table of [...RESTORE_ORDER].reverse()) {
          const accessor = MODEL_ACCESSOR[table];
          const rows = reviveDates(table, data[table] || []);
          if (rows.length === 0) continue;

          if (table === "categories") {
            const withoutParent = rows.map((r) => ({ ...r, parentId: null }));
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await (tx as any).category.createMany({ data: withoutParent });
            for (const row of rows) {
              if (row.parentId) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                await (tx as any).category.update({
                  where: { id: row.id as string },
                  data: { parentId: row.parentId },
                });
              }
            }
            continue;
          }

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (tx as any)[accessor].createMany({ data: rows });
        }
      },
      { timeout: 120_000 }
    );

    return NextResponse.json({ message: "Restore completed successfully" });
  } catch (error) {
    console.error("Error restoring backup:", error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Error restoring backup" },
      { status: 500 }
    );
  }
}
