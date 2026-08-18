import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isManagementRole } from "@/lib/authz";
import { isValidEmail, normalizeNepalPhone } from "@/lib/utils";
import type { Prisma } from "@prisma/client";

/**
 * GET /api/customers?search=&limit=&includeInactive=1
 *
 * Available to any authenticated user — the POS needs this for cashiers to
 * search/select a customer during checkout (§27). Financial stats (total
 * spent, transaction count, last purchase) are only ever computed and
 * returned for management roles; a cashier calling this endpoint directly
 * gets identity fields only, matching what the POS UI shows them. This is
 * enforced here server-side, not just hidden in the UI.
 */
export async function GET(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || searchParams.get("q") || "").trim();
    const limitParam = Number(searchParams.get("limit"));
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 200) : 50;
    const includeInactive = searchParams.get("includeInactive") === "1";
    const wantsStats = isManagementRole(session.user.role);

    const where: Prisma.CustomerWhereInput = {
      ...(includeInactive ? {} : { isActive: true }),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { phone: { contains: search } },
              { email: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    if (!wantsStats) {
      const customers = await prisma.customer.findMany({
        where,
        orderBy: { name: "asc" },
        take: limit,
        select: { id: true, name: true, phone: true, email: true, address: true, isActive: true },
      });
      return NextResponse.json(customers);
    }

    const customers = await prisma.customer.findMany({
      where,
      orderBy: { name: "asc" },
      take: limit,
      include: {
        sales: { select: { total: true, createdAt: true } },
      },
    });

    const withStats = customers.map((c) => {
      const { sales, ...rest } = c;
      const totalPurchases = sales.length;
      const totalSpent = sales.reduce((sum, s) => sum + Number(s.total), 0);
      const lastPurchaseDate = sales.reduce<Date | null>(
        (latest, s) => (!latest || s.createdAt > latest ? s.createdAt : latest),
        null
      );
      return { ...rest, totalPurchases, totalSpent, lastPurchaseDate };
    });

    return NextResponse.json(withStats);
  } catch (error) {
    console.error("Error fetching customers:", error);
    return NextResponse.json({ message: "Error fetching customers" }, { status: 500 });
  }
}

/**
 * POST /api/customers
 *
 * Available to any authenticated user (ADMIN/MANAGER/CASHIER) since the
 * cashier must be able to create a customer directly from the POS (§10).
 * Duplicate detection is by phone number (§5) — a matching phone returns
 * 409 with the existing record instead of silently creating (or silently
 * merging into) a second customer.
 */
export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const data = await request.json();
    const name = String(data.name || "").trim();
    const rawPhone = data.phone ? String(data.phone).trim() : "";
    const email = data.email ? String(data.email).trim() : "";
    const address = data.address ? String(data.address).trim() : null;
    const notes = data.notes ? String(data.notes).trim() : null;

    const errors: Record<string, string> = {};
    if (!name) errors.name = "Customer name is required";

    let normalizedPhone: string | null = null;
    if (rawPhone) {
      normalizedPhone = normalizeNepalPhone(rawPhone);
      if (!normalizedPhone) {
        errors.phone = "Enter a valid Nepal mobile number (e.g. 98XXXXXXXX)";
      }
    }

    if (email && !isValidEmail(email)) {
      errors.email = "Enter a valid email address";
    }

    if (Object.keys(errors).length > 0) {
      return NextResponse.json({ message: "Invalid customer data", errors }, { status: 400 });
    }

    if (normalizedPhone) {
      const existing = await prisma.customer.findUnique({ where: { phone: normalizedPhone } });
      if (existing) {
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

    const customer = await prisma.customer.create({
      data: {
        name,
        phone: normalizedPhone,
        email: email || null,
        address,
        notes,
      },
    });

    return NextResponse.json(customer, { status: 201 });
  } catch (error) {
    console.error("Error creating customer:", error);
    return NextResponse.json({ message: "Error creating customer" }, { status: 500 });
  }
}
