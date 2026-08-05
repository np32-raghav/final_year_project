"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Ticket } from "lucide-react";
import { CouponDialog } from "./coupon-dialog";
import type { Coupon } from "@prisma/client";

interface CouponsHeaderProps {
  onSaved: () => void;
}

export function CouponsHeader({ onSaved }: CouponsHeaderProps) {
  const [open, setOpen] = useState(false);
  const [coupon, setCoupon] = useState<Coupon | null>(null);

  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Coupons</h1>
          <p className="text-muted-foreground">Manage discount codes</p>
        </div>
        <Button onClick={() => { setCoupon(null); setOpen(true); }}>
          <Ticket className="mr-2 h-4 w-4" />
          New Coupon
        </Button>
      </div>
      <CouponDialog open={open} onOpenChange={setOpen} coupon={coupon} onSaved={onSaved} />
    </>
  );
}
