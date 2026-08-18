import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { isManagementRole } from "@/lib/authz";

function toDecimal(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        supplier: true,
        variants: true,
      },
    });

    if (!product) {
      return NextResponse.json(
        { message: "Product not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(product);
  } catch (error) {
    console.error("Error fetching product:", error);
    return NextResponse.json(
      { message: "Error fetching product" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id } = await params;
    const data = await request.json();
    const sku = data.sku ? String(data.sku).trim() : undefined;
    const barcode = data.barcode !== undefined ? (data.barcode ? String(data.barcode).trim() : null) : undefined;

    if (sku) {
      const existingSku = await prisma.product.findFirst({
        where: { sku, NOT: { id } },
      });

      if (existingSku) {
        return NextResponse.json({ message: "SKU already exists" }, { status: 400 });
      }
    }

    const currentProduct = await prisma.product.findUnique({ where: { id } });

    if (!currentProduct) {
      return NextResponse.json({ message: "Product not found" }, { status: 404 });
    }

    const nextStockQuantity = Math.max(0, Number(data.stockQuantity ?? currentProduct.stockQuantity));
    const nextLowStockThreshold = Math.max(0, Number(data.lowStockThreshold ?? currentProduct.lowStockThreshold));
    const nextBasePrice = Math.max(0, Number(data.basePrice ?? currentProduct.basePrice));
    const nextCostPrice = Math.max(0, Number(data.costPrice ?? currentProduct.costPrice));
    const nextTaxRate = Math.max(0, Math.min(100, Number(data.taxRate ?? currentProduct.taxRate)));

    const product = await prisma.$transaction(async (tx) => {
      const updatedProduct = await tx.product.update({
        where: { id },
        data: {
          sku: sku ?? currentProduct.sku,
          barcode,
          name: data.name ? String(data.name).trim() : currentProduct.name,
          description: data.description !== undefined ? (data.description ? String(data.description) : null) : currentProduct.description,
          image: data.image !== undefined ? (data.image ? String(data.image) : null) : currentProduct.image,
          categoryId: data.categoryId ? String(data.categoryId) : currentProduct.categoryId,
          supplierId: data.supplierId !== undefined ? (data.supplierId ? String(data.supplierId) : null) : currentProduct.supplierId,
          basePrice: toDecimal(nextBasePrice),
          costPrice: toDecimal(nextCostPrice),
          taxRate: toDecimal(nextTaxRate),
          stockQuantity: nextStockQuantity,
          lowStockThreshold: nextLowStockThreshold,
          unit: data.unit ? String(data.unit) : currentProduct.unit,
          isActive: data.isActive !== undefined ? data.isActive : currentProduct.isActive,
        },
        include: {
          category: true,
          supplier: true,
        },
      });

      if (currentProduct.stockQuantity !== nextStockQuantity) {
        await tx.inventoryLog.create({
          data: {
            productId: updatedProduct.id,
            userId: session.user.id,
            action: "ADJUSTMENT",
            quantityChange: nextStockQuantity - currentProduct.stockQuantity,
            previousQuantity: currentProduct.stockQuantity,
            newQuantity: nextStockQuantity,
            reason: "Manual inventory adjustment",
          },
        });
      }

      return updatedProduct;
    });

    return NextResponse.json(product);
  } catch (error) {
    console.error("Error updating product:", error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Error updating product" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id } = await params;

    const salesCount = await prisma.saleItem.count({
      where: { productId: id },
    });

    if (salesCount > 0) {
      await prisma.product.update({
        where: { id },
        data: { isActive: false },
      });

      return NextResponse.json({
        message: "Product deactivated (has associated sales)",
      });
    }

    await prisma.product.delete({ where: { id } });

    return NextResponse.json({ message: "Product deleted" });
  } catch (error) {
    console.error("Error deleting product:", error);
    return NextResponse.json(
      { message: "Error deleting product" },
      { status: 500 }
    );
  }
}
