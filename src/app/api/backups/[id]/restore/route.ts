import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import {
  BACKUP_DIR,
  RESTORE_TABLE_ORDER,
  MODEL_ACCESSOR,
  parseAndValidateBackup,
  InvalidBackupError,
  type BackupTableKey,
} from "@/lib/backup";

// Categories are inserted with parentId cleared first, then patched in a
// second pass, since a category's parent may appear later in its own
// table's backup order.
const RESTORE_ORDER = RESTORE_TABLE_ORDER;

const DATE_FIELDS: Record<BackupTableKey, string[]> = {
  users: ["createdAt", "updatedAt"],
  categories: ["createdAt", "updatedAt"],
  products: ["createdAt", "updatedAt"],
  productVariants: ["createdAt", "updatedAt"],
  inventoryLogs: ["createdAt"],
  suppliers: ["createdAt", "updatedAt"],
  purchases: ["createdAt", "updatedAt", "expectedDate", "receivedDate"],
  purchaseItems: ["createdAt"],
  promotions: ["startDate", "endDate", "createdAt", "updatedAt"],
  promotionProducts: [],
  coupons: ["startDate", "endDate", "createdAt", "updatedAt"],
  customers: ["createdAt", "updatedAt"],
  sales: ["createdAt", "updatedAt"],
  saleItems: ["createdAt"],
  paymentTransactions: ["verifiedAt", "createdAt", "updatedAt"],
  settings: ["createdAt", "updatedAt"],
  auditLogs: ["createdAt"],
};

function reviveDates<T extends Record<string, unknown>>(table: BackupTableKey, rows: T[]): T[] {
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

    // Never blindly import — full structural validation (gzip envelope,
    // JSON, application id, format version, required tables) runs even for
    // a backup this same server created, since the file on disk could in
    // principle have been tampered with or partially written (§17).
    let data: ReturnType<typeof parseAndValidateBackup>["data"];
    try {
      data = parseAndValidateBackup(compressed).data;
    } catch (error) {
      if (error instanceof InvalidBackupError) {
        return NextResponse.json({ message: error.message }, { status: 400 });
      }
      throw error;
    }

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
