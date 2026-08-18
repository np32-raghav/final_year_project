import { BackupManagement } from "@/components/dashboard/settings/backup-management";

export default function BackupsPage() {
  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Backups</h1>
        <p className="text-muted-foreground">
          Automatic 24-hour backups of all critical system data
        </p>
      </div>

      <BackupManagement />
    </div>
  );
}
