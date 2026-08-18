import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";

/**
 * The explicit human verification step (§25/§26): a payment is only ever
 * marked VERIFIED here, after a cashier has reviewed the reference, paid
 * amount, and screenshot together — never automatically from a QR scan or
 * screenshot upload alone.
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

    const existing = await prisma.paymentTransaction.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ message: "Payment transaction not found" }, { status: 404 });
    }
    if (existing.status !== "AWAITING_VERIFICATION") {
      return NextResponse.json(
        { message: "Only payments awaiting verification can be confirmed" },
        { status: 400 }
      );
    }

    const updated = await prisma.paymentTransaction.update({
      where: { id },
      data: {
        status: "VERIFIED",
        verifiedById: session.user.id,
        verifiedAt: new Date(),
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error confirming payment:", error);
    return NextResponse.json({ message: "Error confirming payment" }, { status: 500 });
  }
}
