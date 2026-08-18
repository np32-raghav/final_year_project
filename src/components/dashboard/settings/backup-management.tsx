"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
  Upload,
  FileArchive,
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

interface RestorePreview {
  application: string;
  version: number;
  backupVersion: string;
  generatedAt: string;
  counts: Record<string, number>;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function backupType(triggeredBy: string): { label: string; className: string } {
  if (triggeredBy.startsWith("scheduler")) return { label: "Automatic", className: "bg-blue-500 text-white" };
  if (triggeredBy.startsWith("upload:")) return { label: "Uploaded", className: "bg-violet-500 text-white" };
  return { label: "Manual", className: "bg-slate-500 text-white" };
}

const PREVIEW_LABELS: Record<string, string> = {
  users: "Users",
  categories: "Categories",
  products: "Products",
  productVariants: "Product Variants",
  inventoryLogs: "Inventory Records",
  suppliers: "Suppliers",
  purchases: "Purchase Orders",
  purchaseItems: "Purchase Items",
  promotions: "Promotions",
  promotionProducts: "Promotion Links",
  coupons: "Coupons",
  customers: "Customers",
  sales: "Sales",
  saleItems: "Sale Items",
  paymentTransactions: "Payments",
  settings: "Settings",
  auditLogs: "Audit Logs",
};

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
  const [restoreAck, setRestoreAck] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restorePreview, setRestorePreview] = useState<RestorePreview | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  // Restore preview (§18): loaded whenever a restore is opened, whether
  // from an existing history row or right after an upload. Never mutates
  // anything — just reads/validates the file so the administrator can see
  // exactly what they're about to replace their data with.
  async function openRestoreDialog(record: BackupRecord, preloaded?: RestorePreview) {
    setRestoreTarget(record);
    setRestoreConfirmText("");
    setRestoreAck(false);
    if (preloaded) {
      setRestorePreview(preloaded);
      return;
    }
    setRestorePreview(null);
    setIsLoadingPreview(true);
    try {
      const response = await fetch(`/api/backups/${record.id}/preview`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Failed to load preview");
      setRestorePreview(result);
    } catch (error) {
      toast.error("Could not load backup preview", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setIsLoadingPreview(false);
    }
  }

  async function handleUploadFile(file: File) {
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/backups/upload", { method: "POST", body: formData });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Upload failed");

      toast.success("Backup file validated", {
        description: "Review the details below before restoring.",
      });
      await load();
      await openRestoreDialog(result.record, result.preview);
    } catch (error) {
      toast.error("Upload failed", {
        description: error instanceof Error ? error.message : "The selected file is not a valid Petly POS backup.",
      });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRestore() {
    if (!restoreTarget || restoreConfirmText !== "RESTORE" || !restoreAck) return;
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
      setRestorePreview(null);
      setRestoreConfirmText("");
      setRestoreAck(false);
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

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Create Backup</CardTitle>
            <CardDescription>Protect your Petly POS data on demand.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Last Backup:{" "}
              {last ? format(new Date(last.startedAt), "MMM d, yyyy, hh:mm a") : "Never"}
            </p>
            <div className="flex gap-2">
              <Button onClick={handleCreateBackup} disabled={isCreating}>
                {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcw className="mr-2 h-4 w-4" />}
                Create Backup
              </Button>
              <Button
                variant="outline"
                disabled={!last || last.status !== "SUCCESS"}
                onClick={() => last && handleDownload(last)}
              >
                <Download className="mr-2 h-4 w-4" />
                Download Backup
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Restore Backup</CardTitle>
            <CardDescription>Upload an existing Petly backup file.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".gz,.json.gz"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadFile(file);
              }}
            />
            <Button
              variant="outline"
              className="w-full"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              {isUploading ? "Validating..." : "Choose Backup File"}
            </Button>
            <p className="text-xs text-muted-foreground">
              The file is validated first — you&apos;ll review what it contains before anything is restored.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Backup History</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Filename</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Size</TableHead>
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
                    const type = backupType(record.triggeredBy);
                    return (
                      <TableRow key={record.id}>
                        <TableCell className="font-mono text-xs">{record.filename}</TableCell>
                        <TableCell>
                          <Badge className={type.className}>{type.label}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge className={meta.className}>{meta.label}</Badge>
                        </TableCell>
                        <TableCell>{formatBytes(record.sizeBytes)}</TableCell>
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
                              onClick={() => openRestoreDialog(record)}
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
        onOpenChange={(open) => {
          if (open) return;
          setRestoreTarget(null);
          setRestorePreview(null);
          setRestoreConfirmText("");
          setRestoreAck(false);
        }}
      >
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Restore Backup
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-4 text-left">
                <p>
                  Restoring &quot;{restoreTarget?.filename}&quot; may replace or modify existing system data.
                </p>

                <div className="rounded-lg border p-3 space-y-2">
                  <p className="text-xs font-semibold text-foreground">Backup Information</p>
                  {isLoadingPreview ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading preview...
                    </div>
                  ) : restorePreview ? (
                    <>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Created</span>
                        <span className="text-foreground">
                          {format(new Date(restorePreview.generatedAt), "MMM d, yyyy HH:mm")}
                        </span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Version</span>
                        <span className="text-foreground">{restorePreview.backupVersion}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-2 border-t">
                        {Object.entries(restorePreview.counts)
                          .filter(([key]) => ["products", "customers", "sales", "inventoryLogs", "paymentTransactions", "users"].includes(key))
                          .map(([key, count]) => (
                            <div key={key} className="flex justify-between text-xs">
                              <span className="text-muted-foreground">{PREVIEW_LABELS[key] || key}</span>
                              <span className="font-medium text-foreground">{count.toLocaleString()}</span>
                            </div>
                          ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">Could not load preview.</p>
                  )}
                </div>

                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 space-y-2">
                  <p className="text-xs font-semibold text-destructive flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" /> WARNING
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Restoring this backup may replace or modify existing system data. Create a current backup
                    before continuing if you haven&apos;t already.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isCreating}
                    onClick={handleCreateBackup}
                  >
                    {isCreating && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                    <FileArchive className="mr-2 h-3.5 w-3.5" />
                    Create Backup First
                  </Button>
                </div>

                <label className="flex items-start gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={restoreAck}
                    onChange={(e) => setRestoreAck(e.target.checked)}
                  />
                  <span>I understand that restoring this backup may modify existing data.</span>
                </label>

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
              disabled={isRestoring || restoreConfirmText !== "RESTORE" || !restoreAck}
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
