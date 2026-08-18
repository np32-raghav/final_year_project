"use client";

import { useEffect, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { History, ArrowUp, ArrowDown } from "lucide-react";
import { format } from "date-fns";
import type { InventoryAction } from "@prisma/client";

interface HistoryEntry {
  id: string;
  action: InventoryAction;
  quantityChange: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;
  user: { name: string };
  variant: { name: string } | null;
}

interface InventoryHistorySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: { id: string; name: string; sku: string };
}

const actionLabels: Record<InventoryAction, string> = {
  PURCHASE: "Purchase Received",
  SALE: "Sale",
  ADJUSTMENT: "Manual Adjustment",
  RETURN: "Return",
  DAMAGED: "Damaged",
  EXPIRED: "Expired",
  TRANSFER: "Transfer",
};

export function InventoryHistorySheet({ open, onOpenChange, product }: InventoryHistorySheetProps) {
  const [logs, setLogs] = useState<HistoryEntry[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch(`/api/inventory/${product.id}/history`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed to load"))))
      .then((data) => {
        if (!cancelled) setLogs(data);
      })
      .catch(() => {
        if (!cancelled) setLogs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, product.id]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            Inventory History
          </SheetTitle>
        </SheetHeader>

        <div className="px-4 pb-4 space-y-1">
          <p className="font-medium">{product.name}</p>
          <code className="text-xs bg-muted px-2 py-0.5 rounded">{product.sku}</code>
        </div>

        <div className="space-y-3 px-4 pb-4 flex-1 overflow-y-auto">
          {logs === null ? (
            <>
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </>
          ) : logs.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <History className="h-10 w-10 mx-auto mb-2 opacity-50" />
              <p>No inventory changes recorded yet</p>
            </div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="rounded-lg border p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <Badge variant="outline">{actionLabels[log.action]}</Badge>
                  <span
                    className={`flex items-center gap-1 font-semibold text-sm ${
                      log.quantityChange >= 0 ? "text-emerald-600" : "text-destructive"
                    }`}
                  >
                    {log.quantityChange >= 0 ? (
                      <ArrowUp className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDown className="h-3.5 w-3.5" />
                    )}
                    {log.quantityChange >= 0 ? "+" : ""}
                    {log.quantityChange}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {log.previousQuantity} &rarr; {log.newQuantity} units
                  {log.variant ? ` (${log.variant.name})` : ""}
                </p>
                {log.reason && <p className="text-sm">{log.reason}</p>}
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                  <span>{log.user.name}</span>
                  <span>{format(new Date(log.createdAt), "MM/dd/yyyy HH:mm")}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
