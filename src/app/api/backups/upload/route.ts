import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import {
  BACKUP_DIR,
  MAX_BACKUP_UPLOAD_BYTES,
  RESTORE_TABLE_ORDER,
  parseAndValidateBackup,
  InvalidBackupError,
} from "@/lib/backup";

/**
 * POST /api/backups/upload
 *
 * Accepts a previously-downloaded Petly backup file, validates it (never
 * blindly imported — §17), and stores it as a new BackupRecord alongside
 * backups this server created itself. It does NOT restore anything: the
 * administrator still goes through the existing restore confirmation flow
 * (GET .../preview, then POST .../restore with an explicit confirmation)
 * against the returned record id, so an uploaded backup gets exactly the
 * same safety checks as any other (§19).
 */
export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id || session.user.role !== "ADMIN") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ message: "No backup file was provided" }, { status: 400 });
    }

    // Filenames are never trusted for anything but display — the actual
    // stored filename below is server-generated.
    const originalName = file.name || "backup.json.gz";
    if (!/\.(json\.gz|gz)$/i.test(originalName)) {
      return NextResponse.json(
        { message: "Only .json.gz (gzip-compressed) Petly backup files are accepted" },
        { status: 400 }
      );
    }

    if (file.size > MAX_BACKUP_UPLOAD_BYTES) {
      return NextResponse.json(
        { message: `File too large. Maximum size is ${Math.floor(MAX_BACKUP_UPLOAD_BYTES / (1024 * 1024))}MB` },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    let payload;
    try {
      payload = parseAndValidateBackup(buffer);
    } catch (error) {
      if (error instanceof InvalidBackupError) {
        return NextResponse.json({ message: error.message }, { status: 400 });
      }
      throw error;
    }

    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const filename = `uploaded_${new Date().toISOString().replace(/[:.]/g, "-")}.json.gz`;
    await fs.writeFile(path.join(BACKUP_DIR, filename), buffer);

    const record = await prisma.backupRecord.create({
      data: {
        filename,
        status: "SUCCESS",
        sizeBytes: buffer.byteLength,
        triggeredBy: `upload:${session.user.id}`,
        completedAt: new Date(),
      },
    });

    const counts: Record<string, number> = {};
    for (const table of RESTORE_TABLE_ORDER) {
      counts[table] = payload.data[table]?.length ?? 0;
    }

    return NextResponse.json({
      record,
      preview: {
        application: payload.application ?? "Petly POS",
        version: payload.version ?? 1,
        backupVersion: payload.backupVersion ?? `${payload.version ?? 1}.0`,
        generatedAt: payload.generatedAt,
        counts,
      },
    });
  } catch (error) {
    console.error("Error uploading backup:", error);
    return NextResponse.json({ message: "Could not process the uploaded backup file" }, { status: 500 });
  }
}
