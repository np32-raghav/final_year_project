/**
 * Public entry point for the email module.
 *
 * `mailer.ts` provides the low-level, reusable `sendEmail` transport.
 * `templates/layout.ts` provides the reusable HTML shell for new email
 * types. Each concrete email (order confirmation today; order cancelled,
 * refund, password reset, inventory alerts, etc. in the future) gets its
 * own `templates/<name>.ts` (subject/html/text builder) plus a thin
 * `<name>.ts` sender that validates input and calls `sendEmail` — following
 * the same pattern as `order-confirmation.ts`.
 */

export * from "./mailer";
export * from "./order-confirmation";
export * from "./templates/layout";
export * from "./templates/order-confirmation";
