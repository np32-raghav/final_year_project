import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isManagementRole } from "@/lib/authz";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ productId: string }> }
) {
  try {
    const session = await auth();
    if (!session || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { productId } = await params;

    const logs = await prisma.inventoryLog.findMany({
      where: { productId },
      include: {
        user: { select: { name: true } },
        variant: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return NextResponse.json(logs);
  } catch (error) {
    console.error("Error fetching inventory history:", error);
    return NextResponse.json(
      { message: "Error fetching inventory history" },
      { status: 500 }
    );
  }
}
