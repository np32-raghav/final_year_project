/**
 * Next.js instrumentation hook — runs once when a new server instance boots,
 * in both `next dev` and `next start` (dev and production).
 *
 * Used here to verify the SMTP connection at startup so misconfigured email
 * credentials are surfaced immediately in the server logs instead of on the
 * first checkout. See src/lib/email/mailer.ts.
 */
export async function register() {
  // Guard against the edge runtime — nodemailer (and SMTP sockets) only run
  // under Node.js.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { verifySmtpConnection } = await import("@/lib/email/mailer");
    await verifySmtpConnection();
  }
}
