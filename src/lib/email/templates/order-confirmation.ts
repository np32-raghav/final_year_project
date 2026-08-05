import { renderEmailLayout, escapeHtml, formatMoney } from "./layout";

/**
 * Order confirmation email template — built on the shared `renderEmailLayout`
 * shell. Renders both an HTML and a plain-text version from the same data so
 * the two never drift out of sync.
 */

export interface OrderConfirmationItem {
  productName: string;
  variantName?: string | null;
  /** Product SKU. Included when available; omitted from the row otherwise. */
  sku?: string | null;
  quantity: number;
  unitPrice: number;
  /**
   * Per-line discount, if the system ever allocates one to a specific item.
   * Discounts are currently tracked at the order level (see
   * `Sale.discountAmount`), so this defaults to 0 today but is kept so the
   * template doesn't need to change if per-item discounts are added later.
   */
  discount?: number;
  lineTotal: number;
}

export interface OrderConfirmationPromotion {
  name: string;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT";
  discountValue: number;
  /** Actual amount deducted from this order (after any cap is applied). */
  discountAmount: number;
}

export interface OrderConfirmationCoupon {
  code: string;
  /** Actual amount deducted from this order (after any cap is applied). */
  discountAmount: number;
}

export interface OrderConfirmationData {
  receiptNumber: string;
  orderDate: Date;
  customerName: string;
  customerEmail: string;
  paymentMethod: string;
  items: OrderConfirmationItem[];
  subtotal: number;
  taxAmount: number;
  /** Total discount applied to the order (coupon OR promotion, never both). */
  discountAmount: number;
  total: number;
  /** Mutually exclusive with `coupon` — billing logic never stacks the two. */
  promotion?: OrderConfirmationPromotion | null;
  coupon?: OrderConfirmationCoupon | null;
  storeName: string;
  storeLogoUrl?: string | null;
  currencySymbol: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  CARD: "Card",
  DIGITAL_WALLET: "Digital Wallet",
  BANK_TRANSFER: "Bank Transfer",
  MIXED: "Mixed",
};

export const ORDER_CONFIRMATION_SUBJECT = "Thank You for Your Purchase - Petly";

export function buildOrderConfirmationEmail(data: OrderConfirmationData): RenderedEmail {
  const {
    receiptNumber,
    orderDate,
    customerName,
    customerEmail,
    paymentMethod,
    items,
    subtotal,
    taxAmount,
    coupon,
    promotion,
    total,
    storeName,
    storeLogoUrl,
    currencySymbol,
  } = data;

  const money = (amount: number) => formatMoney(amount, currencySymbol);
  const orderDateLabel = orderDate.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const paymentLabel = PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod;

  const html = renderEmailLayout({
    previewText: `Your ${storeName} receipt ${receiptNumber} — total ${money(total)}`,
    storeName,
    storeLogoUrl,
    bodyHtml: buildBodyHtml({
      customerName,
      customerEmail,
      receiptNumber,
      orderDateLabel,
      paymentLabel,
      items,
      subtotal,
      taxAmount,
      total,
      coupon,
      promotion,
      storeName,
      money,
    }),
  });

  const text = buildPlainText({
    customerName,
    customerEmail,
    receiptNumber,
    orderDateLabel,
    paymentLabel,
    items,
    subtotal,
    taxAmount,
    total,
    coupon,
    promotion,
    storeName,
    money,
  });

  return { subject: ORDER_CONFIRMATION_SUBJECT, html, text };
}

interface BuildContentArgs {
  customerName: string;
  customerEmail: string;
  receiptNumber: string;
  orderDateLabel: string;
  paymentLabel: string;
  items: OrderConfirmationItem[];
  subtotal: number;
  taxAmount: number;
  total: number;
  coupon?: OrderConfirmationCoupon | null;
  promotion?: OrderConfirmationPromotion | null;
  storeName: string;
  money: (amount: number) => string;
}

