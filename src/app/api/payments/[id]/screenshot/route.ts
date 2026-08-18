import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isManagementRole } from "@/lib/authz";
import { contentTypeForFilename, resolveScreenshotPath } from "@/lib/payment-screenshots";

/**
 * GET /api/payments/[id]/screenshot
 *
 * Serves a payment's uploaded verification screenshot. This is the ONLY
 * way to read one — the file itself lives outside `public/`
 * (see lib/payment-screenshots.ts), so there is no raw URL that bypasses
 * this auth/authorization check.
 *
 * Gated the same way the Sales page/API already is (isManagementRole) —
 * screenshots are only ever reached from Sale Details, a management-only
 * view, so a CASHIER (or an unauthenticated request) is rejected here too,
 * not just hidden in the UI.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const transaction = await prisma.paymentTransaction.findUnique({
      where: { id },
      select: { screenshotUrl: true },
    });

    if (!transaction?.screenshotUrl) {
      return NextResponse.json({ message: "Payment screenshot unavailable." }, { status: 404 });
    }

    const filePath = resolveScreenshotPath(transaction.screenshotUrl);
    if (!filePath) {
      // The stored reference doesn't resolve to a safe filename — treat it
      // the same as "not found" rather than leaking why.
      return NextResponse.json({ message: "Payment screenshot unavailable." }, { status: 404 });
    }

    const contentType = contentTypeForFilename(filePath);
    if (!contentType) {
      return NextResponse.json({ message: "Payment screenshot unavailable." }, { status: 404 });
    }

    let fileBuffer: Buffer;
    try {
      fileBuffer = await fs.readFile(filePath);
    } catch {
      // Missing file on disk (e.g. lost between deployments) — never a 500,
      // and never leaks the filesystem path.
      return NextResponse.json({ message: "Payment screenshot unavailable." }, { status: 404 });
    }

    return new NextResponse(fileBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        // Sensitive image — never cached by shared/browser caches.
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Error retrieving payment screenshot:", error);
    return NextResponse.json({ message: "Unable to load payment screenshot." }, { status: 500 });
  }
}
