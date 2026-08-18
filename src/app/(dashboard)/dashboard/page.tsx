import { Suspense } from "react";
import prisma from "@/lib/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { serialize } from "@/lib/utils";
import {
  Banknote,
  Package,
  ShoppingCart,
  TrendingUp,
  AlertTriangle,
  ArrowUpRight,
  ArrowRight,
  Boxes,
  Wallet,
  ShoppingBasket,
  CheckCircle2,
} from "lucide-react";
import Link from "next/link";
import { MostSellingProducts } from "@/components/dashboard/most-selling-products";
import { format, startOfWeek, addDays } from "date-fns";
import { Skeleton } from "@/components/ui/skeleton";
import { SalesChart, type SalesChartPoint } from "@/components/dashboard/sales-chart";
import { CurrencyAmount } from "@/lib/currency";
import { getStoreSettings } from "@/lib/store-settings.server";
import {
  classifyStock,
  getHighStockMultiplier,
  getInventorySummary,
  stockStatusLabels,
  type StockStatus,
} from "@/lib/inventory";

async function getStats() {
  const today = new Date();
  const startOfToday = new Date(today.setHours(0, 0, 0, 0));
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 }); // Monday
  const weekEnd = addDays(weekStart, 7);

  const [
    totalProducts,
    todaySales,
    monthSales,
    recentSales,
    allActiveProducts,
    multiplier,
    inventorySummary,
    weekSales,
  ] = await Promise.all([
    prisma.product.count({ where: { isActive: true } }),
    prisma.sale.aggregate({
      where: { createdAt: { gte: startOfToday } },
      _sum: { total: true },
      _count: true,
    }),
    prisma.sale.aggregate({
      where: { createdAt: { gte: startOfMonth } },
      _sum: { total: true },
      _count: true,
    }),
    prisma.sale.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { name: true } },
        items: { include: { product: true } },
      },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      orderBy: { stockQuantity: "asc" },
      include: { category: true },
    }),
    getHighStockMultiplier(),
    getInventorySummary(),
    // Small enough (one calendar week) to bucket by day in JS rather than a
    // raw SQL date_trunc query, consistent with the rest of this file.
    prisma.sale.findMany({
      where: { createdAt: { gte: weekStart, lt: weekEnd } },
      select: { createdAt: true, total: true },
    }),
  ]);

  const chartData: SalesChartPoint[] = Array.from({ length: 7 }).map((_, i) => {
    const day = addDays(weekStart, i);
    const dayEnd = addDays(day, 1);
    const salesForDay = weekSales.filter((s) => s.createdAt >= day && s.createdAt < dayEnd);
    return {
      name: format(day, "EEE"),
      sales: salesForDay.reduce((sum, s) => sum + Number(s.total), 0),
      orders: salesForDay.length,
    };
  });

  // Classify every active product into one of the 4 stock states, then take
  // the most urgent ones (out of stock and low stock first) for the alerts
  // panel — normal-range products are never shown here.
  const classified = allActiveProducts
    .map((product) => ({ product, status: classifyStock(product, multiplier) }))
    .filter((entry): entry is { product: typeof entry.product; status: Exclude<StockStatus, "NORMAL"> } => entry.status !== "NORMAL");

  const statusPriority: Record<string, number> = { OUT_OF_STOCK: 0, LOW_STOCK: 1, HIGH_STOCK: 2 };
  classified.sort((a, b) => statusPriority[a.status] - statusPriority[b.status]);

  return {
    totalProducts,
    lowStockProducts: inventorySummary.lowStock,
    outOfStockProducts: inventorySummary.outOfStock,
    highStockProducts: inventorySummary.highStock,
    inventorySummary,
    todaySales: {
      total: Number(todaySales._sum.total || 0),
      count: todaySales._count,
    },
    monthSales: {
      total: Number(monthSales._sum.total || 0),
      count: monthSales._count,
    },
    recentSales: serialize(recentSales),
    stockAlerts: serialize(classified.slice(0, 6).map((entry) => ({ ...entry.product, status: entry.status }))),
    chartData,
  };
}

function StatCardSkeleton() {
  return (
    <Card className="py-4 gap-3">
      <CardHeader className="flex flex-row items-center justify-between pb-1">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-9 rounded-lg" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-7 w-28 mb-2" />
        <Skeleton className="h-4 w-20" />
      </CardContent>
    </Card>
  );
}

