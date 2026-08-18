import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import type { ParsedCategoryRow } from "@/lib/import/categories";

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const rows: (ParsedCategoryRow & { row: number })[] = Array.isArray(body?.rows) ? body.rows : [];

    if (rows.length === 0) {
      return NextResponse.json({ message: "No rows to import" }, { status: 400 });
    }

    const errors: { row: number; message: string }[] = [];
    let imported = 0;

    for (const row of rows) {
      try {
        const existing = await prisma.category.findFirst({
          where: { name: { equals: row.name, mode: "insensitive" } },
        });
        if (existing) throw new Error(`Category "${row.name}" already exists`);

        if (row.parentId) {
          const parent = await prisma.category.findUnique({ where: { id: row.parentId } });
          if (!parent) throw new Error(`Parent category no longer exists`);
        }

        await prisma.category.create({
          data: {
            name: row.name,
            description: row.description,
            parentId: row.parentId,
            isActive: row.isActive,
          },
        });

        imported++;
      } catch (error) {
        errors.push({
          row: row.row,
          message: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    return NextResponse.json({ imported, failed: errors.length, errors });
  } catch (error) {
    console.error("Error confirming category import:", error);
    return NextResponse.json({ message: "Error importing categories" }, { status: 500 });
  }
}
