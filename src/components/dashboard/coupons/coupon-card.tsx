"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { format } from "date-fns";
import { Calendar, Copy, DollarSign, Pencil, Percent, Trash2, Ticket } from "lucide-react";
import { toast } from "sonner";
import { CurrencyAmount } from "@/lib/currency";
import type { Coupon } from "@prisma/client";

interface CouponCardProps {
  coupon: Coupon & { _count?: { sales: number } };
  onEdit: (coupon: Coupon) => void;
  onDelete: (coupon: Coupon) => void;
}

export function CouponCard({ coupon, onEdit, onDelete }: CouponCardProps) {
  const [copied, setCopied] = useState(false);
  const now = new Date();
  const isActive = coupon.isActive && coupon.startDate <= now && coupon.endDate >= now && (!coupon.maxUses || coupon.usedCount < coupon.maxUses);
  const isExpired = coupon.endDate < now;
  const isExhausted = !!coupon.maxUses && coupon.usedCount >= coupon.maxUses;
  const usagePercent = coupon.maxUses ? (coupon.usedCount / coupon.maxUses) * 100 : 0;

  const copyCode = async () => {
    await navigator.clipboard.writeText(coupon.code);
    setCopied(true);
    toast.success("Coupon code copied");
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Card className={!isActive ? "opacity-70" : ""}>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <code className="rounded bg-primary/10 px-2 py-1 font-mono font-bold text-primary">{coupon.code}</code>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={copyCode}>
                <Copy className="h-3 w-3" />
              </Button>
            </div>
            {coupon.description && <p className="mt-1 text-xs text-muted-foreground">{coupon.description}</p>}
          </div>
          <Badge variant={isActive ? "default" : isExpired || isExhausted ? "destructive" : "secondary"}>
            {isActive ? "Active" : isExhausted ? "Exhausted" : isExpired ? "Expired" : "Inactive"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-center rounded-lg bg-muted/50 p-4">
          {coupon.discountType === "PERCENTAGE" ? <Percent className="mr-2 h-6 w-6 text-primary" /> : <DollarSign className="mr-2 h-6 w-6 text-emerald-600" />}
          <span className="text-3xl font-bold">{coupon.discountType === "PERCENTAGE" ? `${Number(coupon.discountValue)}%` : <CurrencyAmount amount={Number(coupon.discountValue)} />}</span>
        </div>

        <div className="space-y-2 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4" />
            <span>{format(coupon.startDate, "MMM dd")} - {format(coupon.endDate, "MMM dd, yyyy")}</span>
          </div>
          {coupon.minPurchase ? <p>Minimum purchase: <CurrencyAmount amount={Number(coupon.minPurchase)} /></p> : null}
          {coupon.maxDiscount ? <p>Maximum discount: <CurrencyAmount amount={Number(coupon.maxDiscount)} /></p> : null}
        </div>

        {coupon.maxUses ? (
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-muted-foreground">Uses</span>
              <span>{coupon.usedCount} / {coupon.maxUses}</span>
            </div>
            <Progress value={usagePercent} className="h-2" />
          </div>
        ) : null}

        <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
          <span>{coupon._count?.sales ?? 0} sales with this coupon</span>
          <div className="flex gap-2">
            <Button variant="ghost" size="icon" onClick={() => onEdit(coupon)}><Pencil className="h-4 w-4" /></Button>
            <Button variant="ghost" size="icon" onClick={() => onDelete(coupon)}><Trash2 className="h-4 w-4" /></Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
