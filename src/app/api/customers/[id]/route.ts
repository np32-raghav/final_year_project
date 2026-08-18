import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isManagementRole } from "@/lib/authz";
import { isValidEmail, normalizeNepalPhone } from "@/lib/utils";

/**
 * GET /api/customers/[id]
 *
 * Full profile + purchase history (§7). This is the "Customer Details"
 * management view, not needed by the POS (which only needs the basic
 * search/select fields from GET /api/customers) — restricted to
 * ADMIN/MANAGER like the rest of customer management (§27), and the
 * /dashboard/customers/[id] page itself is unreachable by a CASHIER session
 * anyway (see cashier-access.ts).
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
    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        sales: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            receiptNumber: true,
            total: true,
            status: true,
            paymentMethod: true,
            createdAt: true,
          },
        },
      },
    });

    if (!customer) {
      return NextResponse.json({ message: "Customer not found" }, { status: 404 });
    }

    const totalPurchases = customer.sales.length;
    const totalSpent = customer.sales.reduce((sum, s) => sum + Number(s.total), 0);
    const lastPurchaseDate = customer.sales[0]?.createdAt ?? null; // already ordered desc

    return NextResponse.json({ ...customer, totalPurchases, totalSpent, lastPurchaseDate });
  } catch (error) {
    console.error("Error fetching customer:", error);
    return NextResponse.json({ message: "Error fetching customer" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const current = await prisma.customer.findUnique({ where: { id } });
    if (!current) {
      return NextResponse.json({ message: "Customer not found" }, { status: 404 });
    }

    const data = await request.json();
    const errors: Record<string, string> = {};

    const name = data.name !== undefined ? String(data.name).trim() : current.name;
    if (!name) errors.name = "Customer name is required";

    let normalizedPhone = current.phone;
    if (data.phone !== undefined) {
      const rawPhone = String(data.phone || "").trim();
      if (rawPhone) {
        normalizedPhone = normalizeNepalPhone(rawPhone);
        if (!normalizedPhone) {
          errors.phone = "Enter a valid Nepal mobile number (e.g. 98XXXXXXXX)";
        }
      } else {
        normalizedPhone = null;
      }
    }

    const email = data.email !== undefined ? String(data.email || "").trim() : current.email || "";
    if (email && !isValidEmail(email)) {
      errors.email = "Enter a valid email address";
    }

    if (Object.keys(errors).length > 0) {
      return NextResponse.json({ message: "Invalid customer data", errors }, { status: 400 });
    }

    if (normalizedPhone && normalizedPhone !== current.phone) {
      const existing = await prisma.customer.findUnique({ where: { phone: normalizedPhone } });
      if (existing && existing.id !== id) {
        return NextResponse.json(
          {
            message: "A customer with this phone number already exists",
            code: "DUPLICATE_PHONE",
            customer: existing,
          },
          { status: 409 }
        );
      }
    }

    const customer = await prisma.customer.update({
      where: { id },
      data: {
        name,
        phone: normalizedPhone,
        email: email || null,
        address: data.address !== undefined ? (data.address ? String(data.address).trim() : null) : current.address,
        notes: data.notes !== undefined ? (data.notes ? String(data.notes).trim() : null) : current.notes,
        customerType: data.customerType !== undefined ? String(data.customerType) : current.customerType,
        loyaltyPoints:
          data.loyaltyPoints !== undefined
            ? Math.max(0, Math.floor(Number(data.loyaltyPoints) || 0))
            : current.loyaltyPoints,
        isActive: data.isActive !== undefined ? Boolean(data.isActive) : current.isActive,
      },
    });

    return NextResponse.json(customer);
  } catch (error) {
    console.error("Error updating customer:", error);
    return NextResponse.json({ message: "Error updating customer" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user || !isManagementRole(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const salesCount = await prisma.sale.count({ where: { customerId: id } });

    // Same soft/hard-delete pattern as products (§ products/[id]/route.ts):
    // a customer with sales history is deactivated (preserving referential
    // integrity + reporting), only a customer with no sales is hard-deleted.
    if (salesCount > 0) {
      await prisma.customer.update({ where: { id }, data: { isActive: false } });
      return NextResponse.json({ message: "Customer deactivated (has associated sales)" });
    }

    await prisma.customer.delete({ where: { id } });
    return NextResponse.json({ message: "Customer deleted" });
  } catch (error) {
    console.error("Error deleting customer:", error);
    return NextResponse.json({ message: "Error deleting customer" }, { status: 500 });
  }
}
