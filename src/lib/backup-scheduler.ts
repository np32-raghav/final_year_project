import prisma from "@/lib/prisma";
import { runBackup } from "@/lib/backup";
import { BACKUP_INTERVAL_HOURS } from "@/lib/backup-constants";

const BACKUP_INTERVAL_MS = BACKUP_INTERVAL_HOURS * 60 * 60 * 1000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000; // check hourly
const INITIAL_CHECK_DELAY_MS = 30 * 1000; // give the server a moment to finish booting

let schedulerStarted = false;

async function checkAndRunIfDue() {
  try {
    const lastCompleted = await prisma.backupRecord.findFirst({
      where: { status: { in: ["SUCCESS", "FAILED"] } },
      orderBy: { startedAt: "desc" },
    });

    const dueSince = lastCompleted ? lastCompleted.startedAt.getTime() : 0;
    const isDue = Date.now() - dueSince >= BACKUP_INTERVAL_MS;

    if (isDue) {
      console.log("[backup-scheduler] Running scheduled 24h backup...");
      await runBackup("scheduler");
    }
  } catch (error) {
    // The scheduler itself must never crash the server — log and try again
    // on the next tick.
    console.error("[backup-scheduler] Error while checking backup schedule:", error);
  }
}

/**
 * Starts the in-process 24h backup scheduler. Safe to call multiple times —
 * only the first call actually starts the interval (guards against
 * `register()` re-running under dev hot-reload).
 */
export function startBackupScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  setTimeout(() => void checkAndRunIfDue(), INITIAL_CHECK_DELAY_MS);
  setInterval(() => void checkAndRunIfDue(), CHECK_INTERVAL_MS);

  console.log("[backup-scheduler] Automatic 24h backup scheduler started.");
}
