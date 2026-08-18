import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getPaymentProvider, generatePaymentReference } from "@/lib/payments/provider";
import { getStoreSettings } from "@/lib/store-settings.server";

function toDecimal(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const amount = Number(body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ message: "A positive amount is required" }, { status: 400 });
    }

    const provider = getPaymentProvider();
    const { storeName } = await getStoreSettings();

    // Reference generation is retried on the rare chance of a collision —
    // uniqueness is still enforced at the DB level as the source of truth.
    let reference = generatePaymentReference();
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await prisma.paymentTransaction.findUnique({ where: { reference } });
      if (!existing) break;
      reference = generatePaymentReference();
    }

    const { providerReference } = await provider.createPayment({ amount, reference });

    const transaction = await prisma.paymentTransaction.create({
      data: {
        reference,
        provider: provider.name,
        providerReference,
        amountExpected: toDecimal(amount),
        status: "PENDING",
        createdById: session.user.id,
      },
    });

    const qrCodeDataUrl = await provider.generateQRCode({ amount, reference, merchant: storeName });

    return NextResponse.json({ transaction, qrCodeDataUrl }, { status: 201 });
  } catch (error) {
    console.error("Error creating QR payment:", error);
    return NextResponse.json({ message: "Error creating QR payment" }, { status: 500 });
  }
}
