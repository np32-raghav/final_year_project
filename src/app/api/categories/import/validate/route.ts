import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { parseImportWorkbook, validateImportFile } from "@/lib/import/excel";
import { validateCategoryRows } from "@/lib/import/categories";

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ message: "No file provided" }, { status: 400 });
    }

    const fileError = validateImportFile(file);
    if (fileError) {
      return NextResponse.json({ message: fileError }, { status: 400 });
    }

    const buffer = await file.arrayBuffer();
    const { headers, rows } = await parseImportWorkbook(buffer);

    if (!headers.includes("Category Name")) {
      return NextResponse.json(
        { message: `Missing required column: Category Name. Please use the provided template.` },
        { status: 400 }
      );
    }

    if (rows.length === 0) {
      return NextResponse.json({ message: "The file has no data rows" }, { status: 400 });
    }

    const categories = await prisma.category.findMany({ select: { id: true, name: true } });

    const validated = validateCategoryRows(rows, {
      existingNames: new Set(categories.map((c) => c.name.toLowerCase())),
      parentsByName: new Map(categories.map((c) => [c.name.toLowerCase(), c.id])),
    });

    const validRows = validated.filter((r) => r.errors.length === 0);
    const invalidRows = validated.filter((r) => r.errors.length > 0);
    const duplicateRows = invalidRows.filter((r) => r.errors.some((e) => e.toLowerCase().includes("duplicate")));

    return NextResponse.json({
      totalRows: validated.length,
      validRows: validRows.length,
      invalidRows: invalidRows.length,
      duplicateRows: duplicateRows.length,
      rows: validated,
    });
  } catch (error) {
    console.error("Error validating category import:", error);
    return NextResponse.json({ message: "Could not read the uploaded file. Make sure it's a valid .xlsx file." }, { status: 400 });
  }
}
