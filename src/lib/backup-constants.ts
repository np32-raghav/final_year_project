// Shared between the scheduler and the /api/backups status endpoint so the
// "next backup due" estimate always matches the scheduler's actual cadence.
export const BACKUP_INTERVAL_HOURS = 24;
