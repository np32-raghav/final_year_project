import { NextRequest, NextResponse } from "next/server";
import { Prisma, type PurchaseStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isManagementRole } from "@/lib/authz";

function toDecimal(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const action = String(body?.action || "").toLowerCase();

    const statusMap: Record<string, PurchaseStatus> = {
      order: "ORDERED",
      ship: "SHIPPED",
      receive: "RECEIVED",
      complete: "COMPLETED",
      cancel: "CANCELLED",
    };

    const nextStatus = statusMap[action] || (body?.status as PurchaseStatus | undefined);

    if (!nextStatus) {
      return NextResponse.json({ message: "Invalid status action" }, { status: 400 });
    }

    const validTransitions: Record<PurchaseStatus, PurchaseStatus[]> = {
      PENDING: ["ORDERED", "CANCELLED"],
      ORDERED: ["SHIPPED", "CANCELLED"],
      SHIPPED: ["RECEIVED", "CANCELLED"],
      RECEIVED: ["COMPLETED"],
      COMPLETED: [],
      CANCELLED: [],
    };

    const purchase = await prisma.purchase.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!purchase) {
      return NextResponse.json({ message: "Purchase order not found" }, { status: 404 });
    }

    if (purchase.status === nextStatus) {
      return NextResponse.json({ message: `Purchase order is already ${nextStatus.toLowerCase()}` }, { status: 400 });
    }

    if (!validTransitions[purchase.status]?.includes(nextStatus)) {
      return NextResponse.json(
        { message: `Cannot move order from ${purchase.status.toLowerCase()} to ${nextStatus.toLowerCase()}` },
        { status: 400 }
      );
    }

    if (nextStatus === "RECEIVED") {
      const updatedPurchase = await prisma.$transaction(async (tx) => {
        for (const item of purchase.items) {
          const product = await tx.product.findUnique({
            where: { id: item.productId },
            select: { id: true, name: true, stockQuantity: true },
          });

          if (!product) {
            throw new Error(`Product not found: ${item.productId}`);
          }

          const previousQuantity = product.stockQuantity;
          const nextQuantity = previousQuantity + item.quantity;

          await tx.product.update({
            where: { id: item.productId },
            data: {
              stockQuantity: nextQuantity,
              costPrice: toDecimal(Number(item.unitCost)),
            },
          });

          await tx.inventoryLog.create({
            data: {
              productId: item.productId,
              variantId: item.variantId || null,
              userId: session.user.id,
              action: "PURCHASE",
              quantityChange: item.quantity,
              previousQuantity,
              newQuantity: nextQuantity,
              reason: "Purchase order received",
              referenceType: "purchase",
              referenceId: purchase.id,
            },
          });

          if (item.variantId) {
            await tx.productVariant.update({
              where: { id: item.variantId },
              data: { stockQuantity: { increment: item.quantity } },
            });
          }
        }

        return tx.purchase.update({
          where: { id },
          data: {
            status: "RECEIVED",
            receivedDate: new Date(),
          },
          include: {
            supplier: true,
            user: { select: { name: true, email: true } },
            items: { include: { product: true, variant: true } },
          },
        });
      });

      return NextResponse.json(updatedPurchase);
    }

    const updatedPurchase = await prisma.purchase.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(nextStatus === "CANCELLED" ? { receivedDate: null } : {}),
      },
      include: {
        supplier: true,
        user: { select: { name: true, email: true } },
        items: { include: { product: true, variant: true } },
      },
    });

    return NextResponse.json(updatedPurchase);
  } catch (error) {
    console.error("Error updating purchase status:", error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Error updating purchase order" },
      { status: 500 }
    );
  }
}
