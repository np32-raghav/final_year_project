import { NextResponse } from "next/server";
import type { InventoryAction } from "@prisma/client";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { adjustmentReasons, reasonToInventoryAction } from "@/lib/inventory";

type AdjustMode = "ADD" | "REMOVE" | "SET";

function isAdjustMode(value: unknown): value is AdjustMode {
  return value === "ADD" || value === "REMOVE" || value === "SET";
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    if (!["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const productId = String(body?.productId || "");
    const mode = body?.mode;
    const rawValue = Number(body?.value);
    const reason = String(body?.reason || "");
    const note = body?.note ? String(body.note).trim() : null;

    if (!productId) {
      return NextResponse.json({ message: "A product is required" }, { status: 400 });
    }
    if (!isAdjustMode(mode)) {
      return NextResponse.json({ message: "Invalid adjustment mode" }, { status: 400 });
    }
    if (!Number.isFinite(rawValue) || rawValue < 0 || !Number.isInteger(rawValue)) {
      return NextResponse.json({ message: "Quantity must be a non-negative whole number" }, { status: 400 });
    }
    if (!adjustmentReasons.includes(reason as (typeof adjustmentReasons)[number])) {
      return NextResponse.json({ message: "A valid reason is required" }, { status: 400 });
    }
    if (reason === "Other" && !note) {
      return NextResponse.json({ message: "Please describe the reason for \"Other\"" }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, name: true, stockQuantity: true, isActive: true },
      });

      if (!product) {
        throw new Error("Product not found");
      }
      if (!product.isActive) {
        throw new Error("Cannot adjust stock for an inactive product");
      }

      const previousQuantity = product.stockQuantity;
      let nextQuantity: number;
      switch (mode) {
        case "ADD":
          nextQuantity = previousQuantity + rawValue;
          break;
        case "REMOVE":
          nextQuantity = previousQuantity - rawValue;
          break;
        case "SET":
        default:
          nextQuantity = rawValue;
          break;
      }

      if (nextQuantity < 0) {
        throw new Error(`Insufficient stock: "${product.name}" only has ${previousQuantity} units available`);
      }

      await tx.product.update({
        where: { id: productId },
        data: { stockQuantity: nextQuantity },
      });

      const action: InventoryAction = reasonToInventoryAction(reason);

      const log = await tx.inventoryLog.create({
        data: {
          productId,
          userId: session.user.id,
          action,
          quantityChange: nextQuantity - previousQuantity,
          previousQuantity,
          newQuantity: nextQuantity,
          reason: note ? `${reason}: ${note}` : reason,
          referenceType: "manual",
        },
      });

      return { product: { ...product, stockQuantity: nextQuantity }, log };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("Error adjusting inventory:", error);
    const message = error instanceof Error ? error.message : "Error adjusting inventory";
    const status = message.includes("not found") || message.includes("Insufficient") || message.includes("inactive") ? 400 : 500;
    return NextResponse.json({ message }, { status });
  }
}

