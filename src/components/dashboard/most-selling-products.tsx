"use client";

import { useEffect, useState } from "react";
import { ProductThumbnail } from "@/components/ui/product-thumbnail";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Trophy } from "lucide-react";
import { useCurrency } from "@/lib/currency";

interface BestSellerItem {
  productId: string;
  name: string;
  sku: string;
  image: string | null;
  quantitySold: number;
  revenue: number;
}

const periodOptions = [
  { value: "today", label: "Today" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "all", label: "All Time" },
];

export function MostSellingProducts() {
  const { format: formatCurrency } = useCurrency();
  const [period, setPeriod] = useState("month");
  const [items, setItems] = useState<BestSellerItem[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Deliberately doesn't clear `items` before the new fetch resolves —
    // keeps the previous period's list visible instead of flashing back to
    // a loading skeleton on every filter change.
    fetch(`/api/dashboard/best-sellers?period=${period}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed to load"))))
      .then((data) => {
        if (!cancelled) setItems(data.items);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [period]);

  return (
    <div className="space-y-3">
      <Select value={period} onValueChange={setPeriod}>
        <SelectTrigger className="w-[140px] h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {periodOptions.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {items === null ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <Trophy className="h-12 w-12 mx-auto mb-3 opacity-50" />
          <p>No sales in this period yet</p>
        </div>
      ) : (
        <div className="space-y-1">
          {items.map((item, index) => (
            <div
              key={item.productId}
              className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 transition-colors"
            >
              <span className="w-5 shrink-0 text-center text-sm font-semibold text-muted-foreground">
                {index + 1}
              </span>
              <div className="relative h-9 w-9 shrink-0 rounded-lg bg-muted flex items-center justify-center overflow-hidden">
                <ProductThumbnail src={item.image} alt={item.name} sizes="36px" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-sm truncate">{item.name}</p>
                <p className="text-xs text-muted-foreground truncate">{item.sku}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-semibold">{item.quantitySold} sold</p>
                <p className="text-xs text-muted-foreground">{formatCurrency(item.revenue)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
