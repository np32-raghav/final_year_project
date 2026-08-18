import { NextResponse } from "next/server";
import { startOfDay, startOfWeek, startOfMonth } from "date-fns";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isManagementRole } from "@/lib/authz";

const PERIODS = ["today", "week", "month", "all"] as const;
type Period = (typeof PERIODS)[number];

function getPeriodStart(period: Period): Date | undefined {
  const now = new Date();
  switch (period) {
    case "today":
      return startOfDay(now);
    case "week":
      return startOfWeek(now, { weekStartsOn: 1 });
    case "month":
      return startOfMonth(now);
    case "all":
    default:
      return undefined;
  }
}

export async function GET(request: Request) {
  try {
    const session = await auth();
    if (!session || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const periodParam = searchParams.get("period");
    const period: Period = PERIODS.includes(periodParam as Period) ? (periodParam as Period) : "month";
    const periodStart = getPeriodStart(period);

    // Only COMPLETED sales count toward "units sold" — voided sales never
    // happened, and refunded items were sold and then reversed, so neither
    // should inflate a best-sellers ranking.
    const grouped = await prisma.saleItem.groupBy({
      by: ["productId"],
      where: {
        sale: {
          status: "COMPLETED",
          ...(periodStart ? { createdAt: { gte: periodStart } } : {}),
        },
      },
      _sum: { quantity: true, total: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: 5,
    });

    const productIds = grouped.map((g) => g.productId);
    const products = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, sku: true, image: true },
    });
    const productById = new Map(products.map((p) => [p.id, p]));

    const items = grouped
      .filter((g) => productById.has(g.productId))
      .map((g) => {
        const product = productById.get(g.productId)!;
        return {
          productId: g.productId,
          name: product.name,
          sku: product.sku,
          image: product.image,
          quantitySold: g._sum.quantity ?? 0,
          revenue: Number(g._sum.total ?? 0),
        };
      });

    return NextResponse.json({ period, items });
  } catch (error) {
    console.error("Error fetching best sellers:", error);
    return NextResponse.json({ message: "Error fetching best sellers" }, { status: 500 });
  }
}
