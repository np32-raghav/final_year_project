import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";

function toDecimal(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

/**
 * Cashier submits what the customer's payment app shows (reference, paid
 * amount, and a screenshot already uploaded via /api/upload). This never
 * marks the payment as verified by itself — it only moves the transaction
 * to AWAITING_VERIFICATION. A separate explicit /confirm call is required
 * (see §26: a screenshot alone never counts as proof).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const transactionReference = String(body?.transactionReference || "").trim();
    const paidAmount = Number(body?.paidAmount);
    const screenshotUrl = body?.screenshotUrl ? String(body.screenshotUrl) : null;

    if (!transactionReference) {
      return NextResponse.json({ message: "A transaction reference is required" }, { status: 400 });
    }
    if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
      return NextResponse.json({ message: "A valid paid amount is required" }, { status: 400 });
    }
    if (!screenshotUrl) {
      return NextResponse.json({ message: "A payment screenshot is required" }, { status: 400 });
    }

    const existing = await prisma.paymentTransaction.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ message: "Payment transaction not found" }, { status: 404 });
    }
    if (existing.status === "VERIFIED") {
      return NextResponse.json({ message: "This payment is already verified" }, { status: 400 });
    }

    // Duplicate reference protection, enforced at the DB level: `reference`
    // carries a unique constraint. The QR is created with our own
    // auto-generated reference, but the cashier confirms whatever reference
    // the customer's banking/wallet app actually shows — if that differs,
    // it replaces our placeholder as the transaction's canonical reference,
    // and the unique constraint rejects it outright if it was already used
    // on a different (unrelated) transaction.
    if (transactionReference !== existing.reference) {
      const duplicate = await prisma.paymentTransaction.findUnique({
        where: { reference: transactionReference },
      });
      if (duplicate && duplicate.id !== existing.id) {
        return NextResponse.json(
          { message: "This payment reference has already been used for another transaction." },
          { status: 409 }
        );
      }
    }

    let updated;
    try {
      updated = await prisma.paymentTransaction.update({
        where: { id },
        data: {
          status: "AWAITING_VERIFICATION",
          amountPaid: toDecimal(paidAmount),
          screenshotUrl,
          reference: transactionReference,
        },
      });
    } catch (error) {
      // Backstop for the race window between the findUnique check above and
      // this write — the DB's unique constraint is the real source of truth.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return NextResponse.json(
          { message: "This payment reference has already been used for another transaction." },
          { status: 409 }
        );
      }
      throw error;
    }

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error submitting payment verification:", error);
    return NextResponse.json({ message: "Error submitting payment verification" }, { status: 500 });
  }
}
