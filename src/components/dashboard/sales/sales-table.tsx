"use client";

import { useState } from "react";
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
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Search, Receipt, ShoppingCart, Download, Loader2, RotateCcw, QrCode, ImageIcon, ExternalLink, AlertTriangle } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useCurrency } from "@/lib/currency";
import { type Serialized } from "@/lib/utils";
import type { Sale, SaleItem, Product, ProductVariant, User, Coupon, Promotion, PaymentTransaction } from "@prisma/client";

type SaleWithRelations = Serialized<Sale & {
  user: Pick<User, "name" | "email">;
  items: (SaleItem & {
    product: Product;
    variant: ProductVariant | null;
  })[];
  coupon: Coupon | null;
  promotion: Promotion | null;
  paymentTransaction: (PaymentTransaction & { verifiedBy: Pick<User, "name"> | null }) | null;
}>;

const paymentStatusColors: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  PENDING: "outline",
  AWAITING_VERIFICATION: "secondary",
  VERIFIED: "default",
  REJECTED: "destructive",
  FAILED: "destructive",
  REFUNDED: "secondary",
};

interface SalesTableProps {
  sales: SaleWithRelations[];
  earliestDate: string;
}

const paymentMethodLabels: Record<string, string> = {
  CASH: "Cash",
  CARD: "Card",
  DIGITAL_WALLET: "Digital",
  BANK_TRANSFER: "Transfer",
  MIXED: "Mixed",
};

