import { Suspense } from "react";
import prisma from "@/lib/prisma";
import { CustomersTable } from "@/components/dashboard/customers/customers-table";
import { CustomersHeader } from "@/components/dashboard/customers/customers-header";
import { Skeleton } from "@/components/ui/skeleton";

// Purchase stats are derived from `sales` on every read rather than stored
// on Customer, so they can never drift out of sync with the actual sales
// history (see the Customer model comment in schema.prisma).
async function getCustomers() {
  const customers = await prisma.customer.findMany({
    include: {
      sales: { select: { total: true, createdAt: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return customers.map((c) => {
    const { sales, ...rest } = c;
    const totalPurchases = sales.length;
    const totalSpent = sales.reduce((sum, s) => sum + Number(s.total), 0);
    const lastPurchaseDate = sales.reduce<Date | null>(
      (latest, s) => (!latest || s.createdAt > latest ? s.createdAt : latest),
      null
    );
    return { ...rest, totalPurchases, totalSpent, lastPurchaseDate };
  });
}

async function CustomersList() {
  const customers = await getCustomers();
  return <CustomersTable customers={customers} />;
}

export default function CustomersPage() {
  return (
    <div className="space-y-6 animate-fade-in">
      <CustomersHeader />

      <Suspense fallback={<Skeleton className="h-[600px] w-full rounded-lg" />}>
        <CustomersList />
      </Suspense>
    </div>
  );
}
