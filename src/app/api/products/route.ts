import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { isManagementRole } from "@/lib/authz";

function toDecimal(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

export async function GET() {
  try {
    // Product management data (cost price, supplier, full catalog) — not
    // used by POS (which gets its product list via a server-rendered prop),
    // so this is safe to restrict to management roles.
    const session = await auth();
    if (!session || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const products = await prisma.product.findMany({
      include: {
        category: true,
        supplier: true,
        variants: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(products);
  } catch (error) {
    console.error("Error fetching products:", error);
    return NextResponse.json(
      { message: "Error fetching products" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const data = await request.json();
    const sku = String(data.sku || "").trim();
    const barcode = data.barcode ? String(data.barcode).trim() : null;

    if (!sku) {
      return NextResponse.json({ message: "SKU is required" }, { status: 400 });
    }

    const existingSku = await prisma.product.findUnique({ where: { sku } });

    if (existingSku) {
      return NextResponse.json({ message: "SKU already exists" }, { status: 400 });
    }

    if (barcode) {
      const existingBarcode = await prisma.product.findUnique({ where: { barcode } });
      if (existingBarcode) {
        return NextResponse.json({ message: "Barcode already exists" }, { status: 400 });
      }
    }

    const stockQuantity = Math.max(0, Number(data.stockQuantity || 0));
    const lowStockThreshold = Math.max(0, Number(data.lowStockThreshold || 0));
    const basePrice = Math.max(0, Number(data.basePrice || 0));
    const costPrice = Math.max(0, Number(data.costPrice || 0));
    const taxRate = Math.max(0, Math.min(100, Number(data.taxRate || 0)));

    const product = await prisma.$transaction(async (tx) => {
      const createdProduct = await tx.product.create({
        data: {
          sku,
          barcode,
          name: String(data.name || "").trim(),
          description: data.description ? String(data.description) : null,
          image: data.image ? String(data.image) : null,
          categoryId: String(data.categoryId || ""),
          supplierId: data.supplierId ? String(data.supplierId) : null,
          basePrice: toDecimal(basePrice),
          costPrice: toDecimal(costPrice),
          taxRate: toDecimal(taxRate),
          stockQuantity,
          lowStockThreshold,
          unit: String(data.unit || "unit"),
          isActive: data.isActive !== false,
        },
        include: {
          category: true,
          supplier: true,
        },
      });

      if (stockQuantity > 0) {
        await tx.inventoryLog.create({
          data: {
            productId: createdProduct.id,
            userId: session.user.id,
            action: "ADJUSTMENT",
            quantityChange: stockQuantity,
            previousQuantity: 0,
            newQuantity: stockQuantity,
            reason: "Initial product stock",
          },
        });
      }

      return createdProduct;
    });

    return NextResponse.json(product, { status: 201 });
  } catch (error) {
    console.error("Error creating product:", error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Error creating product" },
      { status: 500 }
    );
  }
}
