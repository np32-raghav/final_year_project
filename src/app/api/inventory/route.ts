import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { classifyStock, getHighStockMultiplier, getInventorySummary } from "@/lib/inventory";
import { isManagementRole } from "@/lib/authz";

export async function GET() {
  try {
    const session = await auth();
    if (!session || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const [products, multiplier, summary] = await Promise.all([
      prisma.product.findMany({
        where: { isActive: true },
        include: { category: true },
        orderBy: { updatedAt: "desc" },
      }),
      getHighStockMultiplier(),
      getInventorySummary(),
    ]);

    const rows = products.map((product) => ({
      ...product,
      status: classifyStock(product, multiplier),
    }));

    return NextResponse.json({ products: rows, summary });
  } catch (error) {
    console.error("Error fetching inventory:", error);
    return NextResponse.json(
      { message: "Error fetching inventory" },
      { status: 500 }
    );
  }
}
