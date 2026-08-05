import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { nonNegative } from "@/lib/utils";

export async function GET() {
  try {
    const session = await auth();
    if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const coupons = await prisma.coupon.findMany({
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(coupons);
  } catch (error) {
    console.error("Error fetching coupons:", error);
    return NextResponse.json(
      { message: "Error fetching coupons" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const data = await request.json();
    const code = String(data.code || "").trim().toUpperCase();

    if (!code) {
      return NextResponse.json({ message: "Coupon code is required" }, { status: 400 });
    }

    const existingCoupon = await prisma.coupon.findUnique({ where: { code } });
    if (existingCoupon) {
      return NextResponse.json({ message: "Coupon code already exists" }, { status: 400 });
    }

    const coupon = await prisma.coupon.create({
      data: {
        code,
        description: data.description || null,
        discountType: data.discountType,
        discountValue: new Prisma.Decimal(nonNegative(data.discountValue)),
        minPurchase: data.minPurchase ? new Prisma.Decimal(nonNegative(data.minPurchase)) : null,
        maxDiscount: data.maxDiscount ? new Prisma.Decimal(nonNegative(data.maxDiscount)) : null,
        maxUses: data.maxUses ? Math.max(1, Math.floor(Number(data.maxUses))) : null,
        usedCount: 0,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        isActive: data.isActive !== false,
      },
    });

    return NextResponse.json(coupon, { status: 201 });
  } catch (error) {
    console.error("Error creating coupon:", error);
    return NextResponse.json(
      { message: "Error creating coupon" },
      { status: 500 }
    );
  }
}
