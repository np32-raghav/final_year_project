import { promises as fs } from "fs";
import path from "path";
import zlib from "zlib";
import prisma from "@/lib/prisma";

// Backups live outside `public/` so they're never web-accessible directly —
// only through the admin-gated /api/backups/[id]/download route.
export const BACKUP_DIR = path.join(process.cwd(), "backups");

export function getBackupRetentionCount(): number {
  const raw = Number(process.env.BACKUP_RETENTION_COUNT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 7;
}

async function collectBackupData() {
  const [
    users,
    categories,
    products,
    productVariants,
    inventoryLogs,
    suppliers,
    purchases,
    purchaseItems,
    promotions,
    promotionProducts,
    coupons,
    sales,
    saleItems,
    paymentTransactions,
    settings,
    auditLogs,
  ] = await Promise.all([
    // Password hashes are deliberately excluded from backups — a backup
    // file is a downloadable artifact and must not carry credentials.
    prisma.user.findMany({ omit: { password: true } }),
    prisma.category.findMany(),
    prisma.product.findMany(),
    prisma.productVariant.findMany(),
    prisma.inventoryLog.findMany(),
    prisma.supplier.findMany(),
    prisma.purchase.findMany(),
    prisma.purchaseItem.findMany(),
    prisma.promotion.findMany(),
    prisma.promotionProduct.findMany(),
    prisma.coupon.findMany(),
    prisma.sale.findMany(),
    prisma.saleItem.findMany(),
    prisma.paymentTransaction.findMany(),
    prisma.setting.findMany(),
    prisma.auditLog.findMany(),
  ]);

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    data: {
      users,
      categories,
      products,
      productVariants,
      inventoryLogs,
      suppliers,
      purchases,
      purchaseItems,
      promotions,
      promotionProducts,
      coupons,
      sales,
      saleItems,
      paymentTransactions,
      settings,
      auditLogs,
    },
  };
}

async function applyRetention() {
  const retention = getBackupRetentionCount();
  const records = await prisma.backupRecord.findMany({
    where: { status: "SUCCESS" },
    orderBy: { startedAt: "desc" },
  });

  const toDelete = records.slice(retention);
  for (const record of toDelete) {
    try {
      await fs.unlink(path.join(BACKUP_DIR, record.filename));
    } catch {
      // File may already be gone — the DB record cleanup below still proceeds.
    }
    await prisma.backupRecord.delete({ where: { id: record.id } }).catch(() => {});
  }
}

/**
 * Runs a full backup of all critical application data to a gzip-compressed
 * JSON file under BACKUP_DIR, recording a BackupRecord either way. Never
 * throws — failures are caught and persisted as a FAILED record so they're
 * never silently reported as success (see §35).
 */
export async function runBackup(triggeredBy: string): Promise<{ success: boolean; recordId: string }> {
  const filename = `backup_${new Date().toISOString().replace(/[:.]/g, "-")}.json.gz`;

  const record = await prisma.backupRecord.create({
    data: { filename, status: "IN_PROGRESS", triggeredBy },
  });

  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });

    const payload = await collectBackupData();
    const json = JSON.stringify(payload, (_key, value) => (typeof value === "bigint" ? value.toString() : value));
    const compressed = zlib.gzipSync(Buffer.from(json, "utf-8"));

    const filePath = path.join(BACKUP_DIR, filename);
    await fs.writeFile(filePath, compressed);

    await prisma.backupRecord.update({
      where: { id: record.id },
      data: { status: "SUCCESS", sizeBytes: compressed.byteLength, completedAt: new Date() },
    });

    await applyRetention();

    return { success: true, recordId: record.id };
  } catch (error) {
    console.error("[backup] Backup failed:", error);
    await prisma.backupRecord
      .update({
        where: { id: record.id },
        data: {
          status: "FAILED",
          completedAt: new Date(),
          errorMessage: error instanceof Error ? error.message : "Unknown error",
        },
      })
      .catch(() => {});
    return { success: false, recordId: record.id };
  }
}
