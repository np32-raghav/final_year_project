/**
 * Shared responsive HTML email shell used by every transactional email in
 * the app. Individual emails (order confirmation, order cancelled, refund,
 * password reset, inventory alerts, ...) only need to render their own
 * `bodyHtml` fragment and pass it to `renderEmailLayout` — the header,
 * outer chrome, and footer are handled once, here.
 *
 * Layout notes:
 * - Table-based markup with inlined/embedded CSS for compatibility with
 *   Outlook desktop, Gmail, and Apple Mail.
 * - Fluid width capped at 600px, with a mobile media query, so it renders
 *   well on both desktop and mobile clients.
 */

export interface EmailLayoutOptions {
  /** Hidden preheader text shown in inbox previews (e.g. "Your receipt RCP-... — total $42.00"). */
  previewText: string;
  /** Store/brand name shown in the header when no logo is available. */
  storeName: string;
  /** Optional absolute URL to the store logo image. Falls back to a text/emoji brand mark. */
  storeLogoUrl?: string | null;
  /** Main body content, already rendered as an HTML fragment. */
  bodyHtml: string;
}

/** Escape user-supplied text before interpolating it into HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Format a monetary amount using the store's currency symbol, e.g. "$12.50". */
export function formatMoney(amount: number, symbol: string): string {
  return `${symbol}${amount.toFixed(2)}`;
}

export function renderEmailLayout({
  previewText,
  storeName,
  storeLogoUrl,
  bodyHtml,
}: EmailLayoutOptions): string {
  const safeStoreName = escapeHtml(storeName);
  const year = new Date().getFullYear();

  const headerContent = storeLogoUrl
    ? `<img src="${escapeHtml(storeLogoUrl)}" alt="${safeStoreName}" style="max-height:44px; display:block; margin:0 auto;" />`
    : `<span style="color:#ffffff; font-size:22px; font-weight:700; letter-spacing:0.02em;">&#128062; ${safeStoreName}</span>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <title>${safeStoreName}</title>
    <!--[if mso]>
    <style type="text/css">table {border-collapse: collapse;}</style>
    <![endif]-->
    <style>
      body, table, td, a { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
      body { margin: 0; padding: 0; background-color: #f4f4f7; -webkit-text-size-adjust: 100%; }
      img { border: 0; line-height: 100%; outline: none; text-decoration: none; }
      table { border-spacing: 0; }
      .email-wrapper { width: 100%; background-color: #f4f4f7; padding: 24px 0; }
      .email-content { width: 100%; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; }
      .email-header { background-color: #0f172a; padding: 24px; text-align: center; }
      .email-body { padding: 32px 24px; color: #1f2937; font-size: 15px; line-height: 1.6; }
      .email-footer { padding: 20px 24px; text-align: center; font-size: 12px; color: #9ca3af; background: #f9fafb; }
      h1 { font-size: 20px; margin: 0 0 12px; color: #111827; }
      .items-table { width: 100%; border-collapse: collapse; margin: 16px 0; }
      .items-table th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #6b7280; border-bottom: 2px solid #e5e7eb; padding: 8px 6px; }
      .items-table td { padding: 10px 6px; border-bottom: 1px solid #f1f5f9; font-size: 13px; color: #1f2937; vertical-align: top; }
      .summary-table { width: 100%; border-collapse: collapse; }
      .summary-table td { padding: 5px 6px; font-size: 14px; }
      .text-right { text-align: right; }
      .muted { color: #6b7280; }
      .badge { display: inline-block; padding: 3px 10px; border-radius: 9999px; font-size: 12px; font-weight: 600; }
      .badge-promo { background: #ecfdf5; color: #047857; }
      .badge-coupon { background: #eff6ff; color: #1d4ed8; }
      @media only screen and (max-width: 600px) {
        .email-content { border-radius: 0 !important; }
        .email-body { padding: 24px 16px !important; }
        .items-table th, .items-table td { padding: 8px 4px !important; font-size: 12px !important; }
      }
    </style>
  </head>
  <body>
    <span style="display:none; font-size:1px; color:#f4f4f7; line-height:1px; max-height:0; max-width:0; opacity:0; overflow:hidden;">
      ${escapeHtml(previewText)}
    </span>
    <div class="email-wrapper">
      <table role="presentation" width="100%">
        <tr>
          <td>
            <table role="presentation" class="email-content" align="center">
              <tr>
                <td class="email-header">${headerContent}</td>
              </tr>
              <tr>
                <td class="email-body">${bodyHtml}</td>
              </tr>
              <tr>
                <td class="email-footer">
                  This is an automated message from ${safeStoreName}. Please do not reply to this email.
                  <br />
                  &copy; ${year} ${safeStoreName}. All rights reserved.
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
  </body>
</html>`;
}
