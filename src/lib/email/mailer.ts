import nodemailer, { type Transporter } from "nodemailer";

/**
 * Low-level SMTP mail transport shared by every transactional email in the
 * app (order confirmations today; order cancellations, refunds, password
 * resets, inventory alerts, etc. can all reuse `sendEmail` below).
 *
 * SMTP credentials are read exclusively from environment variables — never
 * hardcode them here. See `.env.example` for the supported variables.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

interface SmtpConfig {
  host?: string;
  port: number;
  secure: boolean;
  user?: string;
  password?: string;
  fromEmail?: string;
  fromName: string;
}

function getSmtpConfig(): SmtpConfig {
  return {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER,
    password: process.env.SMTP_PASSWORD,
    fromEmail: process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER,
    fromName: process.env.SMTP_FROM_NAME || "Petly",
  };
}

/** Whether enough SMTP configuration is present in the environment to send mail. */
export function isEmailConfigured(): boolean {
  const { host, user, password, fromEmail } = getSmtpConfig();
  return Boolean(host && user && password && fromEmail);
}

// Cached across invocations (module singleton) so we don't re-establish a
// transporter/connection pool on every call, mirroring the prisma client
// singleton pattern used elsewhere in this project.
let cachedTransporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!isEmailConfigured()) return null;
  if (cachedTransporter) return cachedTransporter;

  const { host, port, secure, user, password } = getSmtpConfig();
  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass: password },
  });

  return cachedTransporter;
}

/**
 * Verify the SMTP connection/credentials. Intended to be called once when
 * the application starts (see `src/instrumentation.ts`) so misconfiguration
 * is surfaced immediately in the server logs rather than on the first
 * checkout. Never throws.
 */
export async function verifySmtpConnection(): Promise<boolean> {
  const transporter = getTransporter();

  if (!transporter) {
    console.warn(
      "[email] SMTP is not configured (SMTP_HOST/SMTP_USER/SMTP_PASSWORD/SMTP_FROM_EMAIL) — outbound email is disabled."
    );
    return false;
  }

  try {
    await transporter.verify();
    console.log("[email] ✅ SMTP server connected successfully.");
    return true;
  } catch (error) {
    console.error(
      "[email] ❌ SMTP connection failed:",
      error instanceof Error ? error.message : error
    );
    return false;
  }
}

/**
 * Send a transactional email over SMTP.
 *
 * This function intentionally never throws — every caller gets back a
 * `SendEmailResult` instead, so a delivery failure can never break the
 * business flow (e.g. checkout) that triggered the email. Failures are
 * logged here for observability.
 */
export async function sendEmail(message: EmailMessage): Promise<SendEmailResult> {
  try {
    const transporter = getTransporter();

    if (!transporter) {
      const reason = "SMTP is not configured (SMTP_HOST/SMTP_USER/SMTP_PASSWORD/SMTP_FROM_EMAIL)";
      console.warn(`[email] Skipped "${message.subject}" to ${message.to}: ${reason}`);

      // In development, surface the email content in the console so the
      // feature is still testable without real SMTP credentials.
      if (process.env.NODE_ENV !== "production") {
        console.info(
          `[email:dev-preview] ---- ${message.subject} -> ${message.to} ----\n${message.text}\n[email:dev-preview] ----`
        );
      }

      return { success: false, error: reason };
    }

    const { fromEmail, fromName } = getSmtpConfig();
    const info = await transporter.sendMail({
      from: `${fromName} <${fromEmail}>`,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      replyTo: message.replyTo,
    });

    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error(`[email] Failed to send "${message.subject}" to ${message.to}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Unknown email error" };
  }
}
