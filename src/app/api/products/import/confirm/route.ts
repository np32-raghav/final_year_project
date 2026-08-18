import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import type { ParsedProductRow } from "@/lib/import/products";

function toDecimal(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const rows: (ParsedProductRow & { row: number })[] = Array.isArray(body?.rows) ? body.rows : [];

    if (rows.length === 0) {
      return NextResponse.json({ message: "No rows to import" }, { status: 400 });
    }

    const errors: { row: number; message: string }[] = [];
    let imported = 0;

    // Each row is inserted independently so one bad row (e.g. a SKU that was
    // taken by a concurrent request after validation) can't abort the rest
    // of an otherwise-valid batch, while each individual insert is still
    // atomic with its opening InventoryLog entry.
    for (const row of rows) {
      try {
        const category = await prisma.category.findUnique({ where: { id: row.categoryId } });
        if (!category) throw new Error(`Category no longer exists`);

        const existingSku = await prisma.product.findUnique({ where: { sku: row.sku } });
        if (existingSku) throw new Error(`SKU "${row.sku}" already exists`);

        if (row.barcode) {
          const existingBarcode = await prisma.product.findUnique({ where: { barcode: row.barcode } });
          if (existingBarcode) throw new Error(`Barcode "${row.barcode}" already exists`);
        }

        await prisma.$transaction(async (tx) => {
          const created = await tx.product.create({
            data: {
              name: row.name,
              sku: row.sku,
              barcode: row.barcode,
              categoryId: row.categoryId,
              supplierId: row.supplierId,
              description: row.description,
              basePrice: toDecimal(row.sellingPrice),
              costPrice: toDecimal(row.purchasePrice),
              taxRate: toDecimal(row.taxRate),
              stockQuantity: row.stockQuantity,
              lowStockThreshold: row.minStock,
              maxStockThreshold: row.maxStock,
              unit: row.unit,
              isActive: row.isActive,
            },
          });

          if (row.stockQuantity > 0) {
            await tx.inventoryLog.create({
              data: {
                productId: created.id,
                userId: session.user.id,
                action: "ADJUSTMENT",
                quantityChange: row.stockQuantity,
                previousQuantity: 0,
                newQuantity: row.stockQuantity,
                reason: "Bulk import — initial stock",
                referenceType: "import",
              },
            });
          }
        });

        imported++;
      } catch (error) {
        errors.push({
          row: row.row,
          message: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    return NextResponse.json({ imported, failed: errors.length, errors });
  } catch (error) {
    console.error("Error confirming product import:", error);
    return NextResponse.json({ message: "Error importing products" }, { status: 500 });
  }
}
