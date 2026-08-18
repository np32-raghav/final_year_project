import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { BACKUP_DIR, RESTORE_TABLE_ORDER, parseAndValidateBackup, InvalidBackupError } from "@/lib/backup";

/**
 * GET /api/backups/[id]/preview
 *
 * Read-only: validates and inspects a stored backup file (never touches the
 * database) and returns its metadata + per-table record counts, so the
 * restore confirmation dialog can show the administrator exactly what
 * they're about to replace their data with before they confirm (§18).
 */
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

    const filePath = path.join(BACKUP_DIR, path.basename(record.filename));
    const compressed = await fs.readFile(filePath);

    let payload;
    try {
      payload = parseAndValidateBackup(compressed);
    } catch (error) {
      if (error instanceof InvalidBackupError) {
        return NextResponse.json({ message: error.message }, { status: 400 });
      }
      throw error;
    }

    const counts: Record<string, number> = {};
    for (const table of RESTORE_TABLE_ORDER) {
      counts[table] = payload.data[table]?.length ?? 0;
    }

    return NextResponse.json({
      application: payload.application ?? "Petly POS",
      version: payload.version ?? 1,
      backupVersion: payload.backupVersion ?? `${payload.version ?? 1}.0`,
      generatedAt: payload.generatedAt,
      counts,
    });
  } catch (error) {
    console.error("Error previewing backup:", error);
    return NextResponse.json({ message: "Could not read this backup file" }, { status: 500 });
  }
}
