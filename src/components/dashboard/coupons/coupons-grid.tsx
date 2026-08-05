"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Ticket } from "lucide-react";
import { CouponCard } from "./coupon-card";
import type { Coupon } from "@prisma/client";

interface CouponsGridProps {
  initialCoupons: (Coupon & { _count?: { sales: number } })[];
  onEdit: (coupon: Coupon) => void;
  onDelete: (coupon: Coupon) => void;
}

export function CouponsGrid({ initialCoupons, onEdit, onDelete }: CouponsGridProps) {
  const [coupons, setCoupons] = useState(initialCoupons);

  useEffect(() => {
    setCoupons(initialCoupons);
  }, [initialCoupons]);

  if (coupons.length === 0) {
    return (
      <Card className="col-span-full">
        <CardContent className="flex flex-col items-center justify-center py-12">
          <Ticket className="mb-4 h-16 w-16 text-muted-foreground/30" />
          <h3 className="mb-2 text-xl font-semibold">No coupons</h3>
          <p className="text-muted-foreground">No coupons created yet</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {coupons.map((coupon) => (
        <CouponCard key={coupon.id} coupon={coupon} onEdit={onEdit} onDelete={onDelete} />
      ))}
    </div>
  );
}
