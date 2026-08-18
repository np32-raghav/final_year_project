import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { runBackup } from "@/lib/backup";
import prisma from "@/lib/prisma";

/**
 * Manual backup trigger, restricted to admins. This is also the endpoint a
 * serverless deployment's external cron should call on its own 24h
 * schedule, since the in-process scheduler (instrumentation.ts) requires a
 * long-running Node process.
 */
export async function POST() {
  try {
    const session = await auth();
    if (!session?.user?.id || session.user.role !== "ADMIN") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { success, recordId } = await runBackup(`manual:${session.user.id}`);
    const record = await prisma.backupRecord.findUnique({ where: { id: recordId } });

    if (!success) {
      return NextResponse.json(
        { message: record?.errorMessage || "Backup failed", record },
        { status: 500 }
      );
    }

    return NextResponse.json({ record });
  } catch (error) {
    console.error("Error running manual backup:", error);
    return NextResponse.json({ message: "Error running backup" }, { status: 500 });
  }
}
