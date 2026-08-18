import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";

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
    const body = await request.json().catch(() => ({}));
    const reason = body?.reason ? String(body.reason).trim() : null;

    const existing = await prisma.paymentTransaction.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ message: "Payment transaction not found" }, { status: 404 });
    }
    if (existing.status === "VERIFIED") {
      return NextResponse.json({ message: "A verified payment cannot be rejected" }, { status: 400 });
    }

    const updated = await prisma.paymentTransaction.update({
      where: { id },
      data: {
        status: "REJECTED",
        verifiedById: session.user.id,
        verifiedAt: new Date(),
        notes: reason,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error rejecting payment:", error);
    return NextResponse.json({ message: "Error rejecting payment" }, { status: 500 });
  }
}
