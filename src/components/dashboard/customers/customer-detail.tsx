"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CustomerDialog } from "./customer-dialog";
import { useCurrency } from "@/lib/currency";
import { type Serialized } from "@/lib/utils";
import {
  ArrowLeft,
  Pencil,
  Phone,
  Mail,
  MapPin,
  Receipt,
  ShoppingBag,
  Wallet,
  CalendarClock,
  StickyNote,
} from "lucide-react";
import type { Customer, Sale } from "@prisma/client";

type CustomerDetailData = Serialized<
  Customer & {
    sales: Pick<Sale, "id" | "receiptNumber" | "total" | "status" | "paymentMethod" | "createdAt">[];
    totalPurchases: number;
    totalSpent: number;
    lastPurchaseDate: Date | null;
  }
>;

const paymentMethodLabels: Record<string, string> = {
  CASH: "Cash",
  CARD: "Card",
  DIGITAL_WALLET: "Digital Wallet",
  BANK_TRANSFER: "Bank Transfer",
  MIXED: "Mixed",
};

const statusColors: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  COMPLETED: "default",
  REFUNDED: "secondary",
  PARTIALLY_REFUNDED: "secondary",
  VOIDED: "destructive",
};

export function CustomerDetail({ customer }: { customer: CustomerDetailData }) {
  const router = useRouter();
  const { format: formatCurrency } = useCurrency();
  const [editOpen, setEditOpen] = useState(false);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/dashboard/customers">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight">{customer.name}</h1>
              <Badge variant={customer.isActive ? "default" : "secondary"}>
                {customer.isActive ? "Active" : "Inactive"}
              </Badge>
              <Badge variant="outline">{customer.customerType}</Badge>
            </div>
            <p className="text-muted-foreground">Customer since {format(new Date(customer.createdAt), "MMM d, yyyy")}</p>
          </div>
        </div>
        <Button onClick={() => setEditOpen(true)}>
          <Pencil className="mr-2 h-4 w-4" />
          Edit Customer
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Purchases</CardTitle>
            <ShoppingBag className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{customer.totalPurchases}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Spent</CardTitle>
            <Wallet className="h-5 w-5 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(customer.totalSpent)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Last Purchase</CardTitle>
            <CalendarClock className="h-5 w-5 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {customer.lastPurchaseDate ? format(new Date(customer.lastPurchaseDate), "MMM d, yyyy") : "-"}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Contact Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-3 text-sm">
              <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
              <span>{customer.phone || "Not provided"}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
              <span>{customer.email || "Not provided"}</span>
            </div>
            <div className="flex items-start gap-3 text-sm">
              <MapPin className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              <span>{customer.address || "Not provided"}</span>
            </div>
            {customer.notes && (
              <div className="flex items-start gap-3 text-sm pt-2 border-t">
                <StickyNote className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                <span className="text-muted-foreground">{customer.notes}</span>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Purchase History</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customer.sales.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-12">
                        <Receipt className="h-10 w-10 mx-auto text-muted-foreground/50 mb-3" />
                        <p className="text-muted-foreground">No purchases yet</p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    customer.sales.map((sale) => (
                      <TableRow key={sale.id}>
                        <TableCell className="font-mono text-sm">{sale.receiptNumber}</TableCell>
                        <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                          {format(new Date(sale.createdAt), "MMM d, yyyy")}
                        </TableCell>
                        <TableCell className="text-sm">
                          {paymentMethodLabels[sale.paymentMethod] || sale.paymentMethod}
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusColors[sale.status] || "outline"}>{sale.status}</Badge>
                        </TableCell>
                        <TableCell className="text-right font-medium">{formatCurrency(sale.total)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <CustomerDialog
        open={editOpen}
        onOpenChange={(open) => {
          setEditOpen(open);
          if (!open) router.refresh();
        }}
        customer={customer}
      />
    </div>
  );
}