function buildBodyHtml({
  customerName,
  customerEmail,
  receiptNumber,
  orderDateLabel,
  paymentLabel,
  items,
  subtotal,
  taxAmount,
  total,
  coupon,
  promotion,
  storeName,
  money,
}: BuildContentArgs): string {
  const itemRows = items
    .map(
      (item) => `
        <tr>
          <td>
            <strong>${escapeHtml(item.productName)}</strong>
            ${item.variantName ? `<br /><span class="muted">${escapeHtml(item.variantName)}</span>` : ""}
          </td>
          <td class="muted">${item.sku ? escapeHtml(item.sku) : "&mdash;"}</td>
          <td class="text-right">${item.quantity}</td>
          <td class="text-right">${money(item.unitPrice)}</td>
          <td class="text-right">${item.discount ? `-${money(item.discount)}` : "&mdash;"}</td>
          <td class="text-right"><strong>${money(item.lineTotal)}</strong></td>
        </tr>`
    )
    .join("");

  // Coupons and promotions are never combined — only one of these blocks is
  // ever rendered, mirroring the mutually-exclusive checkout discount logic.
  const discountSummaryRow = coupon
    ? `<tr><td>Coupon Discount</td><td class="text-right" style="color:#047857;">-${money(coupon.discountAmount)}</td></tr>`
    : promotion
    ? `<tr><td>Promotion Discount</td><td class="text-right" style="color:#047857;">-${money(promotion.discountAmount)}</td></tr>`
    : "";

  const promoOrCouponBlock = coupon
    ? `
      <div style="margin:20px 0; padding:14px 16px; border-radius:8px; background:#eff6ff; border:1px solid #bfdbfe;">
        <span class="badge badge-coupon">Coupon Applied</span>
        <table class="summary-table" style="margin-top:8px;">
          <tr><td class="muted">Coupon Code</td><td class="text-right"><strong>${escapeHtml(coupon.code)}</strong></td></tr>
          <tr><td class="muted">Discount Amount</td><td class="text-right">${money(coupon.discountAmount)}</td></tr>
        </table>
      </div>`
    : promotion
    ? `
      <div style="margin:20px 0; padding:14px 16px; border-radius:8px; background:#ecfdf5; border:1px solid #a7f3d0;">
        <span class="badge badge-promo">Promotion Applied</span>
        <table class="summary-table" style="margin-top:8px;">
          <tr><td class="muted">Promotion Name</td><td class="text-right"><strong>${escapeHtml(promotion.name)}</strong></td></tr>
          <tr><td class="muted">Discount Rate</td><td class="text-right">${
            promotion.discountType === "PERCENTAGE" ? `${promotion.discountValue}%` : money(promotion.discountValue)
          }</td></tr>
          <tr><td class="muted">Discount Amount</td><td class="text-right">${money(promotion.discountAmount)}</td></tr>
        </table>
      </div>`
    : "";

  return `
    <h1>Thank you for your purchase, ${escapeHtml(customerName)}! &#127881;</h1>
    <p class="muted">Your order has been confirmed. Here are your receipt details:</p>

    <table class="summary-table" style="margin: 16px 0;">
      <tr><td class="muted">Invoice Number</td><td class="text-right"><strong>${escapeHtml(receiptNumber)}</strong></td></tr>
      <tr><td class="muted">Order Date &amp; Time</td><td class="text-right">${escapeHtml(orderDateLabel)}</td></tr>
      <tr><td class="muted">Customer Name</td><td class="text-right">${escapeHtml(customerName)}</td></tr>
      <tr><td class="muted">Customer Email</td><td class="text-right">${escapeHtml(customerEmail)}</td></tr>
      <tr><td class="muted">Payment Method</td><td class="text-right">${escapeHtml(paymentLabel)}</td></tr>
    </table>

    <table class="items-table">
      <thead>
        <tr>
          <th>Product</th>
          <th>SKU</th>
          <th class="text-right">Qty</th>
          <th class="text-right">Unit Price</th>
          <th class="text-right">Discount</th>
          <th class="text-right">Line Total</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    ${promoOrCouponBlock}

    <table class="summary-table" style="margin-top: 12px;">
      <tr><td>Subtotal</td><td class="text-right">${money(subtotal)}</td></tr>
      ${discountSummaryRow}
      <tr><td>Tax</td><td class="text-right">${money(taxAmount)}</td></tr>
      <tr>
        <td style="font-size:16px; font-weight:700; padding-top:10px; border-top:1px solid #e5e7eb;">Grand Total</td>
        <td class="text-right" style="font-size:16px; font-weight:700; padding-top:10px; border-top:1px solid #e5e7eb;">${money(total)}</td>
      </tr>
    </table>

    <p style="margin-top:28px; padding-top:20px; border-top:1px solid #e5e7eb; text-align:center;">
      <strong>Thank you for shopping with ${escapeHtml(storeName)}!</strong><br />
      <span class="muted">We appreciate your business and look forward to serving you again.</span>
    </p>
  `;
}

function buildPlainText({
  customerName,
  customerEmail,
  receiptNumber,
  orderDateLabel,
  paymentLabel,
  items,
  subtotal,
  taxAmount,
  total,
  coupon,
  promotion,
  storeName,
  money,
}: BuildContentArgs): string {
  const lines: string[] = [];

  lines.push(`Thank you for your purchase, ${customerName}!`);
  lines.push("Your order has been confirmed. Here are your receipt details:");
  lines.push("");
  lines.push(`Invoice Number: ${receiptNumber}`);
  lines.push(`Order Date & Time: ${orderDateLabel}`);
  lines.push(`Customer Name: ${customerName}`);
  lines.push(`Customer Email: ${customerEmail}`);
  lines.push(`Payment Method: ${paymentLabel}`);
  lines.push("");

  lines.push("Items:");
  for (const item of items) {
    const nameLabel = item.variantName ? `${item.productName} (${item.variantName})` : item.productName;
    const skuLabel = item.sku ? ` [SKU: ${item.sku}]` : "";
    const discountLabel = item.discount ? `, discount -${money(item.discount)}` : "";
    lines.push(
      `  - ${nameLabel}${skuLabel} | Qty ${item.quantity} x ${money(item.unitPrice)}${discountLabel} = ${money(item.lineTotal)}`
    );
  }
  lines.push("");

  // Coupons and promotions are never combined — only one block is printed.
  if (coupon) {
    lines.push("Coupon Applied:");
    lines.push(`  Coupon Code: ${coupon.code}`);
    lines.push(`  Discount Amount: ${money(coupon.discountAmount)}`);
    lines.push("");
  } else if (promotion) {
    lines.push("Promotion Applied:");
    lines.push(`  Promotion Name: ${promotion.name}`);
    lines.push(
      `  Discount Rate: ${promotion.discountType === "PERCENTAGE" ? `${promotion.discountValue}%` : money(promotion.discountValue)}`
    );
    lines.push(`  Discount Amount: ${money(promotion.discountAmount)}`);
    lines.push("");
  }

  lines.push("Order Summary:");
  lines.push(`  Subtotal: ${money(subtotal)}`);
  if (coupon) lines.push(`  Coupon Discount: -${money(coupon.discountAmount)}`);
  if (promotion) lines.push(`  Promotion Discount: -${money(promotion.discountAmount)}`);
  lines.push(`  Tax: ${money(taxAmount)}`);
  lines.push(`  Grand Total: ${money(total)}`);
  lines.push("");
  lines.push(`Thank you for shopping with ${storeName}!`);
  lines.push("We appreciate your business and look forward to serving you again.");

  return lines.join("\n");
}
