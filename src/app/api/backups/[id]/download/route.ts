import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { BACKUP_DIR } from "@/lib/backup";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const record = await prisma.backupRecord.findUnique({ where: { id } });
    if (!record || record.status !== "SUCCESS") {
      return NextResponse.json({ message: "Backup not found" }, { status: 404 });
    }

    // Filenames are server-generated (never user input) and resolved
    // strictly within BACKUP_DIR, so there's no path-traversal surface here.
    const filePath = path.join(BACKUP_DIR, path.basename(record.filename));
    const fileBuffer = await fs.readFile(filePath);

    return new NextResponse(fileBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="${record.filename}"`,
      },
    });
  } catch (error) {
    console.error("Error downloading backup:", error);
    return NextResponse.json({ message: "Backup file could not be read" }, { status: 500 });
  }
}
