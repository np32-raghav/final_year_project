"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Search, Boxes, MoreHorizontal, SlidersHorizontal, History as HistoryIcon } from "lucide-react";
import { useCurrency } from "@/lib/currency";
import { type Serialized } from "@/lib/utils";
import type { Product, Category } from "@prisma/client";
import type { StockStatus } from "@/lib/inventory-shared";
import { AdjustStockDialog } from "./adjust-stock-dialog";
import { InventoryHistorySheet } from "./inventory-history-sheet";
import { format } from "date-fns";

type InventoryProduct = Serialized<Product & { category: Category; status: StockStatus }>;

interface InventoryTableProps {
  products: InventoryProduct[];
}

const statusBadge: Record<StockStatus, { label: string; className: string }> = {
  OUT_OF_STOCK: { label: "Out of Stock", className: "bg-destructive text-destructive-foreground" },
  LOW_STOCK: { label: "Low Stock", className: "bg-amber-500 text-white" },
  HIGH_STOCK: { label: "High Stock", className: "bg-blue-500 text-white" },
  NORMAL: { label: "Normal", className: "bg-secondary text-secondary-foreground" },
};

export function InventoryTable({ products }: InventoryTableProps) {
  const router = useRouter();
  const { format: formatCurrency } = useCurrency();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StockStatus | "ALL">("ALL");
  const [adjustProduct, setAdjustProduct] = useState<InventoryProduct | null>(null);
  const [historyProduct, setHistoryProduct] = useState<InventoryProduct | null>(null);

  const filtered = products.filter((product) => {
    const matchesSearch =
      product.name.toLowerCase().includes(search.toLowerCase()) ||
      product.sku.toLowerCase().includes(search.toLowerCase()) ||
      (product.barcode ?? "").toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "ALL" || product.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const statusFilters: { value: StockStatus | "ALL"; label: string }[] = [
    { value: "ALL", label: "All" },
    { value: "OUT_OF_STOCK", label: "Out of Stock" },
    { value: "LOW_STOCK", label: "Low Stock" },
    { value: "HIGH_STOCK", label: "High Stock" },
    { value: "NORMAL", label: "Normal" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, SKU or barcode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {statusFilters.map((f) => (
              <Button
                key={f.value}
                size="sm"
                variant={statusFilter === f.value ? "default" : "outline"}
                onClick={() => setStatusFilter(f.value)}
              >
                {f.label}
              </Button>
            ))}
          </div>
        </div>
        <Badge variant="secondary" className="text-sm whitespace-nowrap">
          {filtered.length} products
        </Badge>
      </div>

      <div className="rounded-lg border bg-card min-w-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Barcode</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-center">Current</TableHead>
              <TableHead className="text-center">Min</TableHead>
              <TableHead className="text-center">Max</TableHead>
              <TableHead className="text-right">Purchase Price</TableHead>
              <TableHead className="text-right">Selling Price</TableHead>
              <TableHead className="text-right">Value</TableHead>
              <TableHead className="text-center">Status</TableHead>
              <TableHead>Last Updated</TableHead>
              <TableHead className="w-[50px] sticky right-0 bg-card"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={13} className="text-center py-12">
                  <Boxes className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
                  <p className="text-muted-foreground">No products found</p>
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((product) => {
                const value = product.stockQuantity * Number(product.costPrice);
                const badge = statusBadge[product.status];
                return (
                  <TableRow key={product.id}>
                    <TableCell className="font-medium max-w-[220px] truncate">{product.name}</TableCell>
                    <TableCell>
                      <code className="text-xs bg-muted px-2 py-1 rounded">{product.sku}</code>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{product.barcode || "-"}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{product.category.name}</Badge>
                    </TableCell>
                    <TableCell className="text-center font-medium">{product.stockQuantity}</TableCell>
                    <TableCell className="text-center text-muted-foreground">{product.lowStockThreshold}</TableCell>
                    <TableCell className="text-center text-muted-foreground">
                      {product.maxStockThreshold ?? "-"}
                    </TableCell>
                    <TableCell className="text-right">{formatCurrency(product.costPrice)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(product.basePrice)}</TableCell>
                    <TableCell className="text-right font-medium">{formatCurrency(value)}</TableCell>
                    <TableCell className="text-center">
                      <Badge className={badge.className}>{badge.label}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {format(new Date(product.updatedAt), "MM/dd/yyyy HH:mm")}
                    </TableCell>
                    <TableCell className="sticky right-0 bg-card">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setAdjustProduct(product)}>
                            <SlidersHorizontal className="mr-2 h-4 w-4" />
                            Adjust Stock
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setHistoryProduct(product)}>
                            <HistoryIcon className="mr-2 h-4 w-4" />
                            History
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {adjustProduct && (
        <AdjustStockDialog
          open={!!adjustProduct}
          onOpenChange={() => setAdjustProduct(null)}
          product={adjustProduct}
          onAdjusted={() => {
            setAdjustProduct(null);
            router.refresh();
          }}
        />
      )}

      {historyProduct && (
        <InventoryHistorySheet
          open={!!historyProduct}
          onOpenChange={() => setHistoryProduct(null)}
          product={historyProduct}
        />
      )}
    </div>
  );
}
