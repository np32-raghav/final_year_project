import type { Prisma } from "@prisma/client";

/**
 * Thrown when a mutation would leave the system with zero active
 * administrators. Routes should catch this and respond 400 with `.message`.
 */
export class LastAdminError extends Error {
  constructor() {
    super("At least one active administrator account must remain in the system.");
    this.name = "LastAdminError";
  }
}

type TxClient = Prisma.TransactionClient;

/**
 * Guards against removing/deactivating/demoting the last active admin.
 *
 * Must be called from inside the same `prisma.$transaction` as the mutating
 * update/delete so the active-admin count is read consistently with the
 * write that follows it — this is enforced at the business-logic layer, not
 * just the UI, so a direct API call can't bypass it either.
 *
 * `targetIsCurrentlyActiveAdmin` should reflect the target user's state
 * *before* the mutation (i.e. role === "ADMIN" && isActive === true). If the
 * target isn't currently an active admin, the mutation can't be the one
 * removing the last one, so this is a no-op.
 */
export async function assertNotRemovingLastAdmin(
  tx: TxClient,
  targetUserId: string,
  targetIsCurrentlyActiveAdmin: boolean
): Promise<void> {
  if (!targetIsCurrentlyActiveAdmin) return;

  const otherActiveAdmins = await tx.user.count({
    where: {
      role: "ADMIN",
      isActive: true,
      NOT: { id: targetUserId },
    },
  });

  if (otherActiveAdmins === 0) {
    throw new LastAdminError();
  }
}
