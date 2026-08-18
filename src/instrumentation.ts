/**
 * Next.js instrumentation hook — runs once when a new server instance boots,
 * in both `next dev` and `next start` (dev and production).
 *
 * Used here to verify the SMTP connection at startup so misconfigured email
 * credentials are surfaced immediately in the server logs instead of on the
 * first checkout. See src/lib/email/mailer.ts.
 *
 * Also boots the 24h automatic backup scheduler (see §30-35 of the POS
 * spec / src/lib/backup.ts). This relies on the Node process staying up
 * (true for `next start`/`next dev`); for a serverless deployment where the
 * process doesn't run continuously, point an external cron at
 * POST /api/backups/run instead — it performs the exact same backup.
 */
export async function register() {
  // Guard against the edge runtime — nodemailer (and SMTP sockets), and the
  // backup scheduler's filesystem/Prisma access, only run under Node.js.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { verifySmtpConnection } = await import("@/lib/email/mailer");
    await verifySmtpConnection();

    const { startBackupScheduler } = await import("@/lib/backup-scheduler");
    startBackupScheduler();
  }
}
