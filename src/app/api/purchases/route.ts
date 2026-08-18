import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { nonNegative } from "@/lib/utils";
import { isManagementRole } from "@/lib/authz";

function generatePurchaseNumber() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, "0");
  return `PO-${year}${month}-${random}`;
}

function toDecimal(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

export async function GET() {
  try {
    const session = await auth();
    if (!session || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const purchases = await prisma.purchase.findMany({
      include: {
        supplier: true,
        user: { select: { name: true, email: true } },
        items: {
          include: {
            product: true,
            variant: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(purchases);
  } catch (error) {
    console.error("Error fetching purchases:", error);
    return NextResponse.json(
      { message: "Error fetching purchases" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const {
      supplierId,
      items,
      notes,
      expectedDate,
      shipping = 0,
      tax = 0,
    } = body;

    if (!supplierId) {
      return NextResponse.json({ message: "Supplier is required" }, { status: 400 });
    }

    if (!items || items.length === 0) {
      return NextResponse.json({ message: "At least one item is required" }, { status: 400 });
    }

    const normalizedItems = items.map((item: Record<string, unknown>) => ({
      productId: String(item.productId || ""),
      variantId: item.variantId ? String(item.variantId) : null,
      quantity: Math.max(0, Math.floor(Number(item.quantity || 0))),
      unitCost: Math.max(0, Number(item.unitCost || 0)),
    }));

    const subtotal = normalizedItems.reduce(
      (sum: number, item: { quantity: number; unitCost: number }) => sum + item.quantity * item.unitCost,
      0
    );
    const safeTax = nonNegative(tax);
    const safeShipping = nonNegative(shipping);
    const total = subtotal + safeTax + safeShipping;

    const purchase = await prisma.$transaction(async (tx) => {
      const createdPurchase = await tx.purchase.create({
        data: {
          purchaseNumber: generatePurchaseNumber(),
          supplierId,
          userId: session.user.id,
          subtotal: toDecimal(subtotal),
          tax: toDecimal(safeTax),
          shipping: toDecimal(safeShipping),
          total: toDecimal(total),
          notes,
          expectedDate: expectedDate ? new Date(expectedDate) : null,
          items: {
            create: normalizedItems.map((item: { productId: string; variantId: string | null; quantity: number; unitCost: number }) => ({
              productId: item.productId,
              variantId: item.variantId || null,
              quantity: item.quantity,
              unitCost: toDecimal(item.unitCost),
              total: toDecimal(item.quantity * item.unitCost),
            })),
          },
        },
        include: {
          supplier: true,
          items: {
            include: {
              product: true,
            },
          },
        },
      });

      return createdPurchase;
    });

    return NextResponse.json(purchase, { status: 201 });
  } catch (error) {
    console.error("Error creating purchase:", error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Error creating purchase order" },
      { status: 500 }
    );
  }
}
