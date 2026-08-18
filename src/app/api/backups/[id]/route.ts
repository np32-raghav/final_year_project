import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { BACKUP_DIR } from "@/lib/backup";

export async function DELETE(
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
    if (!record) {
      return NextResponse.json({ message: "Backup not found" }, { status: 404 });
    }

    try {
      await fs.unlink(path.join(BACKUP_DIR, path.basename(record.filename)));
    } catch {
      // File may already be missing on disk — still remove the DB record.
    }

    await prisma.backupRecord.delete({ where: { id } });

    return NextResponse.json({ message: "Backup deleted" });
  } catch (error) {
    console.error("Error deleting backup:", error);
    return NextResponse.json({ message: "Error deleting backup" }, { status: 500 });
  }
}
