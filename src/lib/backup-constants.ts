// Shared between the scheduler and the /api/backups status endpoint so the
// "next backup due" estimate always matches the scheduler's actual cadence.
// Configurable via BACKUP_INTERVAL_HOURS (§21) — defaults to the required
// 24-hour cadence when unset or invalid.
function resolveIntervalHours(): number {
  const raw = Number(process.env.BACKUP_INTERVAL_HOURS);
  return Number.isFinite(raw) && raw > 0 ? raw : 24;
}

export const BACKUP_INTERVAL_HOURS = resolveIntervalHours();
