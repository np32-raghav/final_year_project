"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { toast } from "sonner";
import { CustomerDialog } from "./customer-dialog";

export function CustomersHeader() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmBackfill, setConfirmBackfill] = useState(false);
  const [isBackfilling, setIsBackfilling] = useState(false);

  // §9: links pre-existing sales (that only ever stored a free-text
  // customer name/phone) to a real Customer record, matched by phone.
  // Never deletes or resets anything — purely additive, and safe to run
  // more than once.
  async function handleBackfill() {
    setIsBackfilling(true);
    try {
      const response = await fetch("/api/customers/backfill", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Backfill failed");

      toast.success("Historical sales imported", {
        description: `${result.customersCreated} new customer(s) created, ${result.customersMatched} matched, ${result.salesLinked} sale(s) linked${
          result.salesSkipped > 0 ? ` (${result.salesSkipped} skipped — no reliable phone number)` : ""
        }.`,
      });
      router.refresh();
    } catch (error) {
      toast.error("Import failed", {
        description: error instanceof Error ? error.message : "Could not import historical sales",
      });
    } finally {
      setIsBackfilling(false);
      setConfirmBackfill(false);
    }
  }

  return (
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Customers</h1>
        <p className="text-muted-foreground">
          Manage your customers and their purchase history
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" onClick={() => setConfirmBackfill(true)}>
          <History className="mr-2 h-4 w-4" />
          Import from Sales History
        </Button>
        <Button onClick={() => setOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Add Customer
        </Button>
      </div>

      <CustomerDialog open={open} onOpenChange={setOpen} />

      <AlertDialog open={confirmBackfill} onOpenChange={setConfirmBackfill}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Import customers from sales history?</AlertDialogTitle>
            <AlertDialogDescription>
              This creates customer records from past sales that only stored a name/phone number, and links
              matching sales to them. Existing customers and sales are never deleted or modified beyond adding
              this link — sales without a usable phone number are left untouched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBackfilling}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleBackfill} disabled={isBackfilling}>
              {isBackfilling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Import
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
