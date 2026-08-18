"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Loader2, Plus, Minus, Equal } from "lucide-react";
import { toast } from "sonner";
import { adjustmentReasons } from "@/lib/inventory-shared";

interface AdjustStockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: { id: string; name: string; sku: string; stockQuantity: number };
  onAdjusted: () => void;
}

type Mode = "ADD" | "REMOVE" | "SET";

export function AdjustStockDialog({ open, onOpenChange, product, onAdjusted }: AdjustStockDialogProps) {
  const [mode, setMode] = useState<Mode>("ADD");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState<string>("");
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedValue = Number(value);
  const isValidValue = Number.isFinite(parsedValue) && parsedValue >= 0 && Number.isInteger(parsedValue);
  const projectedStock =
    mode === "ADD"
      ? product.stockQuantity + (isValidValue ? parsedValue : 0)
      : mode === "REMOVE"
      ? product.stockQuantity - (isValidValue ? parsedValue : 0)
      : isValidValue
      ? parsedValue
      : product.stockQuantity;

  async function handleSubmit() {
    if (!isValidValue) {
      toast.error("Enter a valid non-negative whole number");
      return;
    }
    if (!reason) {
      toast.error("Please select a reason");
      return;
    }
    if (reason === "Other" && !note.trim()) {
      toast.error("Please describe the reason for \"Other\"");
      return;
    }
    if (projectedStock < 0) {
      toast.error("This would result in negative stock");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          mode,
          value: parsedValue,
          reason,
          note: note.trim() || undefined,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to adjust stock");
      }

      toast.success("Stock updated", {
        description: `${product.name} is now at ${projectedStock} units`,
      });
      onAdjusted();
    } catch (error) {
      toast.error("Error", {
        description: error instanceof Error ? error.message : "Could not adjust stock",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust Stock</DialogTitle>
          <DialogDescription>
            {product.name} &middot; <code className="text-xs bg-muted px-1 py-0.5 rounded">{product.sku}</code> &middot; currently {product.stockQuantity} units
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <RadioGroup value={mode} onValueChange={(v) => setMode(v as Mode)} className="grid grid-cols-3 gap-3">
            <div>
              <RadioGroupItem value="ADD" id="mode-add" className="peer sr-only" />
              <Label
                htmlFor="mode-add"
                className="flex flex-col items-center justify-center rounded-lg border-2 border-muted bg-popover p-3 hover:bg-accent cursor-pointer peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary"
              >
                <Plus className="h-5 w-5 mb-1" />
                <span className="text-sm font-medium">Add</span>
              </Label>
            </div>
            <div>
              <RadioGroupItem value="REMOVE" id="mode-remove" className="peer sr-only" />
              <Label
                htmlFor="mode-remove"
                className="flex flex-col items-center justify-center rounded-lg border-2 border-muted bg-popover p-3 hover:bg-accent cursor-pointer peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary"
              >
                <Minus className="h-5 w-5 mb-1" />
                <span className="text-sm font-medium">Remove</span>
              </Label>
            </div>
            <div>
              <RadioGroupItem value="SET" id="mode-set" className="peer sr-only" />
              <Label
                htmlFor="mode-set"
                className="flex flex-col items-center justify-center rounded-lg border-2 border-muted bg-popover p-3 hover:bg-accent cursor-pointer peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary"
              >
                <Equal className="h-5 w-5 mb-1" />
                <span className="text-sm font-medium">Set to</span>
              </Label>
            </div>
          </RadioGroup>

          <div className="space-y-2">
            <Label>{mode === "SET" ? "New quantity" : "Quantity"}</Label>
            <Input
              type="number"
              min={0}
              step={1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="0"
            />
            {isValidValue && (
              <p className="text-xs text-muted-foreground">
                New stock will be: <span className={projectedStock < 0 ? "text-destructive font-medium" : "font-medium"}>{projectedStock}</span> units
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Reason</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger>
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {adjustmentReasons.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {(reason === "Other" || note) && (
            <div className="space-y-2">
              <Label>Note {reason === "Other" && <span className="text-destructive">*</span>}</Label>
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add details about this adjustment..."
                rows={3}
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Adjustment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