function toDateInputValue(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

const statusColors: Record<string, "default" | "secondary" | "destructive"> = {
  COMPLETED: "default",
  REFUNDED: "destructive",
  PARTIALLY_REFUNDED: "secondary",
  VOIDED: "destructive",
};

export function SalesTable({ sales, earliestDate }: SalesTableProps) {
  const { format: formatCurrency, symbol: currencySymbol } = useCurrency();
  const [search, setSearch] = useState("");
  const [selectedSale, setSelectedSale] = useState<SaleWithRelations | null>(null);
  const [salesData, setSalesData] = useState(sales);
  const earliestAllowedDate = toDateInputValue(new Date(earliestDate));
  const todayValue = toDateInputValue(new Date());
  const [dateFrom, setDateFrom] = useState(earliestAllowedDate);
  const [dateTo, setDateTo] = useState(todayValue);
  const [isFiltering, setIsFiltering] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [screenshotPaymentId, setScreenshotPaymentId] = useState<string | null>(null);
  const [screenshotLoadFailed, setScreenshotLoadFailed] = useState(false);

  const filteredSales = salesData.filter(
    (sale) =>
      sale.receiptNumber.toLowerCase().includes(search.toLowerCase()) ||
      sale.customerName?.toLowerCase().includes(search.toLowerCase()) ||
      sale.customerEmail?.toLowerCase().includes(search.toLowerCase())
  );

  const applyDateFilter = async () => {
    if (dateFrom > dateTo) {
      toast.error("Invalid date range", { description: "Start date must be before end date" });
      return;
    }
    setIsFiltering(true);
    try {
      const params = new URLSearchParams({
        startDate: new Date(`${dateFrom}T00:00:00`).toISOString(),
        endDate: new Date(`${dateTo}T23:59:59.999`).toISOString(),
      });
      const response = await fetch(`/api/sales?${params}`);
      if (!response.ok) throw new Error("Failed to load sales");
      const data = await response.json();
      setSalesData(data);
    } catch {
      toast.error("Error", { description: "Could not load sales for the selected date range" });
    } finally {
      setIsFiltering(false);
    }
  };

  const resetDateFilter = () => {
    setDateFrom(earliestAllowedDate);
    setDateTo(todayValue);
    setSalesData(sales);
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Petly POS";
      workbook.created = new Date();

      const sheet = workbook.addWorksheet("Sales");
      sheet.columns = [
        { header: "Receipt Number", key: "receiptNumber", width: 20 },
        { header: "Date", key: "date", width: 12 },
        { header: "Time", key: "time", width: 10 },
        { header: "Customer Name", key: "customerName", width: 20 },
        { header: "Customer Phone", key: "customerPhone", width: 16 },
        { header: "Customer Email", key: "customerEmail", width: 24 },
        { header: "Cashier", key: "cashier", width: 18 },
        { header: "Payment Method", key: "paymentMethod", width: 14 },
        { header: "Status", key: "status", width: 14 },
        { header: "Product", key: "product", width: 26 },
        { header: "Variant", key: "variant", width: 16 },
        { header: "Quantity", key: "quantity", width: 10 },
        { header: `Unit Price (${currencySymbol})`, key: "unitPrice", width: 14 },
        { header: `Item Tax (${currencySymbol})`, key: "itemTax", width: 12 },
        { header: `Item Total (${currencySymbol})`, key: "itemTotal", width: 14 },
        { header: `Sale Subtotal (${currencySymbol})`, key: "subtotal", width: 16 },
        { header: `Sale Discount (${currencySymbol})`, key: "discountAmount", width: 16 },
        { header: `Sale Tax (${currencySymbol})`, key: "taxAmount", width: 14 },
        { header: `Sale Total (${currencySymbol})`, key: "total", width: 14 },
        { header: `Amount Paid (${currencySymbol})`, key: "amountPaid", width: 16 },
        { header: `Change Given (${currencySymbol})`, key: "changeGiven", width: 16 },
        { header: "Coupon", key: "coupon", width: 14 },
        { header: "Promotion", key: "promotion", width: 18 },
      ];
      sheet.getRow(1).font = { bold: true };

      for (const sale of filteredSales) {
        const createdAt = new Date(sale.createdAt);
        for (const item of sale.items) {
          sheet.addRow({
            receiptNumber: sale.receiptNumber,
            date: format(createdAt, "yyyy-MM-dd"),
            time: format(createdAt, "HH:mm"),
            customerName: sale.customerName || "",
            customerPhone: sale.customerPhone || "",
            customerEmail: sale.customerEmail || "",
            cashier: sale.user.name,
            paymentMethod: paymentMethodLabels[sale.paymentMethod] || sale.paymentMethod,
            status: sale.status,
            product: item.productName,
            variant: item.variantName || "",
            quantity: item.quantity,
            unitPrice: Number(item.unitPrice),
            itemTax: Number(item.taxAmount),
            itemTotal: Number(item.total),
            subtotal: Number(sale.subtotal),
            discountAmount: Number(sale.discountAmount),
            taxAmount: Number(sale.taxAmount),
            total: Number(sale.total),
            amountPaid: Number(sale.amountPaid),
            changeGiven: Number(sale.changeGiven),
            coupon: sale.coupon?.code || "",
            promotion: sale.promotion?.name || "",
          });
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `sales-${dateFrom}-to-${dateTo}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Export complete", { description: `${filteredSales.length} sales exported to Excel` });
    } catch {
      toast.error("Export failed", { description: "Could not generate the Excel file" });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end flex-wrap">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">From</Label>
            <Input
              type="date"
              value={dateFrom}
              min={earliestAllowedDate}
              max={dateTo}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-[150px]"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">To</Label>
            <Input
              type="date"
              value={dateTo}
              min={dateFrom}
              max={todayValue}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-[150px]"
            />
          </div>
          <Button size="sm" onClick={applyDateFilter} disabled={isFiltering}>
            {isFiltering && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Apply
          </Button>
          <Button size="sm" variant="outline" onClick={resetDateFilter} disabled={isFiltering}>
            <RotateCcw className="h-4 w-4 mr-2" />
            Reset
          </Button>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by receipt or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <Badge variant="secondary" className="text-sm whitespace-nowrap">
            {filteredSales.length} sales
          </Badge>
          <Button size="sm" variant="outline" onClick={handleExport} disabled={isExporting || filteredSales.length === 0}>
            {isExporting ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Download className="h-4 w-4 mr-2" />
            )}
            Export to Excel
          </Button>
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Receipt</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Cashier</TableHead>
              <TableHead className="text-center">Payment</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-center">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSales.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12">
                  <Receipt className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
                  <p className="text-muted-foreground">No sales found</p>
                </TableCell>
              </TableRow>
            ) : (
              filteredSales.map((sale) => (
                <TableRow
                  key={sale.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`View details for sale ${sale.receiptNumber}`}
                  onClick={() => setSelectedSale(sale)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedSale(sale);
                    }
                  }}
                  className="cursor-pointer hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:bg-muted/50"
                >
                  <TableCell>
                    <code className="text-sm bg-muted px-2 py-1 rounded">
                      {sale.receiptNumber}
                    </code>
                  </TableCell>
                  <TableCell>
                    <div>
                      <p className="font-medium">
                        {format(sale.createdAt, "MM/dd/yyyy")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {format(sale.createdAt, "HH:mm")}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    {sale.customerName ? (
                      <div>
                        <p className="font-medium">{sale.customerName}</p>
                        {sale.customerEmail && (
                          <p className="text-xs text-muted-foreground">
                            {sale.customerEmail}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">{sale.user.name}</span>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="outline">
                      {paymentMethodLabels[sale.paymentMethod] || sale.paymentMethod}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <span className="font-semibold">
                      {formatCurrency(sale.total)}
                    </span>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant={statusColors[sale.status]}>
                      {sale.status === "COMPLETED" ? "Completed" : sale.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Sale Details Sheet */}
      <Sheet open={!!selectedSale} onOpenChange={() => setSelectedSale(null)}>
        <SheetContent className="sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              Sale Details
            </SheetTitle>
          </SheetHeader>

          {selectedSale && (
            <div className="space-y-6 px-4 pb-4 flex-1 overflow-y-auto">
              {/* Receipt Info */}
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Receipt:</span>
                  <code className="bg-muted px-2 py-0.5 rounded text-sm">
                    {selectedSale.receiptNumber}
                  </code>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Date:</span>
                  <span>
                    {format(selectedSale.createdAt, "MM/dd/yyyy HH:mm")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cashier:</span>
                  <span>{selectedSale.user.name}</span>
                </div>
                {selectedSale.customerName && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Customer:</span>
                    <span>{selectedSale.customerName}</span>
                  </div>
                )}
              </div>

              <Separator />

              {/* Items */}
              <div className="space-y-3">
                <h4 className="font-semibold flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4" />
                  Products ({selectedSale.items.length})
                </h4>
                {selectedSale.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex justify-between p-3 rounded-lg bg-muted/50"
                  >
                    <div className="flex-1">
                      <p className="font-medium">{item.productName}</p>
                      {item.variantName && (
                        <p className="text-xs text-muted-foreground">
                          {item.variantName}
                        </p>
                      )}
                      <p className="text-sm text-muted-foreground">
                        {item.quantity} x {formatCurrency(item.unitPrice)}
                      </p>
                    </div>
                    <span className="font-medium">
                      {formatCurrency(item.total)}
                    </span>
                  </div>
                ))}
              </div>

              <Separator />

              {/* Totals */}
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal:</span>
                  <span>{formatCurrency(selectedSale.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax:</span>
                  <span>{formatCurrency(selectedSale.taxAmount)}</span>
                </div>
                {Number(selectedSale.discountAmount) > 0 && (
                  <div className="flex justify-between text-primary">
                    <span>
                      Discount
                      {selectedSale.coupon
                        ? ` (Coupon: ${selectedSale.coupon.code})`
                        : selectedSale.promotion
                        ? ` (Promotion: ${selectedSale.promotion.name})`
                        : ""}
                      :
                    </span>
                    <span>-{formatCurrency(selectedSale.discountAmount)}</span>
                  </div>
                )}
                <Separator />
                <div className="flex justify-between text-lg font-bold">
                  <span>Total:</span>
                  <span>{formatCurrency(selectedSale.total)}</span>
                </div>
              </div>

              <Separator />

              {/* Payment Info */}
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Method:</span>
                  <Badge variant="outline">
                    {paymentMethodLabels[selectedSale.paymentMethod]}
                  </Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Paid:</span>
                  <span>{formatCurrency(selectedSale.amountPaid)}</span>
                </div>
                {Number(selectedSale.changeGiven) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Change:</span>
                    <span>{formatCurrency(selectedSale.changeGiven)}</span>
                  </div>
                )}
                {selectedSale.coupon && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Coupon:</span>
                    <Badge variant="secondary">{selectedSale.coupon.code}</Badge>
                  </div>
                )}
                {selectedSale.promotion && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Promotion:</span>
                    <Badge variant="secondary">
                      {selectedSale.promotion.name}
                      {" · "}
                      {selectedSale.promotion.discountType === "PERCENTAGE"
                        ? `${Number(selectedSale.promotion.discountValue)}%`
                        : formatCurrency(selectedSale.promotion.discountValue)}
                    </Badge>
                  </div>
                )}
              </div>

              {selectedSale.paymentTransaction && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <h4 className="font-semibold flex items-center gap-2">
                      <QrCode className="h-4 w-4" />
                      Payment Verification
                    </h4>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Status:</span>
                      <Badge variant={paymentStatusColors[selectedSale.paymentTransaction.status] || "outline"}>
                        {selectedSale.paymentTransaction.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Provider:</span>
                      <span className="capitalize">{selectedSale.paymentTransaction.provider}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Reference:</span>
                      <code className="bg-muted px-2 py-0.5 rounded text-sm">
                        {selectedSale.paymentTransaction.reference}
                      </code>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Expected:</span>
                      <span>{formatCurrency(selectedSale.paymentTransaction.amountExpected)}</span>
                    </div>
                    {selectedSale.paymentTransaction.amountPaid !== null && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Paid:</span>
                        <span>{formatCurrency(selectedSale.paymentTransaction.amountPaid)}</span>
                      </div>
                    )}
                    {selectedSale.paymentTransaction.verifiedBy && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Verified by:</span>
                        <span>{selectedSale.paymentTransaction.verifiedBy.name}</span>
                      </div>
                    )}
                    {selectedSale.paymentTransaction.screenshotUrl && (
                      <button
                        type="button"
                        className="flex items-center gap-2 text-sm text-primary hover:underline"
                        onClick={() => {
                          setScreenshotLoadFailed(false);
                          setScreenshotPaymentId(selectedSale.paymentTransaction!.id);
                        }}
                      >
                        <ImageIcon className="h-4 w-4" />
                        View payment screenshot
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Payment Screenshot Lightbox — the <img> below is a same-origin
          request to the authenticated /api/payments/[id]/screenshot route,
          so the browser sends the session cookie automatically; there's no
          public URL to this image anywhere. */}
      <Dialog
        open={!!screenshotPaymentId}
        onOpenChange={(open) => {
          if (!open) {
            setScreenshotPaymentId(null);
            setScreenshotLoadFailed(false);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Payment Screenshot</DialogTitle>
          </DialogHeader>
          <div className="flex items-center justify-center rounded-lg border bg-muted/30 min-h-[240px] p-2">
            {screenshotPaymentId && !screenshotLoadFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/payments/${screenshotPaymentId}/screenshot`}
                alt="Payment verification screenshot"
                className="max-h-[60vh] w-auto rounded-md object-contain"
                onError={() => setScreenshotLoadFailed(true)}
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-center text-muted-foreground py-8">
                <AlertTriangle className="h-8 w-8" />
                <p className="text-sm">Unable to load payment screenshot.</p>
              </div>
            )}
          </div>
          {screenshotPaymentId && !screenshotLoadFailed && (
            <div className="flex justify-end">
              <a
                href={`/api/payments/${screenshotPaymentId}/screenshot`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Full Size
              </a>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
