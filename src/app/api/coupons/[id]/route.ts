import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { nonNegative } from "@/lib/utils";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const data = await request.json();

    const payload: Record<string, unknown> = {};

    if (data.code) payload.code = String(data.code).trim().toUpperCase();
    if (data.description !== undefined) payload.description = data.description || null;
    if (data.discountType) payload.discountType = data.discountType;
    if (data.discountValue !== undefined) payload.discountValue = new Prisma.Decimal(nonNegative(data.discountValue));
    if (data.minPurchase !== undefined) payload.minPurchase = data.minPurchase ? new Prisma.Decimal(nonNegative(data.minPurchase)) : null;
    if (data.maxDiscount !== undefined) payload.maxDiscount = data.maxDiscount ? new Prisma.Decimal(nonNegative(data.maxDiscount)) : null;
    if (data.maxUses !== undefined) payload.maxUses = data.maxUses ? Math.max(1, Math.floor(Number(data.maxUses))) : null;
    if (data.startDate) payload.startDate = new Date(data.startDate);
    if (data.endDate) payload.endDate = new Date(data.endDate);
    if (data.isActive !== undefined) payload.isActive = data.isActive;

    const coupon = await prisma.coupon.update({
      where: { id },
      data: payload,
    });

    return NextResponse.json(coupon);
  } catch (error) {
    console.error("Error updating coupon:", error);
    return NextResponse.json(
      { message: "Error updating coupon" },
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
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    await prisma.coupon.delete({ where: { id } });

    return NextResponse.json({ message: "Coupon deleted" });
  } catch (error) {
    console.error("Error deleting coupon:", error);
    return NextResponse.json(
      { message: "Error deleting coupon" },
      { status: 500 }
    );
  }
}
