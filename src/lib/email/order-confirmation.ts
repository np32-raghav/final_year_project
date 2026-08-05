import { isValidEmail } from "@/lib/utils";
import { sendEmail, type SendEmailResult } from "./mailer";
import { buildOrderConfirmationEmail, type OrderConfirmationData } from "./templates/order-confirmation";

/**
 * Send the "Thank You for Your Purchase" confirmation email for a completed
 * sale.
 *
 * Contract for callers (e.g. the checkout API route):
 * - Never throws. Every failure mode (missing email, invalid email, SMTP
 *   failure, templating error) resolves to a `SendEmailResult` instead.
 * - Never blocks or reverses the sale that triggered it — call this only
 *   after the sale has been committed to the database.
 */
export async function sendOrderConfirmationEmail(
  data: OrderConfirmationData
): Promise<SendEmailResult> {
  const recipient = data.customerEmail?.trim();

  // No email on file for this customer — skip silently, this is expected
  // (email is optional at checkout) and must not affect billing.
  if (!recipient) {
    return { success: false, error: "No customer email provided" };
  }

  if (!isValidEmail(recipient)) {
    console.warn(
      `[email] Skipped order confirmation for ${data.receiptNumber}: invalid recipient email "${recipient}"`
    );
    return { success: false, error: "Invalid recipient email" };
  }

  try {
    console.log(`[email] Sending order confirmation for Invoice ${data.receiptNumber}`);

    const { subject, html, text } = buildOrderConfirmationEmail(data);
    const result = await sendEmail({ to: recipient, subject, html, text });

    if (result.success) {
      console.log("[email] Order confirmation sent successfully.");
    } else {
      console.error(`[email] Failed to send order confirmation: ${result.error}`);
    }

    return result;
  } catch (error) {
    // Defense in depth: a templating bug must never surface to the caller.
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(`[email] Failed to send order confirmation: ${message}`);
    return { success: false, error: message };
  }
}