async function StatsCards() {
  const stats = await getStats();

  return (
    <>
      <Card className="relative overflow-hidden py-4 gap-3">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent" />
        <CardHeader className="flex flex-row items-center justify-between pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Today&apos;s Sales
          </CardTitle>
          <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
            <Banknote className="h-4 w-4 text-primary" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            <CurrencyAmount amount={stats.todaySales.total} />
          </div>
          <div className="flex items-center gap-2 mt-1">
            <Badge variant="secondary" className="text-xs">
              {stats.todaySales.count} transactions
            </Badge>
            <span className="text-xs text-emerald-600 flex items-center">
              <ArrowUpRight className="h-3 w-3" />
              +12.5%
            </span>
          </div>
        </CardContent>
      </Card>

      <Card className="relative overflow-hidden py-4 gap-3">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/5 to-transparent" />
        <CardHeader className="flex flex-row items-center justify-between pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Monthly Sales
          </CardTitle>
          <div className="h-9 w-9 rounded-lg bg-emerald-500/10 flex items-center justify-center">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            <CurrencyAmount amount={stats.monthSales.total} />
          </div>
          <div className="flex items-center gap-2 mt-1">
            <Badge variant="secondary" className="text-xs">
              {stats.monthSales.count} transactions
            </Badge>
            <span className="text-xs text-emerald-600 flex items-center">
              <ArrowUpRight className="h-3 w-3" />
              +8.2%
            </span>
          </div>
        </CardContent>
      </Card>

      <Card className="relative overflow-hidden py-4 gap-3">
        <div className="absolute inset-0 bg-gradient-to-br from-blue-500/5 to-transparent" />
        <CardHeader className="flex flex-row items-center justify-between pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Total Products
          </CardTitle>
          <div className="h-9 w-9 rounded-lg bg-blue-500/10 flex items-center justify-center">
            <Package className="h-4 w-4 text-blue-600" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{stats.totalProducts}</div>
          <p className="text-xs text-muted-foreground mt-1">
            Active products in catalog
          </p>
        </CardContent>
      </Card>

      <Card className="relative overflow-hidden py-4 gap-3">
        <div className="absolute inset-0 bg-gradient-to-br from-destructive/5 to-transparent" />
        <CardHeader className="flex flex-row items-center justify-between pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Low Stock
          </CardTitle>
          <div className="h-9 w-9 rounded-lg bg-destructive/10 flex items-center justify-center">
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-destructive">
            {stats.lowStockProducts}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Products need restocking
          </p>
        </CardContent>
      </Card>

      <Card className="relative overflow-hidden py-4 gap-3">
        <div className="absolute inset-0 bg-gradient-to-br from-violet-500/5 to-transparent" />
        <CardHeader className="flex flex-row items-center justify-between pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Inventory Value
          </CardTitle>
          <div className="h-9 w-9 rounded-lg bg-violet-500/10 flex items-center justify-center">
            <Wallet className="h-4 w-4 text-violet-600" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            <CurrencyAmount amount={stats.inventorySummary.totalInventoryValue} />
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {stats.inventorySummary.totalStockQuantity.toLocaleString()} units in stock
          </p>
        </CardContent>
      </Card>

      <Card className="relative overflow-hidden py-4 gap-3">
        <div className="absolute inset-0 bg-gradient-to-br from-amber-500/5 to-transparent" />
        <CardHeader className="flex flex-row items-center justify-between pb-1">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            Out of Stock
          </CardTitle>
          <div className="h-9 w-9 rounded-lg bg-amber-500/10 flex items-center justify-center">
            <Boxes className="h-4 w-4 text-amber-600" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {stats.outOfStockProducts}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Products need reordering
          </p>
        </CardContent>
      </Card>
    </>
  );
}

const stockAlertStyles: Record<string, { row: string; badge: "destructive" | "secondary" | "default"; badgeClassName?: string }> = {
  OUT_OF_STOCK: { row: "bg-destructive/5 border-destructive/10", badge: "destructive" },
  LOW_STOCK: { row: "bg-amber-500/5 border-amber-500/10", badge: "secondary", badgeClassName: "bg-amber-500 text-white" },
  HIGH_STOCK: { row: "bg-blue-500/5 border-blue-500/10", badge: "secondary", badgeClassName: "bg-blue-500 text-white" },
};

