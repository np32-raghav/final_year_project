// Shared role-authorization constants/helpers, used consistently across API
// routes and page-level guards. CASHIER is deliberately never included here
// — cashiers get POS + their own transactions only; everything "management"
// (inventory, purchasing, reports, users, settings, backups) requires
// ADMIN or MANAGER. See middleware.ts for the route-level enforcement and
// each API route for the corresponding backend enforcement.
export const MANAGEMENT_ROLES = ["ADMIN", "MANAGER"] as const;

export function isManagementRole(role: string | null | undefined): boolean {
  return !!role && (MANAGEMENT_ROLES as readonly string[]).includes(role);
}
