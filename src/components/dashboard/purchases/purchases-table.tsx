"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Truck,
  Calendar,
  Package,
  CheckCircle2,
  ArrowRightLeft,
  Ban,
  Loader2,
} from "lucide-react";
import { CurrencyAmount } from "@/lib/currency";

interface PurchaseItem {
  id: string;
  quantity: number;
  product: { id: string; name: string };
}

interface Purchase {
  id: string;
  purchaseNumber: string;
  status: string;
  createdAt: Date;
  receivedDate: Date | null;
  supplier: { name: string };
  items: PurchaseItem[];
  total: Decimal | number;
}

interface Decimal {
  toString: () => string;
}

const statusColors: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  PENDING: "secondary",
  ORDERED: "outline",
  SHIPPED: "default",
  RECEIVED: "default",
  COMPLETED: "default",
  CANCELLED: "destructive",
};

const statusLabels: Record<string, string> = {
  PENDING: "Pending",
  ORDERED: "Ordered",
  SHIPPED: "Shipped",
  RECEIVED: "Received",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function PurchasesTable({ purchases }: { purchases: Purchase[] }) {
  const router = useRouter();
  const [updating, setUpdating] = useState<string | null>(null);

  const handleStatusUpdate = async (purchaseId: string, action: string) => {
    setUpdating(purchaseId);
    try {
      const response = await fetch(`/api/purchases/${purchaseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Error updating order");
      }

      toast.success("Order updated", {
        description: `Status changed to ${statusLabels[action] || action}`,
      });
      router.refresh();
    } catch (error) {
      toast.error("Error", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setUpdating(null);
    }
  };

  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Order #</TableHead>
            <TableHead>Supplier</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Delivery</TableHead>
            <TableHead className="text-center">Items</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-center">Status</TableHead>
            <TableHead className="text-center">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {purchases.map((purchase) => (
            <TableRow key={purchase.id}>
              <TableCell>
                <code className="text-sm bg-muted px-2 py-1 rounded">
                  {purchase.purchaseNumber}
                </code>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">{purchase.supplier.name}</span>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <span>{format(new Date(purchase.createdAt), "MM/dd/yyyy")}</span>
                </div>
              </TableCell>
              <TableCell>
                {purchase.receivedDate ? (
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                    <span>{format(new Date(purchase.receivedDate), "MM/dd/yyyy")}</span>
                  </div>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="text-center">
                <Badge variant="secondary">
                  <Package className="h-3 w-3 mr-1" />
                  {purchase.items.length}
                </Badge>
              </TableCell>
              <TableCell className="text-right">
                <span className="font-semibold">
                  <CurrencyAmount amount={Number(purchase.total)} />
                </span>
              </TableCell>
              <TableCell className="text-center">
                <Badge variant={statusColors[purchase.status]}>
                  {statusLabels[purchase.status]}
                </Badge>
              </TableCell>
              <TableCell className="text-center">
                <div className="flex justify-center gap-2">
                  {purchase.status === "PENDING" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={updating === purchase.id}
                        onClick={() => handleStatusUpdate(purchase.id, "order")}
                      >
                        {updating === purchase.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <>
                            <ArrowRightLeft className="mr-1 h-3 w-3" />
                            Order
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={updating === purchase.id}
                        onClick={() => handleStatusUpdate(purchase.id, "cancel")}
                      >
                        {updating === purchase.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <>
                            <Ban className="mr-1 h-3 w-3" />
                            Cancel
                          </>
                        )}
                      </Button>
                    </>
                  )}
                  {purchase.status === "ORDERED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={updating === purchase.id}
                      onClick={() => handleStatusUpdate(purchase.id, "ship")}
                    >
                      {updating === purchase.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <>
                          <Truck className="mr-1 h-3 w-3" />
                          Ship
                        </>
                      )}
                    </Button>
                  )}
                  {purchase.status === "SHIPPED" && (
                    <Button
                      size="sm"
                      disabled={updating === purchase.id}
                      onClick={() => handleStatusUpdate(purchase.id, "receive")}
                    >
                      {updating === purchase.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Receive Order
                        </>
                      )}
                    </Button>
                  )}
                  {purchase.status === "RECEIVED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={updating === purchase.id}
                      onClick={() => handleStatusUpdate(purchase.id, "complete")}
                    >
                      {updating === purchase.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Complete Order
                        </>
                      )}
                    </Button>
                  )}
                  {purchase.status === "COMPLETED" && (
                    <Badge variant="default">Completed</Badge>
                  )}
                  {purchase.status === "CANCELLED" && (
                    <Badge variant="destructive">Cancelled</Badge>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