async function LowStockAlerts() {
  const stats = await getStats();

  if (stats.stockAlerts.length === 0) {
    return (
      <div className="text-center py-6 text-muted-foreground">
        <CheckCircle2 className="h-8 w-8 mx-auto mb-2 text-emerald-500" />
        <p className="font-medium text-foreground">All inventory levels are healthy</p>
        <p className="text-sm">No stock alerts at this time.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {stats.stockAlerts.map((product) => {
        const style = stockAlertStyles[product.status] ?? stockAlertStyles.LOW_STOCK;
        return (
          <div
            key={product.id}
            className={`flex items-center justify-between p-3 rounded-lg border ${style.row}`}
          >
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{product.name}</p>
              <p className="text-xs text-muted-foreground truncate">
                {product.category.name} &middot; {stockStatusLabels[product.status as StockStatus]}
              </p>
            </div>
            <div className="text-right ml-4 shrink-0">
              <Badge variant={style.badge} className={`text-xs ${style.badgeClassName ?? ""}`}>
                {product.stockQuantity} units
              </Badge>
              <p className="text-xs text-muted-foreground mt-1">
                Min: {product.lowStockThreshold}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

async function SalesOverviewSection() {
  const stats = await getStats();
  return <SalesChart data={stats.chartData} />;
}

async function RecentSalesSection() {
  const stats = await getStats();

  if (stats.recentSales.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <ShoppingCart className="h-12 w-12 mx-auto mb-3 opacity-50" />
        <p>No sales yet</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 w-full min-w-0">
      {stats.recentSales.map((sale) => (
        <div
          key={sale.id}
          className="flex items-center justify-between gap-3 p-3 rounded-lg hover:bg-muted/50 transition-colors w-full min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <ShoppingCart className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-sm truncate">{sale.receiptNumber}</p>
              <p className="text-xs text-muted-foreground truncate">
                {sale.customerName || "Anonymous customer"} • {sale.user.name}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="font-semibold"><CurrencyAmount amount={Number(sale.total)} /></p>
            <p className="text-xs text-muted-foreground">
              {format(sale.createdAt, "HH:mm")}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

export default async function DashboardPage() {
  const { storeName } = await getStoreSettings();
  
  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">
          Welcome to the {storeName} Point of Sale System
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Suspense
          fallback={
            <>
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </>
          }
        >
          <StatsCards />
        </Suspense>
      </div>

      {/* Sales Overview */}
      <Card>
        <CardHeader>
          <CardTitle>Sales Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-[300px] w-full" />}>
            <SalesOverviewSection />
          </Suspense>
        </CardContent>
      </Card>

      {/* Stock Alerts + Most Selling Products — the parent grid's default
          align-items: stretch (spelled out below for clarity) makes both
          cards match the taller one's height; each CardContent below gets
          flex-1 so it actually fills that stretched height instead of
          leaving blank space under a shorter card. */}
      <div className="grid gap-6 lg:grid-cols-2 items-stretch">
        <Card className="flex flex-col">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Stock Alerts</CardTitle>
            <Badge variant="destructive" className="text-xs">
              Urgent
            </Badge>
          </CardHeader>
          <CardContent className="flex-1">
            <Suspense fallback={<Skeleton className="h-48 w-full" />}>
              <LowStockAlerts />
            </Suspense>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Most Selling Products</CardTitle>
            <Link href="/dashboard/sales" className="text-xs text-primary hover:underline flex items-center gap-1">
              View All
              <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="flex-1">
            <MostSellingProducts />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 items-stretch">
        <Card className="overflow-hidden flex flex-col">
          <CardHeader>
            <CardTitle>Recent Sales</CardTitle>
          </CardHeader>
          <CardContent className="overflow-hidden flex-1">
            <Suspense fallback={<Skeleton className="h-64 w-full" />}>
              <RecentSalesSection />
            </Suspense>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Quick Access</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 auto-rows-fr gap-3 flex-1">
            <a
              href="/pos"
              className="flex flex-col items-center justify-center p-4 rounded-xl bg-primary/5 hover:bg-primary/10 transition-colors group"
            >
              <ShoppingCart className="h-8 w-8 text-primary mb-2 group-hover:scale-110 transition-transform" />
              <span className="font-medium text-sm text-center">New Sale</span>
            </a>
            <a
              href="/dashboard/products"
              className="flex flex-col items-center justify-center p-4 rounded-xl bg-blue-500/5 hover:bg-blue-500/10 transition-colors group"
            >
              <Package className="h-8 w-8 text-blue-600 mb-2 group-hover:scale-110 transition-transform" />
              <span className="font-medium text-sm text-center">Products</span>
            </a>
            <a
              href="/dashboard/sales"
              className="flex flex-col items-center justify-center p-4 rounded-xl bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors group"
            >
              <TrendingUp className="h-8 w-8 text-emerald-600 mb-2 group-hover:scale-110 transition-transform" />
              <span className="font-medium text-sm text-center">Reports</span>
            </a>
            <a
              href="/dashboard/low-stock"
              className="flex flex-col items-center justify-center p-4 rounded-xl bg-destructive/5 hover:bg-destructive/10 transition-colors group"
            >
              <AlertTriangle className="h-8 w-8 text-destructive mb-2 group-hover:scale-110 transition-transform" />
              <span className="font-medium text-sm text-center">Low Stock</span>
            </a>
            <a
              href="/dashboard/inventory"
              className="flex flex-col items-center justify-center p-4 rounded-xl bg-violet-500/5 hover:bg-violet-500/10 transition-colors group"
            >
              <Boxes className="h-8 w-8 text-violet-600 mb-2 group-hover:scale-110 transition-transform" />
              <span className="font-medium text-sm text-center">Inventory</span>
            </a>
            <a
              href="/dashboard/purchases"
              className="flex flex-col items-center justify-center p-4 rounded-xl bg-amber-500/5 hover:bg-amber-500/10 transition-colors group"
            >
              <ShoppingBasket className="h-8 w-8 text-amber-600 mb-2 group-hover:scale-110 transition-transform" />
              <span className="font-medium text-sm text-center">Purchases</span>
            </a>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
