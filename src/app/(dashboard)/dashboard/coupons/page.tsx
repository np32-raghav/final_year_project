"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { serialize } from "@/lib/utils";
import { CouponsHeader } from "@/components/dashboard/coupons/coupons-header";
import { CouponsGrid } from "@/components/dashboard/coupons/coupons-grid";
import { CouponDialog } from "@/components/dashboard/coupons/coupon-dialog";
import { toast } from "sonner";
import type { Coupon } from "@prisma/client";

async function getCoupons() {
  const response = await fetch("/api/coupons");
  if (!response.ok) {
    throw new Error("Failed to load coupons");
  }
  return serialize(await response.json());
}

export default function CouponsPage() {
  const [coupons, setCoupons] = useState<(Coupon & { _count?: { sales: number } })[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const loadCoupons = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await getCoupons();
      setCoupons(data);
    } catch (error) {
      toast.error("Failed to load coupons", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCoupons();
  }, [loadCoupons]);

  const handleEdit = (coupon: Coupon) => {
    setEditingCoupon(coupon);
    setDialogOpen(true);
  };

  const handleDelete = async (coupon: Coupon) => {
    try {
      const response = await fetch(`/api/coupons/${coupon.id}`, { method: "DELETE" });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to delete coupon");
      }
      toast.success("Coupon deleted");
      void loadCoupons();
    } catch (error) {
      toast.error("Delete failed", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <CouponsHeader onSaved={() => { setDialogOpen(false); void loadCoupons(); }} />
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-6 w-24" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-24 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <CouponsGrid initialCoupons={coupons} onEdit={handleEdit} onDelete={handleDelete} />
      )}
      <CouponDialog open={dialogOpen} onOpenChange={setDialogOpen} coupon={editingCoupon} onSaved={() => { setDialogOpen(false); void loadCoupons(); }} />
    </div>
  );
}
