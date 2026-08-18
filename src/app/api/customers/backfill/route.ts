import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { normalizeNepalPhone } from "@/lib/utils";

/**
 * POST /api/customers/backfill
 *
 * Safe migration strategy for sales that predate the Customer model (§9):
 * existing sales are never deleted or reset. This only ever ADDS a
 * `customerId` link to sales that don't have one yet, using their existing
 * customerName/customerPhone/customerEmail snapshot — it never fabricates
 * data, and a sale whose phone doesn't parse as a valid number is left
 * exactly as it was (still a perfectly valid sale, just unlinked).
 *
 * Idempotent: sales that already have a customerId are excluded from the
 * query, so running this again only processes whatever is still unlinked.
 * ADMIN-only, and triggered explicitly by the operator (Customers page) —
 * never runs on its own.
 */
export async function POST() {
  try {
    const session = await auth();
    if (!session?.user || session.user.role !== "ADMIN") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const unlinkedSales = await prisma.sale.findMany({
      where: {
        customerId: null,
        customerPhone: { not: null },
      },
      select: { id: true, customerName: true, customerPhone: true, customerEmail: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });

    const groups = new Map<
      string,
      { name: string; email: string | null; saleIds: string[] }
    >();
    let skipped = 0;

    for (const sale of unlinkedSales) {
      const normalizedPhone = sale.customerPhone ? normalizeNepalPhone(sale.customerPhone) : null;
      if (!normalizedPhone || !sale.customerName?.trim()) {
        // Not a reliably-matchable phone, or no name to seed a Customer
        // record with — leave this sale unlinked rather than guess.
        skipped++;
        continue;
      }

      const existing = groups.get(normalizedPhone);
      if (existing) {
        existing.saleIds.push(sale.id);
        // Prefer the most recent sale's name/email as the representative
        // snapshot (sales are processed oldest-first, so a later one wins).
        existing.name = sale.customerName.trim();
        existing.email = sale.customerEmail?.trim() || existing.email;
      } else {
        groups.set(normalizedPhone, {
          name: sale.customerName.trim(),
          email: sale.customerEmail?.trim() || null,
          saleIds: [sale.id],
        });
      }
    }

    let customersCreated = 0;
    let customersMatched = 0;
    let salesLinked = 0;

    for (const [phone, group] of groups) {
      let customer = await prisma.customer.findUnique({ where: { phone } });
      if (customer) {
        customersMatched++;
      } else {
        customer = await prisma.customer.create({
          data: { name: group.name, phone, email: group.email },
        });
        customersCreated++;
      }

      const result = await prisma.sale.updateMany({
        where: { id: { in: group.saleIds }, customerId: null },
        data: { customerId: customer.id },
      });
      salesLinked += result.count;
    }

    return NextResponse.json({
      message: "Backfill complete",
      customersCreated,
      customersMatched,
      salesLinked,
      salesSkipped: skipped,
    });
  } catch (error) {
    console.error("Error backfilling customers:", error);
    return NextResponse.json({ message: "Error backfilling customers from sales history" }, { status: 500 });
  }
}
