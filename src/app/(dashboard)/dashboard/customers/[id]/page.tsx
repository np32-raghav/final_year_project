import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { CustomerDetail } from "@/components/dashboard/customers/customer-detail";
import { serialize } from "@/lib/utils";

// Purchase stats are derived from `sales` here too (see the list page) —
// never stored/duplicated on Customer itself.
async function getCustomer(id: string) {
  return prisma.customer.findUnique({
    where: { id },
    include: {
      sales: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          receiptNumber: true,
          total: true,
          status: true,
          paymentMethod: true,
          createdAt: true,
        },
      },
    },
  });
}

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const customer = await getCustomer(id);

  if (!customer) {
    notFound();
  }

  const totalPurchases = customer.sales.length;
  const totalSpent = customer.sales.reduce((sum, s) => sum + Number(s.total), 0);
  const lastPurchaseDate = customer.sales[0]?.createdAt ?? null; // already ordered desc

  return (
    <CustomerDetail
      customer={serialize({ ...customer, totalPurchases, totalSpent, lastPurchaseDate })}
    />
  );
}
