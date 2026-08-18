import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { buildTemplateWorkbook } from "@/lib/import/excel";
import { CATEGORY_IMPORT_COLUMNS, CATEGORY_IMPORT_EXAMPLE_ROW } from "@/lib/import/categories";

export async function GET() {
  const session = await auth();
  if (!session || !["ADMIN", "MANAGER"].includes(session.user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const buffer = await buildTemplateWorkbook("Categories", CATEGORY_IMPORT_COLUMNS, CATEGORY_IMPORT_EXAMPLE_ROW);

  // Buffer is a valid Node/Next.js response body at runtime; the ArrayBufferLike
  // vs ArrayBuffer generic mismatch here is a TS lib-defs quirk only.
  return new NextResponse(buffer as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="category-import-template.xlsx"',
    },
  });
}
