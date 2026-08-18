import QRCode from "qrcode";
import crypto from "crypto";

/**
 * Abstraction over "however we generate/verify a QR payment". Today only
 * `ManualQrProvider` is implemented — it renders a QR code and relies on a
 * cashier to manually verify the payment against a transaction reference
 * and screenshot (see §22-29 of the POS spec). A real Nepalese payment
 * gateway (eSewa/Khalti/FonePay/etc.) can be wired in later by implementing
 * this same interface and switching PAYMENT_PROVIDER; nothing else in the
 * app needs to change.
 *
 * Provider credentials (PAYMENT_API_KEY / PAYMENT_SECRET / PAYMENT_MERCHANT_ID)
 * are read from environment variables only, server-side, and are never sent
 * to the client.
 */
export interface PaymentProvider {
  readonly name: string;

  /** Creates a payment intent with the gateway and returns its own reference, if any. */
  createPayment(input: { amount: number; reference: string }): Promise<{ providerReference: string | null }>;

  /** Renders a scannable QR code (as a data: URL) encoding the payment details. */
  generateQRCode(input: { amount: number; reference: string; merchant: string }): Promise<string>;

  /** Polls the provider for the current status of a previously-created payment, if supported. */
  checkPaymentStatus(input: { providerReference: string }): Promise<"PENDING" | "PAID" | "FAILED" | "UNKNOWN">;

  /** Verifies a payment against the provider's records. Manual providers always return false — a human must confirm instead. */
  verifyPayment(input: { providerReference: string; amount: number }): Promise<boolean>;

  /** Initiates a refund with the provider, if supported. */
  refundPayment(input: { providerReference: string; amount: number }): Promise<{ success: boolean; message?: string }>;
}

class ManualQrProvider implements PaymentProvider {
  readonly name = "manual";

  async createPayment(): Promise<{ providerReference: string | null }> {
    // No external gateway is involved — the transaction is tracked entirely
    // in our own PaymentTransaction table.
    return { providerReference: null };
  }

  async generateQRCode({ amount, reference, merchant }: { amount: number; reference: string; merchant: string }): Promise<string> {
    const payload = JSON.stringify({ merchant, amount: amount.toFixed(2), reference });
    return QRCode.toDataURL(payload, { width: 260, margin: 1 });
  }

  async checkPaymentStatus(): Promise<"PENDING" | "PAID" | "FAILED" | "UNKNOWN"> {
    // No provider API to poll — status only changes via manual verification.
    return "UNKNOWN";
  }

  async verifyPayment(): Promise<boolean> {
    // Manual verification is a deliberate cashier action (see
    // /api/payments/qr/[id]/confirm), never an automatic "yes" here.
    return false;
  }

  async refundPayment(): Promise<{ success: boolean; message?: string }> {
    return { success: false, message: "Refunds for manually-verified payments must be recorded outside the payment provider." };
  }
}

const providers: Record<string, () => PaymentProvider> = {
  manual: () => new ManualQrProvider(),
};

export function getPaymentProvider(): PaymentProvider {
  const configured = process.env.PAYMENT_PROVIDER || "manual";
  const factory = providers[configured];
  if (!factory) {
    console.warn(`Unknown PAYMENT_PROVIDER "${configured}", falling back to manual verification.`);
    return providers.manual();
  }
  return factory();
}

/** Generates a unique, cashier/customer-facing transaction reference, e.g. "TXN-20260817-AB12CD". */
export function generatePaymentReference(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const random = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `TXN-${date}-${random}`;
}
