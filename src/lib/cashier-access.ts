// Shared between src/proxy.ts (route-level redirect, runs before any page
// renders) and src/app/(dashboard)/layout.tsx (a second, independent
// server-side check inside the actual render pipeline) — deliberately two
// separate enforcement mechanisms agreeing on the same allowlist, so a gap
// in one doesn't silently become a bypass.
export const CASHIER_ALLOWED_DASHBOARD_PATHS = ["/dashboard/profile"];

export function isCashierAllowedPath(pathname: string): boolean {
  return CASHIER_ALLOWED_DASHBOARD_PATHS.some(
    (allowed) => pathname === allowed || pathname.startsWith(`${allowed}/`)
  );
}
