import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getBackupRetentionCount } from "@/lib/backup";
import { BACKUP_INTERVAL_HOURS } from "@/lib/backup-constants";

export async function GET() {
  try {
    const session = await auth();
    if (!session || session.user.role !== "ADMIN") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const records = await prisma.backupRecord.findMany({
      orderBy: { startedAt: "desc" },
      take: 50,
    });

    const lastSuccess = records.find((r) => r.status === "SUCCESS");
    const nextScheduled = lastSuccess
      ? new Date(lastSuccess.startedAt.getTime() + BACKUP_INTERVAL_HOURS * 60 * 60 * 1000)
      : null;

    return NextResponse.json({
      records,
      retentionCount: getBackupRetentionCount(),
      lastBackup: records[0] ?? null,
      nextScheduledAt: nextScheduled,
    });
  } catch (error) {
    console.error("Error fetching backups:", error);
    return NextResponse.json({ message: "Error fetching backups" }, { status: 500 });
  }
}
