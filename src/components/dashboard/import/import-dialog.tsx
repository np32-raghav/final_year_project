"use client";

import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Download, Upload, Loader2, CheckCircle2, XCircle, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";

export interface ImportRow {
  row: number;
  data: Record<string, unknown> | null;
  raw: Record<string, string>;
  errors: string[];
}

interface ValidateResponse {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  rows: ImportRow[];
}

interface ConfirmResponse {
  imported: number;
  failed: number;
  errors: { row: number; message: string }[];
}

interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityLabel: string; // e.g. "Products"
  templateUrl: string;
  templateFilename: string;
  validateUrl: string;
  confirmUrl: string;
  /** Columns shown in the preview table, pulled from row.raw. */
  previewColumns: { key: string; label: string }[];
  onImported: () => void;
}

type Step = "upload" | "preview" | "result";

export function ImportDialog({
  open,
  onOpenChange,
  entityLabel,
  templateUrl,
  templateFilename,
  validateUrl,
  confirmUrl,
  previewColumns,
  onImported,
}: ImportDialogProps) {
  const [step, setStep] = useState<Step>("upload");
  const [isDownloading, setIsDownloading] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [validation, setValidation] = useState<ValidateResponse | null>(null);
  const [result, setResult] = useState<ConfirmResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function reset() {
    setStep("upload");
    setValidation(null);
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleClose() {
    reset();
    onOpenChange(false);
  }

  async function handleDownloadTemplate() {
    setIsDownloading(true);
    try {
      const response = await fetch(templateUrl);
      if (!response.ok) throw new Error("Failed to download template");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = templateFilename;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Could not download the template");
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleFileSelected(file: File) {
    setIsValidating(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(validateUrl, { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Validation failed");
      setValidation(data);
      setStep("preview");
    } catch (error) {
      toast.error("Validation failed", {
        description: error instanceof Error ? error.message : "Could not validate the file",
      });
    } finally {
      setIsValidating(false);
    }
  }

  async function handleConfirmImport() {
    if (!validation) return;
    const validRows = validation.rows.filter((r) => r.errors.length === 0 && r.data);
    if (validRows.length === 0) {
      toast.error("No valid rows to import");
      return;
    }

    setIsImporting(true);
    try {
      const response = await fetch(confirmUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: validRows.map((r) => ({ ...r.data, row: r.row })) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Import failed");
      setResult(data);
      setStep("result");
      onImported();
    } catch (error) {
      toast.error("Import failed", {
        description: error instanceof Error ? error.message : "Could not import the file",
      });
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(o) : handleClose())}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import {entityLabel} from Excel</DialogTitle>
          <DialogDescription>
            Download the template, fill it in, then upload it here for validation before importing.
          </DialogDescription>
        </DialogHeader>

        {step === "upload" && (
          <div className="space-y-4">
            <div className="rounded-lg border border-dashed p-6 text-center space-y-3">
              <FileSpreadsheet className="h-10 w-10 mx-auto text-muted-foreground" />
              <div>
                <p className="font-medium">1. Download the template</p>
                <p className="text-sm text-muted-foreground">
                  Use this exact format so your file matches the {entityLabel.toLowerCase()} database structure
                </p>
              </div>
              <Button variant="outline" onClick={handleDownloadTemplate} disabled={isDownloading}>
                {isDownloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Download {entityLabel} Import Template
              </Button>
            </div>

            <div className="rounded-lg border border-dashed p-6 text-center space-y-3">
              <Upload className="h-10 w-10 mx-auto text-muted-foreground" />
              <div>
                <p className="font-medium">2. Upload your filled-in file</p>
                <p className="text-sm text-muted-foreground">.xlsx files only, up to 5MB</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileSelected(file);
                }}
              />
              <Button onClick={() => fileInputRef.current?.click()} disabled={isValidating}>
                {isValidating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                {isValidating ? "Validating..." : "Choose File"}
              </Button>
            </div>
          </div>
        )}

        {step === "preview" && validation && (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-3">
              <div className="rounded-lg border p-3 text-center">
                <p className="text-2xl font-bold">{validation.totalRows}</p>
                <p className="text-xs text-muted-foreground">Total Rows</p>
              </div>
              <div className="rounded-lg border p-3 text-center border-emerald-500/30 bg-emerald-500/5">
                <p className="text-2xl font-bold text-emerald-600">{validation.validRows}</p>
                <p className="text-xs text-muted-foreground">Valid Rows</p>
              </div>
              <div className="rounded-lg border p-3 text-center border-destructive/30 bg-destructive/5">
                <p className="text-2xl font-bold text-destructive">{validation.invalidRows}</p>
                <p className="text-xs text-muted-foreground">Invalid Rows</p>
              </div>
              <div className="rounded-lg border p-3 text-center border-amber-500/30 bg-amber-500/5">
                <p className="text-2xl font-bold text-amber-600">{validation.duplicateRows}</p>
                <p className="text-xs text-muted-foreground">Duplicates</p>
              </div>
            </div>

            <div className="rounded-lg border max-h-[320px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[60px]">Row</TableHead>
                    {previewColumns.map((c) => (
                      <TableHead key={c.key}>{c.label}</TableHead>
                    ))}
                    <TableHead>Status / Errors</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {validation.rows.map((r) => (
                    <TableRow key={r.row} className={r.errors.length > 0 ? "bg-destructive/5" : ""}>
                      <TableCell>{r.row}</TableCell>
                      {previewColumns.map((c) => (
                        <TableCell key={c.key} className="max-w-[160px] truncate text-sm">
                          {r.raw[c.key] || "-"}
                        </TableCell>
                      ))}
                      <TableCell>
                        {r.errors.length === 0 ? (
                          <Badge variant="secondary" className="bg-emerald-500 text-white">
                            <CheckCircle2 className="h-3 w-3 mr-1" /> Valid
                          </Badge>
                        ) : (
                          <div className="space-y-1">
                            {r.errors.map((e, i) => (
                              <p key={i} className="text-xs text-destructive flex items-start gap-1">
                                <XCircle className="h-3 w-3 mt-0.5 shrink-0" />
                                {e}
                              </p>
                            ))}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {step === "result" && result && (
          <div className="space-y-4 text-center py-6">
            <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-8 w-8 text-primary" />
            </div>
            <div>
              <p className="text-lg font-semibold">Import complete</p>
              <p className="text-muted-foreground">
                Successfully Imported: <span className="font-medium text-emerald-600">{result.imported}</span>
                {" · "}
                Failed: <span className="font-medium text-destructive">{result.failed}</span>
              </p>
            </div>
            {result.errors.length > 0 && (
              <div className="rounded-lg border max-h-[200px] overflow-y-auto text-left p-3 space-y-1">
                {result.errors.map((e, i) => (
                  <p key={i} className="text-xs text-destructive">
                    Row {e.row}: {e.message}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {step === "preview" && (
            <>
              <Button variant="outline" onClick={reset} disabled={isImporting}>
                Start Over
              </Button>
              <Button
                onClick={handleConfirmImport}
                disabled={isImporting || validation?.validRows === 0}
              >
                {isImporting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Confirm Import ({validation?.validRows ?? 0})
              </Button>
            </>
          )}
          {step === "result" && <Button onClick={handleClose}>Done</Button>}
          {step === "upload" && (
            <Button variant="outline" onClick={handleClose}>
              Cancel
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
