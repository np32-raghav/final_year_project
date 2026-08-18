import { NextResponse, after } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getStoreSettings } from "@/lib/store-settings.server";
import { sendOrderConfirmationEmail, type OrderConfirmationItem } from "@/lib/email";
import { isManagementRole } from "@/lib/authz";

function toDecimal(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

function normalizeNumber(value: unknown, fallback = 0) {
  const numericValue = typeof value === "number" ? value : Number(value ?? fallback);
  return Number.isFinite(numericValue) ? numericValue : fallback;
}

export async function GET(request: Request) {
  try {
    const session = await auth();
    // Company-wide sales history/revenue is management data (§8/§14) — a
    // cashier only ever needs POST (to create their own sale), never this
    // list endpoint.
    if (!session || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const limit = searchParams.get("limit");

    const where: Record<string, unknown> = {};

    if (startDate && endDate) {
      where.createdAt = {
        gte: new Date(startDate),
        lte: new Date(endDate),
      };
    }

    const sales = await prisma.sale.findMany({
      where,
      include: {
        user: { select: { name: true, email: true } },
        items: {
          include: {
            product: true,
            variant: true,
          },
        },
        coupon: true,
        promotion: true,
        paymentTransaction: {
          include: { verifiedBy: { select: { name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit ? parseInt(limit) : undefined,
    });

    return NextResponse.json(sales);
  } catch (error) {
    console.error("Error fetching sales:", error);
    return NextResponse.json(
      { message: "Error fetching sales" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true },
    });

    if (!user) {
      return NextResponse.json(
        { message: "Session expired. Please log in again.", redirect: "/login", forceLogout: true },
        { status: 401 }
      );
    }

    const data = await request.json();
    const rawItems = Array.isArray(data.items) ? data.items : [];

    if (rawItems.length === 0) {
      return NextResponse.json(
        { message: "At least one item is required" },
        { status: 400 }
      );
    }

    const items = rawItems.map((item: Record<string, unknown>) => ({
      productId: String(item.productId || ""),
      variantId: item.variantId ? String(item.variantId) : null,
      productName: String(item.productName || ""),
      variantName: item.variantName ? String(item.variantName) : null,
      quantity: Math.max(0, Math.floor(normalizeNumber(item.quantity, 0))),
      unitPrice: Math.max(0, normalizeNumber(item.unitPrice, 0)),
      taxRate: Math.max(0, normalizeNumber(item.taxRate, 0)),
    }));

    const missingProductIds = items.filter((item: { productId: string }) => !item.productId);
    if (missingProductIds.length > 0) {
      return NextResponse.json(
        { message: "Each item must include a valid product" },
        { status: 400 }
      );
    }

    const subtotal = items.reduce((sum: number, item: { unitPrice: number; quantity: number }) => sum + item.unitPrice * item.quantity, 0);
    const taxAmount = items.reduce(
      (sum: number, item: { unitPrice: number; quantity: number; taxRate: number }) => sum + (item.unitPrice * item.quantity * item.taxRate) / 100,
      0
    );

    // The discount is always derived server-side from a validated coupon or
    // promotion — a client-supplied discountAmount is never trusted.
    let discountAmount = 0;
    let couponId: string | null = null;
    let promotionId: string | null = null;
    // Captured alongside the IDs above so the confirmation email can show the
    // coupon/promotion name and rate without re-querying the database later.
    let appliedCoupon: { code: string; discountAmount: number } | null = null;
    let appliedPromotion:
      | { name: string; discountType: "PERCENTAGE" | "FIXED_AMOUNT"; discountValue: number; discountAmount: number }
      | null = null;

    if (data.couponCode) {
      // Priority #1: a valid coupon code always wins. Promotions are never
      // combined with a coupon, so any promotionId sent alongside a coupon
      // code is ignored entirely.
      const coupon = await prisma.coupon.findUnique({
        where: { code: String(data.couponCode).trim().toUpperCase() },
      });

      if (!coupon || !coupon.isActive) {
        return NextResponse.json({ message: "Invalid or inactive coupon" }, { status: 400 });
      }

      if (coupon.startDate > new Date() || coupon.endDate < new Date()) {
        return NextResponse.json({ message: "Coupon is expired" }, { status: 400 });
      }

      if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
        return NextResponse.json({ message: "Coupon usage limit reached" }, { status: 400 });
      }

      if (coupon.minPurchase !== null && subtotal < Number(coupon.minPurchase)) {
        return NextResponse.json(
          { message: `Minimum purchase is ${Number(coupon.minPurchase).toFixed(2)}` },
          { status: 400 }
        );
      }

      couponId = coupon.id;
      if (coupon.discountType === "PERCENTAGE") {
        discountAmount = Math.min((subtotal * Number(coupon.discountValue)) / 100, Number(coupon.maxDiscount || Number.POSITIVE_INFINITY));
      } else {
        discountAmount = Number(coupon.discountValue);
      }
      appliedCoupon = { code: coupon.code, discountAmount };
    } else if (data.promotionId) {
      // Priority #2: no coupon was applied, so fall back to an active
      // promotion for the product(s) or the whole order.
      const promotion = await prisma.promotion.findUnique({
        where: { id: String(data.promotionId) },
        include: { products: true },
      });

      if (!promotion || !promotion.isActive) {
        return NextResponse.json({ message: "Invalid or inactive promotion" }, { status: 400 });
      }

      const now = new Date();
      if (promotion.startDate > now || promotion.endDate < now) {
        return NextResponse.json({ message: "Promotion is not currently active" }, { status: 400 });
      }

      const promoProductIds = new Set(promotion.products.map((p) => p.productId));
      const isOrderWide = promoProductIds.size === 0;
      const eligibleItems = isOrderWide
        ? items
        : items.filter((item: { productId: string }) => promoProductIds.has(item.productId));
      const eligibleSubtotal = eligibleItems.reduce(
        (sum: number, item: { unitPrice: number; quantity: number }) => sum + item.unitPrice * item.quantity,
        0
      );

      if (eligibleSubtotal <= 0) {
        return NextResponse.json(
          { message: "Promotion is not applicable to the items in this order" },
          { status: 400 }
        );
      }

      if (promotion.minPurchase !== null && subtotal < Number(promotion.minPurchase)) {
        return NextResponse.json(
          { message: `Minimum purchase for this promotion is ${Number(promotion.minPurchase).toFixed(2)}` },
          { status: 400 }
        );
      }

      promotionId = promotion.id;
      if (promotion.discountType === "PERCENTAGE") {
        discountAmount = (eligibleSubtotal * Number(promotion.discountValue)) / 100;
        if (promotion.maxDiscount !== null) {
          discountAmount = Math.min(discountAmount, Number(promotion.maxDiscount));
        }
      } else {
        discountAmount = Math.min(Number(promotion.discountValue), eligibleSubtotal);
      }
      appliedPromotion = {
        name: promotion.name,
        discountType: promotion.discountType,
        discountValue: Number(promotion.discountValue),
        discountAmount,
      };
    }

    const total = Math.max(0, subtotal + taxAmount - discountAmount);
    const amountPaid = Math.max(0, normalizeNumber(data.amountPaid, total));
    const changeGiven = Math.max(0, amountPaid - total);

    const paymentMethod = String(data.paymentMethod || "CASH") as "CASH" | "CARD" | "DIGITAL_WALLET" | "BANK_TRANSFER" | "MIXED";
    let paymentTransactionId: string | null = null;

    if (paymentMethod === "DIGITAL_WALLET") {
      // A QR/digital-wallet sale can only be completed once its payment has
      // been explicitly verified by a cashier (see /api/payments/qr) — never
      // just because a QR was generated or a screenshot was uploaded.
      paymentTransactionId = data.paymentTransactionId ? String(data.paymentTransactionId) : null;
      if (!paymentTransactionId) {
        return NextResponse.json(
          { message: "A verified QR payment is required to complete this sale" },
          { status: 400 }
        );
      }

      const transaction = await prisma.paymentTransaction.findUnique({
        where: { id: paymentTransactionId },
        include: { sale: true },
      });

      if (!transaction) {
        return NextResponse.json({ message: "Payment transaction not found" }, { status: 400 });
      }
      if (transaction.status !== "VERIFIED") {
        return NextResponse.json(
          { message: "This QR payment has not been verified yet" },
          { status: 400 }
        );
      }
      if (transaction.sale) {
        return NextResponse.json(
          { message: "This payment transaction is already linked to another sale" },
          { status: 400 }
        );
      }
    }

    const productIds: string[] = Array.from(new Set(items.map((item: { productId: string }) => item.productId)));
    const existingProducts = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, stockQuantity: true, sku: true },
    });

    if (existingProducts.length !== productIds.length) {
      return NextResponse.json(
        { message: "One or more products not found" },
        { status: 400 }
      );
    }

    // Linking a customer to a sale (§8) is optional — a walk-in sale with
    // only a free-text customer name is still valid — but if a customerId
    // is sent it must reference a real, active customer, and its stored
    // identity is used to fill in any snapshot field the client left blank.
    let customer: { id: string; name: string; phone: string | null; email: string | null } | null = null;
    if (data.customerId) {
      customer = await prisma.customer.findUnique({
        where: { id: String(data.customerId) },
        select: { id: true, name: true, phone: true, email: true },
      });
      if (!customer) {
        return NextResponse.json({ message: "Selected customer not found" }, { status: 400 });
      }
    }

    const sale = await prisma.$transaction(async (tx) => {
      const today = new Date();
      const startOfDay = new Date(today);
      startOfDay.setHours(0, 0, 0, 0);
      const count = await tx.sale.count({ where: { createdAt: { gte: startOfDay } } });
      const receiptNumber = `RCP-${today.toISOString().slice(0, 10).replace(/-/g, "")}-${String(count + 1).padStart(4, "0")}`;

      const createdSale = await tx.sale.create({
        data: {
          receiptNumber,
          userId: session.user.id,
          couponId,
          promotionId,
          customerId: customer?.id ?? null,
          subtotal: toDecimal(subtotal),
          discountAmount: toDecimal(discountAmount),
          taxAmount: toDecimal(taxAmount),
          total: toDecimal(total),
          paymentMethod,
          amountPaid: toDecimal(amountPaid),
          changeGiven: toDecimal(changeGiven),
          // Snapshot fields (see schema comment on Sale.customerName): a
          // client-supplied value wins, falling back to the linked
          // customer's stored info, so the receipt/email always has
          // something to show even if only a customerId was sent.
          customerName: data.customerName || customer?.name || null,
          customerPhone: data.customerPhone || customer?.phone || null,
          customerEmail: data.customerEmail || customer?.email || null,
          notes: data.notes || null,
          paymentTransactionId,
        },
        include: {
          items: true,
          user: { select: { name: true } },
        },
      });

      for (const item of items) {
        const productRecord = await tx.product.findUnique({
          where: { id: item.productId },
          select: { id: true, name: true, stockQuantity: true },
        });

        if (!productRecord) {
          throw new Error(`Product not found: ${item.productId}`);
        }

        const variantRecord = item.variantId
          ? await tx.productVariant.findUnique({
              where: { id: item.variantId },
              select: { id: true, stockQuantity: true },
            })
          : null;

        const availableStock = variantRecord ? variantRecord.stockQuantity : productRecord.stockQuantity;
        if (availableStock < item.quantity) {
          throw new Error(`Insufficient stock for "${productRecord.name}". Available: ${availableStock}, Requested: ${item.quantity}`);
        }

        const nextStock = (variantRecord ? variantRecord.stockQuantity : productRecord.stockQuantity) - item.quantity;
        const previousStock = variantRecord ? variantRecord.stockQuantity : productRecord.stockQuantity;

        if (item.variantId && variantRecord) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { stockQuantity: nextStock },
          });
        } else {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: nextStock },
          });
        }

        await tx.inventoryLog.create({
          data: {
            productId: item.productId,
            variantId: item.variantId || null,
            userId: session.user.id,
            action: "SALE",
            quantityChange: -item.quantity,
            previousQuantity: previousStock,
            newQuantity: nextStock,
            referenceType: "sale",
            referenceId: createdSale.id,
          },
        });

        await tx.saleItem.create({
          data: {
            saleId: createdSale.id,
            productId: item.productId,
            variantId: item.variantId || null,
            productName: item.productName,
            variantName: item.variantName || null,
            quantity: item.quantity,
            unitPrice: toDecimal(item.unitPrice),
            discount: toDecimal(0),
            taxRate: toDecimal(item.taxRate),
            taxAmount: toDecimal((item.unitPrice * item.quantity * item.taxRate) / 100),
            total: toDecimal(item.unitPrice * item.quantity * (1 + item.taxRate / 100)),
          },
        });
      }

      if (couponId) {
        await tx.coupon.update({
          where: { id: couponId },
          data: { usedCount: { increment: 1 } },
        });
      }

      return createdSale;
    });

    // Send the "Thank You for Your Purchase" confirmation email only now
    // that the sale has been committed to the database. Scheduled via
    // after() so it runs once the response has been sent — it never delays
    // or affects the checkout response, and never rolls back the completed
    // sale if delivery fails (sendOrderConfirmationEmail never throws).
    after(async () => {
      try {
        const storeSettings = await getStoreSettings();
        const skuByProductId = new Map(existingProducts.map((p) => [p.id, p.sku]));

        const emailItems: OrderConfirmationItem[] = items.map(
          (item: {
            productId: string;
            productName: string;
            variantName: string | null;
            quantity: number;
            unitPrice: number;
            taxRate: number;
          }) => ({
            productName: item.productName,
            variantName: item.variantName,
            sku: skuByProductId.get(item.productId) || null,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.unitPrice * item.quantity * (1 + item.taxRate / 100),
          })
        );

        await sendOrderConfirmationEmail({
          receiptNumber: sale.receiptNumber,
          orderDate: sale.createdAt,
          customerName: data.customerName || customer?.name || "Valued Customer",
          customerEmail: data.customerEmail || customer?.email || "",
          paymentMethod: sale.paymentMethod,
          items: emailItems,
          subtotal,
          taxAmount,
          discountAmount,
          total,
          coupon: appliedCoupon,
          promotion: appliedPromotion,
          storeName: storeSettings.storeName,
          storeLogoUrl: storeSettings.storeLogoUrl,
          currencySymbol: storeSettings.currencySymbol,
        });
      } catch (error) {
        // sendOrderConfirmationEmail already handles/logs its own errors;
        // this only guards unexpected failures while assembling the data.
        console.error(`[email] Failed to prepare order confirmation for ${sale.receiptNumber}:`, error);
      }
    });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    console.error("Error creating sale:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    const status = errorMessage.includes("Insufficient stock") || errorMessage.includes("At least one item") || errorMessage.includes("product") ? 400 : 500;
    return NextResponse.json(
      { message: `Error processing sale: ${errorMessage}` },
      { status }
    );
  }
}
