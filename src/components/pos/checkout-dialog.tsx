"use client";

import { useState, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Banknote,
  CreditCard,
  Wallet,
  Check,
  Loader2,
  Download,
  QrCode,
  Upload,
  ImageIcon,
} from "lucide-react";
import { toast } from "sonner";
import { signOut } from "next-auth/react";
import { ReceiptPreview } from "./receipt-preview";
import { useCurrency } from "@/lib/currency";
import { useStoreSettings } from "@/lib/store-settings";
import { isValidEmail, isValidPhone } from "@/lib/utils";

interface CartItem {
  id: string;
  productId: string;
  variantId?: string;
  name: string;
  variantName?: string;
  price: number;
  quantity: number;
  taxRate: number;
}

interface CheckoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cart: CartItem[];
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
  coupon: {
    code: string;
    discountType: string;
    discountValue: number;
  } | null;
  promotion: {
    id: string;
    name: string;
    discountType: string;
    discountValue: number;
  } | null;
  customerInfo: {
    name: string;
    phone: string;
    email: string;
  };
  customerId?: string | null;
  userId: string;
  onComplete: () => void;
}

const quickAmounts = [20, 50, 100, 200];

export function CheckoutDialog({
  open,
  onOpenChange,
  cart,
  subtotal,
  taxAmount,
  discountAmount,
  total,
  coupon,
  promotion,
  customerInfo,
  customerId,
  userId,
  onComplete,
}: CheckoutDialogProps) {
  const { format: formatCurrency, symbol: currencySymbol } = useCurrency();
  const { storeName } = useStoreSettings();
  const [paymentMethod, setPaymentMethod] = useState<string>("CASH");
  const [amountPaid, setAmountPaid] = useState<string>(total.toFixed(2));
  const [cardHolder, setCardHolder] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardCvc, setCardCvc] = useState("");

  // Real QR payment transaction state (§20-29): a PaymentTransaction is
  // created server-side as soon as the cashier picks "Digital", and the
  // sale can only be completed once it reaches VERIFIED status.
  const [qrTransaction, setQrTransaction] = useState<{ id: string; reference: string; status: string } | null>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [isCreatingQr, setIsCreatingQr] = useState(false);
  const [verifyReference, setVerifyReference] = useState("");
  const [verifyPaidAmount, setVerifyPaidAmount] = useState("");
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreviewUrl, setScreenshotPreviewUrl] = useState<string | null>(null);
  const [isSubmittingVerification, setIsSubmittingVerification] = useState(false);
  const [showVerifyConfirm, setShowVerifyConfirm] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [completedSale, setCompletedSale] = useState<{
    receiptNumber: string;
    change: number;
  } | null>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  const paidAmount = parseFloat(amountPaid) || 0;
  const change = Math.max(0, paidAmount - total);
  const isInsufficientAmount = paymentMethod === "CASH" && paidAmount < total - 0.001; // Allow for floating point precision

  // Coupons and promotions are mutually exclusive; a coupon always takes
  // priority when both happen to be present.
  const discountSourceLabel = coupon
    ? `Coupon: ${coupon.code}`
    : promotion
    ? `Promotion: ${promotion.name}`
    : null;

  const handlePaymentMethodChange = (value: string) => {
    setPaymentMethod(value);
    if (value === "DIGITAL_WALLET" && !qrTransaction && !isCreatingQr) {
      void createQrTransaction();
    }
  };

  // Creates a real, persisted PaymentTransaction and fetches its QR code —
  // this is what the customer actually scans, tied to a unique server-side
  // reference (not a throwaway client-generated one).
  async function createQrTransaction() {
    setIsCreatingQr(true);
    try {
      const response = await fetch("/api/payments/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: total }),
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to generate QR payment");
      }
      const { transaction, qrCodeDataUrl } = await response.json();
      setQrTransaction(transaction);
      setQrCodeUrl(qrCodeDataUrl);
      setVerifyReference(transaction.reference);
      setVerifyPaidAmount(total.toFixed(2));
    } catch (error) {
      toast.error("QR payment error", {
        description: error instanceof Error ? error.message : "Could not generate the QR code",
      });
    } finally {
      setIsCreatingQr(false);
    }
  }

  function handleScreenshotSelected(file: File) {
    const allowed = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
    if (!allowed.includes(file.type)) {
      toast.error("Invalid file type", { description: "Only PNG, JPG, JPEG, or WEBP images are accepted" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File too large", { description: "Maximum size is 5MB" });
      return;
    }
    setScreenshotFile(file);
    setScreenshotPreviewUrl(URL.createObjectURL(file));
  }

  async function submitPaymentVerification() {
    if (!qrTransaction) return;
    if (!verifyReference.trim()) {
      toast.error("Transaction reference required");
      return;
    }
    const paidAmountValue = parseFloat(verifyPaidAmount);
    if (!Number.isFinite(paidAmountValue) || paidAmountValue <= 0) {
      toast.error("Enter a valid paid amount");
      return;
    }
    if (!screenshotFile) {
      toast.error("Payment screenshot required", {
        description: "Upload the customer's payment confirmation screenshot",
      });
      return;
    }

    setIsSubmittingVerification(true);
    try {
      const uploadForm = new FormData();
      uploadForm.append("file", screenshotFile);
      uploadForm.append("folder", "payments");
      const uploadResponse = await fetch("/api/upload", { method: "POST", body: uploadForm });
      const uploadData = await uploadResponse.json();
      if (!uploadResponse.ok) throw new Error(uploadData.message || "Failed to upload screenshot");

      const verifyResponse = await fetch(`/api/payments/qr/${qrTransaction.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transactionReference: verifyReference.trim(),
          paidAmount: paidAmountValue,
          screenshotUrl: uploadData.url,
        }),
      });
      const verifyData = await verifyResponse.json();
      if (!verifyResponse.ok) throw new Error(verifyData.message || "Failed to submit verification");

      setQrTransaction({ id: verifyData.id, reference: verifyData.reference, status: verifyData.status });

      const confirmResponse = await fetch(`/api/payments/qr/${qrTransaction.id}/confirm`, { method: "POST" });
      const confirmData = await confirmResponse.json();
      if (!confirmResponse.ok) throw new Error(confirmData.message || "Failed to confirm payment");

      setQrTransaction({ id: confirmData.id, reference: confirmData.reference, status: confirmData.status });
      toast.success("Payment verified", { description: "You can now complete the sale" });
    } catch (error) {
      toast.error("Verification failed", {
        description: error instanceof Error ? error.message : "Could not verify this payment",
      });
    } finally {
      setIsSubmittingVerification(false);
      setShowVerifyConfirm(false);
    }
  }

  const handlePayment = async () => {
    if (!customerInfo.name.trim()) {
      toast.error("Customer name required", {
        description: "Please add the customer name before completing the sale",
      });
      return;
    }

    if (customerInfo.phone.trim() && !isValidPhone(customerInfo.phone)) {
      toast.error("Invalid phone number", {
        description: "Please enter a valid customer phone number",
      });
      return;
    }

    if (customerInfo.email.trim() && !isValidEmail(customerInfo.email)) {
      toast.error("Invalid email address", {
        description: "Please enter a valid customer email address",
      });
      return;
    }

    if (paymentMethod === "CARD") {
      if (!cardHolder.trim() || !cardNumber.trim() || !cardCvc.trim()) {
        toast.error("Card details required", { description: "Please complete the dummy card form" });
        return;
      }
      const digitsOnly = cardNumber.replace(/\s+/g, "");
      if (!/^\d{12,19}$/.test(digitsOnly)) {
        toast.error("Invalid card number", { description: "Card number must be 12-19 digits" });
        return;
      }
      if (!/^\d{3,4}$/.test(cardCvc.trim())) {
        toast.error("Invalid CVC", { description: "CVC must be 3-4 digits" });
        return;
      }
    }

    if (paymentMethod === "DIGITAL_WALLET" && qrTransaction?.status !== "VERIFIED") {
      toast.error("Payment not verified", {
        description: "Verify the QR payment (reference, amount, and screenshot) before completing the sale",
      });
      return;
    }

    if (isInsufficientAmount) {
      toast.error("Insufficient amount", {
        description: "Amount paid must be greater than or equal to total",
      });
      return;
    }

    setIsProcessing(true);

    try {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            productName: item.name,
            variantName: item.variantName,
            quantity: item.quantity,
            unitPrice: item.price,
            taxRate: item.taxRate,
          })),
          subtotal,
          taxAmount,
          discountAmount,
          total,
          paymentMethod,
          amountPaid: paidAmount,
          paymentReference:
            paymentMethod === "CARD"
              ? `**** ${cardNumber.replace(/\s+/g, "").slice(-4)}`
              : null,
          paymentTransactionId: paymentMethod === "DIGITAL_WALLET" ? qrTransaction?.id : undefined,
          changeGiven: change,
          couponCode: coupon?.code,
          promotionId: coupon ? undefined : promotion?.id,
          customerName: customerInfo.name || null,
          customerPhone: customerInfo.phone || null,
          customerEmail: customerInfo.email || null,
          customerId: customerId || undefined,
          userId,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        if (response.status === 401 && error.forceLogout) {
          toast.error("Session expired", {
            description: "Signing out and redirecting to login...",
          });
          await signOut({ callbackUrl: "/login" });
          return;
        }
        throw new Error(error.message || "Error processing sale");
      }

      const sale = await response.json();

      setCompletedSale({
        receiptNumber: sale.receiptNumber,
        change: paymentMethod === "CARD" || paymentMethod === "DIGITAL_WALLET" ? 0 : change,
      });

      toast.success("Sale completed!", {
        description: `Receipt: ${sale.receiptNumber}`,
      });
    } catch (error) {
      toast.error("Sale error", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!receiptRef.current) return;
    const content = receiptRef.current.innerText;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `invoice-${completedSale?.receiptNumber || "receipt"}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Invoice downloaded");
  };

  const handleClose = () => {
    if (completedSale) {
      onComplete();
      setCompletedSale(null);
      setAmountPaid(total.toFixed(2));
      setCardHolder("");
      setCardNumber("");
      setCardCvc("");
      setQrTransaction(null);
      setQrCodeUrl(null);
      setVerifyReference("");
      setVerifyPaidAmount("");
      setScreenshotFile(null);
      setScreenshotPreviewUrl(null);
      setPaymentMethod("CASH");
    } else {
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {completedSale ? "✅ Sale Completed" : "Process Payment"}
          </DialogTitle>
        </DialogHeader>

        {completedSale ? (
          <div className="space-y-4">
            <div className="text-center py-4">
              <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Check className="h-8 w-8 text-primary" />
              </div>
              <p className="font-bold text-lg">Receipt: {completedSale.receiptNumber}</p>
              {completedSale.change > 0 && (
                <p className="text-2xl font-bold text-primary mt-2">
                  Change: {formatCurrency(completedSale.change)}
                </p>
              )}
            </div>

            <div ref={receiptRef}>
              <ReceiptPreview
                receiptNumber={completedSale.receiptNumber}
                cart={cart}
                subtotal={subtotal}
                taxAmount={taxAmount}
                discountAmount={discountAmount}
                discountLabel={discountSourceLabel}
                total={total}
                amountPaid={parseFloat(amountPaid)}
                change={completedSale.change}
                paymentMethod={paymentMethod}
                customerInfo={customerInfo}
                currencySymbol={currencySymbol}
              />
            </div>

            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={handleDownloadPdf}>
                <Download className="h-4 w-4 mr-2" />
                Download PDF
              </Button>
              <Button className="flex-1" onClick={handleClose}>
                New Sale
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Order Summary */}
            <div className="space-y-2 p-4 rounded-lg bg-muted/50">
              <div className="flex justify-between text-sm">
                <span>Subtotal</span>
                <span>{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Tax</span>
                <span>{formatCurrency(taxAmount)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-sm text-primary">
                  <span>Discount{discountSourceLabel ? ` (${discountSourceLabel})` : ""}</span>
                  <span>-{formatCurrency(discountAmount)}</span>
                </div>
              )}
              <Separator />
              <div className="flex justify-between font-bold text-lg">
                <span>Total</span>
                <span>{formatCurrency(total)}</span>
              </div>
            </div>

            {/* Payment Method */}
            <div className="space-y-3">
              <Label>Payment Method</Label>
              <RadioGroup
                value={paymentMethod}
                onValueChange={handlePaymentMethodChange}
                className="grid grid-cols-3 gap-3"
              >
                <div>
                  <RadioGroupItem
                    value="CASH"
                    id="cash"
                    className="peer sr-only"
                  />
                  <Label
                    htmlFor="cash"
                    className="flex flex-col items-center justify-center rounded-lg border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer"
                  >
                    <Banknote className="h-6 w-6 mb-2" />
                    <span className="text-sm font-medium">Cash</span>
                  </Label>
                </div>
                <div>
                  <RadioGroupItem
                    value="CARD"
                    id="card"
                    className="peer sr-only"
                  />
                  <Label
                    htmlFor="card"
                    className="flex flex-col items-center justify-center rounded-lg border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer"
                  >
                    <CreditCard className="h-6 w-6 mb-2" />
                    <span className="text-sm font-medium">Card</span>
                  </Label>
                </div>
                <div>
                  <RadioGroupItem
                    value="DIGITAL_WALLET"
                    id="wallet"
                    className="peer sr-only"
                  />
                  <Label
                    htmlFor="wallet"
                    className="flex flex-col items-center justify-center rounded-lg border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer"
                  >
                    <Wallet className="h-6 w-6 mb-2" />
                    <span className="text-sm font-medium">Digital</span>
                  </Label>
                </div>
              </RadioGroup>
            </div>

            {paymentMethod === "CARD" && (
              <div className="space-y-3">
                <div className="rounded-lg border p-3 space-y-3 bg-muted/20">
                  <div className="space-y-2">
                    <Label>Cardholder Name</Label>
                    <Input value={cardHolder} onChange={(e) => setCardHolder(e.target.value)} placeholder="John Doe" />
                  </div>
                  <div className="space-y-2">
                    <Label>Card Number</Label>
                    <Input value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} placeholder="4242 4242 4242 4242" />
                  </div>
                  <div className="space-y-2">
                    <Label>CVC</Label>
                    <Input value={cardCvc} onChange={(e) => setCardCvc(e.target.value)} placeholder="123" />
                  </div>
                </div>
              </div>
            )}

            {paymentMethod === "DIGITAL_WALLET" && (
              <div className="space-y-4">
                <div className="rounded-lg border p-4 bg-muted/20 flex flex-col items-center gap-3">
                  <p className="text-sm font-medium flex items-center gap-2">
                    <QrCode className="h-4 w-4" />
                    Scan to pay {storeName}
                  </p>
                  {qrCodeUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrCodeUrl}
                      alt="Digital payment QR code"
                      width={180}
                      height={180}
                      className="rounded-md border bg-white p-2"
                    />
                  ) : (
                    <div className="h-[180px] w-[180px] flex items-center justify-center">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  )}
                  <p className="text-lg font-bold text-primary">Amount Due: {formatCurrency(total)}</p>
                  {qrTransaction && (
                    <>
                      <p className="text-xs text-muted-foreground">Ref: {qrTransaction.reference}</p>
                      <Badge variant={qrTransaction.status === "VERIFIED" ? "default" : "secondary"}>
                        Payment Status: {qrTransaction.status === "PENDING" ? "Awaiting Payment" : qrTransaction.status.replace(/_/g, " ")}
                      </Badge>
                    </>
                  )}
                </div>

                {qrTransaction && qrTransaction.status !== "VERIFIED" && (
                  <div className="rounded-lg border p-4 space-y-3">
                    <p className="text-sm font-semibold">Payment Verification</p>
                    <div className="space-y-2">
                      <Label>Transaction Reference Number</Label>
                      <Input
                        value={verifyReference}
                        onChange={(e) => setVerifyReference(e.target.value)}
                        placeholder="e.g. TXN123456789"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Paid Amount</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={verifyPaidAmount}
                        onChange={(e) => setVerifyPaidAmount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Payment Screenshot</Label>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        id="payment-screenshot-input"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleScreenshotSelected(file);
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={() => document.getElementById("payment-screenshot-input")?.click()}
                      >
                        <Upload className="mr-2 h-4 w-4" />
                        {screenshotFile ? "Change Screenshot" : "Upload Screenshot"}
                      </Button>
                      {screenshotPreviewUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={screenshotPreviewUrl}
                          alt="Payment screenshot preview"
                          className="rounded-md border max-h-40 mx-auto"
                        />
                      )}
                    </div>
                    <Button
                      type="button"
                      className="w-full"
                      disabled={isSubmittingVerification}
                      onClick={() => setShowVerifyConfirm(true)}
                    >
                      {isSubmittingVerification ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="mr-2 h-4 w-4" />
                      )}
                      Verify &amp; Complete Payment
                    </Button>
                  </div>
                )}

                {qrTransaction?.status === "VERIFIED" && (
                  <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 flex items-center gap-2 text-primary text-sm font-medium">
                    <Check className="h-4 w-4" />
                    Payment verified — you can now complete the sale
                  </div>
                )}

                <AlertDialog open={showVerifyConfirm} onOpenChange={setShowVerifyConfirm}>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Verify Payment</AlertDialogTitle>
                      <AlertDialogDescription asChild>
                        <div className="space-y-1 text-sm">
                          <div className="flex justify-between">
                            <span>Expected Amount:</span>
                            <span className="font-medium text-foreground">{formatCurrency(total)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Paid Amount:</span>
                            <span className="font-medium text-foreground">
                              {formatCurrency(parseFloat(verifyPaidAmount) || 0)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Reference:</span>
                            <span className="font-medium text-foreground">{verifyReference}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span>Evidence:</span>
                            <span className="flex items-center gap-1 font-medium text-foreground">
                              <ImageIcon className="h-3.5 w-3.5" />
                              {screenshotFile ? "Attached" : "Missing"}
                            </span>
                          </div>
                          <p className="pt-2">Are you sure this payment has been verified?</p>
                        </div>
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={isSubmittingVerification}>Cancel</AlertDialogCancel>
                      <AlertDialogAction disabled={isSubmittingVerification} onClick={submitPaymentVerification}>
                        {isSubmittingVerification && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Confirm Payment
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}

            {/* Amount Paid (for cash) */}
            {paymentMethod === "CASH" && (
              <div className="space-y-3">
                <Label>Amount Received</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className="text-2xl h-14 text-center font-bold"
                />
                <div className="grid grid-cols-4 gap-2">
                  {quickAmounts.map((amount) => (
                    <Button
                      key={amount}
                      variant="outline"
                      onClick={() => setAmountPaid(amount.toString())}
                    >
                      {currencySymbol}{amount}
                    </Button>
                  ))}
                </div>
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => setAmountPaid(total.toFixed(2))}
                >
                  Exact amount ({formatCurrency(total)})
                </Button>
                {!isInsufficientAmount && (
                  <div className="text-center p-3 rounded-lg bg-primary/10">
                    <span className="text-sm text-muted-foreground">Change:</span>
                    <p className="text-2xl font-bold text-primary">
                      {formatCurrency(change)}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Confirm Button */}
            <Button
              className="w-full h-12 text-lg"
              disabled={
                isProcessing ||
                (paymentMethod === "CASH" && isInsufficientAmount) ||
                (paymentMethod === "DIGITAL_WALLET" && qrTransaction?.status !== "VERIFIED")
              }
              onClick={handlePayment}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Check className="mr-2 h-5 w-5" />
                  Confirm Payment
                </>
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
