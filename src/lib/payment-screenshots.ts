import path from "path";

// Payment screenshots may contain sensitive payment details, so — like
// backups (see lib/backup.ts) — they're stored outside `public/`, which
// means Next.js can never serve them directly as a static file no matter
// what URL is guessed. The only way to read one is the authenticated
// /api/payments/[id]/screenshot route below.
export const PAYMENT_SCREENSHOTS_DIR = path.join(process.cwd(), "uploads", "payments");

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export function contentTypeForFilename(filename: string): string | null {
  return CONTENT_TYPE_BY_EXTENSION[path.extname(filename).toLowerCase()] ?? null;
}

/**
 * Resolves a stored `screenshotUrl` (e.g. "/uploads/payments/171234-abcd.png",
 * whatever shape it happens to have — old records, new records, or a bare
 * filename) down to a safe, absolute path strictly inside
 * PAYMENT_SCREENSHOTS_DIR, or null if it can't be resolved safely.
 *
 * The stored value is never trusted as a literal filesystem path — only
 * `path.basename()` of it is used, which strips any directory component
 * (including `../` traversal segments), and the final resolved path is
 * double-checked to still be inside PAYMENT_SCREENSHOTS_DIR before it's
 * returned. This is the only function that turns a DB value into a real
 * file path — every caller must go through it.
 */
export function resolveScreenshotPath(screenshotUrl: string): string | null {
  const filename = path.basename(screenshotUrl);
  // Defense in depth beyond basename() alone — reject anything that isn't a
  // plain "<safe-chars>.<ext>" name shaped like what /api/upload generates.
  if (!/^[A-Za-z0-9._-]+$/.test(filename) || filename === "." || filename === "..") {
    return null;
  }

  const resolvedDir = path.resolve(PAYMENT_SCREENSHOTS_DIR);
  const resolvedPath = path.resolve(resolvedDir, filename);
  if (!resolvedPath.startsWith(resolvedDir + path.sep)) {
    return null;
  }

  return resolvedPath;
}
