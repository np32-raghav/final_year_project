import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { serialize } from "@/lib/utils";
import { CurrencyAmount } from "@/lib/currency";
import prisma from "@/lib/prisma";
import {
  classifyStock,
  getHighStockMultiplier,
  getInventorySummary,
} from "@/lib/inventory";
import { InventoryTable } from "@/components/dashboard/inventory/inventory-table";
import { Boxes, Package, AlertTriangle, TrendingUp, Wallet, Ban, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

async function getInventoryData() {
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

  return { rows: serialize(rows), summary };
}

function SummaryCardSkeleton() {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-8 rounded-md" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-8 w-20" />
      </CardContent>
    </Card>
  );
}

async function InventorySummaryCards() {
  const { summary } = await getInventoryData();

  const cards = [
    {
      title: "Total Items",
      value: summary.totalItems.toLocaleString(),
      icon: Package,
      color: "text-blue-600",
      bg: "bg-blue-500/10",
    },
    {
      title: "Total Stock",
      value: `${summary.totalStockQuantity.toLocaleString()} units`,
      icon: Boxes,
      color: "text-primary",
      bg: "bg-primary/10",
    },
    {
      title: "Inventory Value",
      value: <CurrencyAmount amount={summary.totalInventoryValue} />,
      icon: Wallet,
      color: "text-violet-600",
      bg: "bg-violet-500/10",
    },
    {
      title: "Low Stock",
      value: summary.lowStock.toLocaleString(),
      icon: AlertTriangle,
      color: "text-amber-600",
      bg: "bg-amber-500/10",
    },
    {
      title: "Out of Stock",
      value: summary.outOfStock.toLocaleString(),
      icon: Ban,
      color: "text-destructive",
      bg: "bg-destructive/10",
    },
    {
      title: "High Stock",
      value: summary.highStock.toLocaleString(),
      icon: TrendingUp,
      color: "text-blue-600",
      bg: "bg-blue-500/10",
    },
  ];

  return (
    <>
      {cards.map((card) => (
        <Card key={card.title} className="relative overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {card.title}
            </CardTitle>
            <div className={`h-10 w-10 rounded-xl ${card.bg} flex items-center justify-center`}>
              <card.icon className={`h-5 w-5 ${card.color}`} />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{card.value}</div>
          </CardContent>
        </Card>
      ))}
    </>
  );
}

async function InventoryTableSection() {
  const { rows } = await getInventoryData();
  return <InventoryTable products={rows} />;
}

export default function InventoryPage() {
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight">Inventory</h1>
          <p className="text-muted-foreground">
            Manage your products, stock levels, and inventory movements
          </p>
        </div>
        <Button variant="outline" asChild className="shrink-0 self-start sm:self-auto">
          <Link href="/dashboard/products">
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            Import Excel
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Suspense
          fallback={
            <>
              {Array.from({ length: 6 }).map((_, i) => (
                <SummaryCardSkeleton key={i} />
              ))}
            </>
          }
        >
          <InventorySummaryCards />
        </Suspense>
      </div>

      <Suspense fallback={<Skeleton className="h-[600px] w-full rounded-lg" />}>
        <InventoryTableSection />
      </Suspense>
    </div>
  );
}
