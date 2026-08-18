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

// Bumped whenever the shape of collectBackupData()/RESTORE_ORDER changes in
// a way that would make an older backup file unsafe to restore automatically
// (e.g. a table added/removed). Restore rejects anything newer than this.
export const BACKUP_FORMAT_VERSION = 2;
export const BACKUP_APPLICATION_ID = "Petly POS";

// Upload size cap enforced by /api/backups/upload before the file is even
// decompressed — an oversized "backup" is rejected outright rather than
// spending memory/CPU trying to gunzip+parse it.
export const MAX_BACKUP_UPLOAD_BYTES = 200 * 1024 * 1024; // 200MB

// Delete order (child-first): every table that must be fully cleared before
// the next one is safe to clear, given the FK graph. Restore re-inserts in
// the reverse of this order (parent-first). Shared between the restore
// route and the upload-validation path so both agree on what a structurally
// valid backup must contain — see also MODEL_ACCESSOR below.
export const RESTORE_TABLE_ORDER = [
  "auditLogs",
  "inventoryLogs",
  "saleItems",
  "sales",
  "customers",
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
] as const;

export type BackupTableKey = (typeof RESTORE_TABLE_ORDER)[number];

// Maps each backup data key (plural, matching collectBackupData()'s
// payload) to the actual Prisma client model accessor (singular).
export const MODEL_ACCESSOR: Record<BackupTableKey, string> = {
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
  customers: "customer",
  sales: "sale",
  saleItems: "saleItem",
  paymentTransactions: "paymentTransaction",
  settings: "setting",
  auditLogs: "auditLog",
};

export interface BackupPayload {
  application?: string;
  version?: number;
  backupVersion?: string;
  generatedAt: string;
  counts?: Record<string, number>;
  data: Record<BackupTableKey, Record<string, unknown>[]>;
}

export class InvalidBackupError extends Error {}

/**
 * Decompresses, parses, and structurally validates a backup file's bytes —
 * checks the gzip envelope, JSON structure, application identifier, format
 * version, and presence/shape of every required data collection. Never
 * touches the database. Callers (upload + restore) must run this before
 * doing anything else with an untrusted file — a backup is never imported
 * blindly (§17).
 */
export function parseAndValidateBackup(buffer: Buffer): BackupPayload {
  let json: string;
  try {
    json = zlib.gunzipSync(buffer).toString("utf-8");
  } catch {
    throw new InvalidBackupError("The selected file is not a valid Petly POS backup (expected a gzip-compressed archive).");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new InvalidBackupError("The backup file is corrupted or is not valid JSON.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new InvalidBackupError("The backup file has an unrecognized structure.");
  }
  const payload = parsed as Record<string, unknown>;

  if (payload.application !== undefined && payload.application !== BACKUP_APPLICATION_ID) {
    throw new InvalidBackupError("This file was not created by Petly POS.");
  }

  // Backups made before versioning existed are treated as version 1.
  const version = typeof payload.version === "number" ? payload.version : 1;
  if (!Number.isFinite(version) || version < 1 || version > BACKUP_FORMAT_VERSION) {
    throw new InvalidBackupError(
      `Unsupported backup version (${String(payload.version)}). This server supports up to version ${BACKUP_FORMAT_VERSION}.`
    );
  }

  if (!payload.data || typeof payload.data !== "object") {
    throw new InvalidBackupError("The backup file is missing its data section.");
  }
  const data = payload.data as Record<string, unknown>;

  for (const key of RESTORE_TABLE_ORDER) {
    if (!(key in data)) {
      // `customers` was added in format version 2 — an older, otherwise
      // valid backup simply has no customer records to restore, not an
      // invalid file.
      if (version < 2 && key === "customers") {
        data.customers = [];
        continue;
      }
      throw new InvalidBackupError(`The backup file is missing required data: "${key}".`);
    }
    if (!Array.isArray(data[key])) {
      throw new InvalidBackupError(`The backup file has an invalid "${key}" section (expected a list).`);
    }
  }

  return { ...(payload as Omit<BackupPayload, "data">), data: data as BackupPayload["data"] };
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
    customers,
    sales,
    saleItems,
    paymentTransactions,
    settings,
    auditLogs,
  ] = await Promise.all([
    // Password hashes ARE included, deliberately — they're bcrypt hashes,
    // not the plaintext credential, and restoring the `users` table without
    // them would violate the column's NOT NULL constraint and make restore
    // impossible. This is standard practice for DB backups (the alternative
    // — a backup that can never restore its own users table — is worse).
    // What's still never captured anywhere in here: AUTH_SECRET, SMTP
    // credentials, or any other process-level secret (those live in env
    // vars, never in application tables).
    prisma.user.findMany(),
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
    prisma.customer.findMany(),
    prisma.sale.findMany(),
    prisma.saleItem.findMany(),
    prisma.paymentTransaction.findMany(),
    prisma.setting.findMany(),
    prisma.auditLog.findMany(),
  ]);

  return {
    application: BACKUP_APPLICATION_ID,
    version: BACKUP_FORMAT_VERSION,
    backupVersion: `${BACKUP_FORMAT_VERSION}.0`,
    generatedAt: new Date().toISOString(),
    counts: {
      users: users.length,
      categories: categories.length,
      products: products.length,
      productVariants: productVariants.length,
      inventoryLogs: inventoryLogs.length,
      suppliers: suppliers.length,
      purchases: purchases.length,
      purchaseItems: purchaseItems.length,
      promotions: promotions.length,
      promotionProducts: promotionProducts.length,
      coupons: coupons.length,
      customers: customers.length,
      sales: sales.length,
      saleItems: saleItems.length,
      paymentTransactions: paymentTransactions.length,
      settings: settings.length,
      auditLogs: auditLogs.length,
    },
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
      customers,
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
