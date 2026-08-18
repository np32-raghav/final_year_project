"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DatabaseBackup,
  Download,
  Trash2,
  RefreshCcw,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

interface BackupRecord {
  id: string;
  filename: string;
  status: "IN_PROGRESS" | "SUCCESS" | "FAILED";
  sizeBytes: number | null;
  triggeredBy: string;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
}

interface BackupsResponse {
  records: BackupRecord[];
  retentionCount: number;
  lastBackup: BackupRecord | null;
  nextScheduledAt: string | null;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const statusMeta: Record<BackupRecord["status"], { label: string; icon: typeof CheckCircle2; className: string }> = {
  SUCCESS: { label: "Success", icon: CheckCircle2, className: "bg-emerald-500 text-white" },
  FAILED: { label: "Failed", icon: XCircle, className: "bg-destructive text-destructive-foreground" },
  IN_PROGRESS: { label: "In Progress", icon: Clock, className: "bg-blue-500 text-white" },
};

export function BackupManagement() {
  const [data, setData] = useState<BackupsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BackupRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState("");
  const [isRestoring, setIsRestoring] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/backups");
      if (!response.ok) throw new Error("Failed to load backups");
      setData(await response.json());
    } catch {
      toast.error("Could not load backup history");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/backups")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed to load backups"))))
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch(() => {
        if (!cancelled) toast.error("Could not load backup history");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreateBackup() {
    setIsCreating(true);
    try {
      const response = await fetch("/api/backups/run", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Backup failed");
      toast.success("Backup created", { description: result.record?.filename });
      await load();
    } catch (error) {
      toast.error("Backup failed", {
        description: error instanceof Error ? error.message : "Could not create backup",
      });
    } finally {
      setIsCreating(false);
    }
  }

  async function handleDownload(record: BackupRecord) {
    try {
      const response = await fetch(`/api/backups/${record.id}/download`);
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = record.filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Could not download backup");
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/backups/${deleteTarget.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Delete failed");
      toast.success("Backup deleted");
      await load();
    } catch {
      toast.error("Could not delete backup");
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  }

  async function handleRestore() {
    if (!restoreTarget || restoreConfirmText !== "RESTORE") return;
    setIsRestoring(true);
    try {
      const response = await fetch(`/api/backups/${restoreTarget.id}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "RESTORE" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Restore failed");
      toast.success("Restore completed", {
        description: "The system data has been restored from this backup.",
      });
    } catch (error) {
      toast.error("Restore failed", {
        description: error instanceof Error ? error.message : "Could not restore this backup",
      });
    } finally {
      setIsRestoring(false);
      setRestoreTarget(null);
      setRestoreConfirmText("");
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const last = data?.lastBackup ?? null;
  const lastMeta = last ? statusMeta[last.status] : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Last Backup</CardTitle>
            <DatabaseBackup className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            {last ? (
              <>
                <div className="flex items-center gap-2">
                  {lastMeta && <Badge className={lastMeta.className}>{lastMeta.label}</Badge>}
                </div>
                <p className="text-sm text-muted-foreground mt-2">
                  {formatDistanceToNow(new Date(last.startedAt), { addSuffix: true })}
                </p>
                {last.status === "FAILED" && last.errorMessage && (
                  <p className="text-xs text-destructive mt-1 flex items-start gap-1">
                    <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                    Reason: {last.errorMessage}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">No backups yet</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Next Scheduled</CardTitle>
            <Clock className="h-5 w-5 text-blue-600" />
          </CardHeader>
          <CardContent>
            <p className="text-sm">
              {data?.nextScheduledAt
                ? format(new Date(data.nextScheduledAt), "MMM d, yyyy HH:mm")
                : "Runs ~24h after the first backup"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Automatic backups run every 24 hours while the server is running
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Retention</CardTitle>
            <DatabaseBackup className="h-5 w-5 text-violet-600" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{data?.retentionCount ?? 7}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Most recent successful backups kept (set BACKUP_RETENTION_COUNT to change)
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end">
        <Button onClick={handleCreateBackup} disabled={isCreating}>
          {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcw className="mr-2 h-4 w-4" />}
          Create Backup Now
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Backup History</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Filename</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Triggered By</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!data || data.records.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12">
                      <DatabaseBackup className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
                      <p className="text-muted-foreground">No backups yet</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  data.records.map((record) => {
                    const meta = statusMeta[record.status];
                    return (
                      <TableRow key={record.id}>
                        <TableCell className="font-mono text-xs">{record.filename}</TableCell>
                        <TableCell>
                          <Badge className={meta.className}>{meta.label}</Badge>
                        </TableCell>
                        <TableCell>{formatBytes(record.sizeBytes)}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{record.triggeredBy}</TableCell>
                        <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                          {format(new Date(record.startedAt), "MMM d, yyyy HH:mm")}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={record.status !== "SUCCESS"}
                              onClick={() => handleDownload(record)}
                              title="Download"
                            >
                              <Download className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={record.status !== "SUCCESS"}
                              onClick={() => setRestoreTarget(record)}
                              title="Restore"
                            >
                              <RefreshCcw className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteTarget(record)}
                              title="Delete"
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete backup?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete &quot;{deleteTarget?.filename}&quot; and its record. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!restoreTarget}
        onOpenChange={() => {
          setRestoreTarget(null);
          setRestoreConfirmText("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Restore from backup?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  This will <strong>replace all current data</strong> (products, sales, purchases, customers, and
                  more) with the contents of &quot;{restoreTarget?.filename}&quot;. This action cannot be undone.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="restore-confirm">
                    Type <strong>RESTORE</strong> to confirm
                  </Label>
                  <Input
                    id="restore-confirm"
                    value={restoreConfirmText}
                    onChange={(e) => setRestoreConfirmText(e.target.value)}
                    placeholder="RESTORE"
                  />
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRestore}
              disabled={isRestoring || restoreConfirmText !== "RESTORE"}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isRestoring ? "Restoring..." : "Confirm Restore"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
