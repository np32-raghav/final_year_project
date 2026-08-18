"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { CustomerDialog } from "./customer-dialog";
import {
  MoreHorizontal,
  Pencil,
  Trash2,
  Search,
  Users,
  Mail,
  Phone,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { useCurrency } from "@/lib/currency";
import type { Customer } from "@prisma/client";

type CustomerWithStats = Customer & {
  totalPurchases: number;
  totalSpent: number;
  lastPurchaseDate: Date | null;
};

interface CustomersTableProps {
  customers: CustomerWithStats[];
}

type SortKey = "name" | "totalPurchases" | "totalSpent" | "lastPurchaseDate";

export function CustomersTable({ customers }: CustomersTableProps) {
  const router = useRouter();
  const { format: formatCurrency } = useCurrency();
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [editCustomer, setEditCustomer] = useState<Customer | null>(null);
  const [deleteCustomer, setDeleteCustomer] = useState<CustomerWithStats | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const filteredCustomers = useMemo(() => {
    const filtered = customers.filter(
      (customer) =>
        customer.name.toLowerCase().includes(search.toLowerCase()) ||
        customer.phone?.toLowerCase().includes(search.toLowerCase()) ||
        customer.email?.toLowerCase().includes(search.toLowerCase())
    );

    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "totalPurchases":
          return b.totalPurchases - a.totalPurchases;
        case "totalSpent":
          return b.totalSpent - a.totalSpent;
        case "lastPurchaseDate":
          return (b.lastPurchaseDate?.getTime() ?? 0) - (a.lastPurchaseDate?.getTime() ?? 0);
        default:
          return a.name.localeCompare(b.name);
      }
    });
  }, [customers, search, sortKey]);

  async function handleDelete() {
    if (!deleteCustomer) return;
    setIsDeleting(true);

    try {
      const response = await fetch(`/api/customers/${deleteCustomer.id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message);
      }

      const result = await response.json();
      toast.success(result.message.includes("deactivated") ? "Customer deactivated" : "Customer deleted", {
        description: `${deleteCustomer.name} has been removed`,
      });
      router.refresh();
    } catch (error) {
      toast.error("Error", {
        description: error instanceof Error ? error.message : "Could not delete",
      });
    } finally {
      setIsDeleting(false);
      setDeleteCustomer(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 flex-wrap">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search customers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="flex items-center gap-1 text-sm">
          <span className="text-muted-foreground mr-1">Sort by</span>
          {(
            [
              { key: "name", label: "Name" },
              { key: "totalPurchases", label: "Purchases" },
              { key: "totalSpent", label: "Total Spent" },
              { key: "lastPurchaseDate", label: "Last Purchase" },
            ] as { key: SortKey; label: string }[]
          ).map((option) => (
            <Button
              key={option.key}
              variant={sortKey === option.key ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setSortKey(option.key)}
            >
              {option.label}
            </Button>
          ))}
        </div>
        <Badge variant="secondary" className="text-sm ml-auto">
          {filteredCustomers.length} customers
        </Badge>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead className="text-center">Purchases</TableHead>
              <TableHead className="text-right">Total Spent</TableHead>
              <TableHead>Last Purchase</TableHead>
              <TableHead className="text-center">Status</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredCustomers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12">
                  <Users className="h-12 w-12 mx-auto text-muted-foreground/50 mb-3" />
                  <p className="text-muted-foreground">No customers found</p>
                </TableCell>
              </TableRow>
            ) : (
              filteredCustomers.map((customer) => (
                <TableRow
                  key={customer.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`/dashboard/customers/${customer.id}`)}
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                        <Users className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <p className="font-medium">{customer.name}</p>
                        <p className="text-xs text-muted-foreground">{customer.customerType}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      {customer.phone && (
                        <div className="flex items-center gap-2 text-sm">
                          <Phone className="h-3 w-3 text-muted-foreground" />
                          <span>{customer.phone}</span>
                        </div>
                      )}
                      {customer.email && (
                        <div className="flex items-center gap-2 text-sm">
                          <Mail className="h-3 w-3 text-muted-foreground" />
                          <span>{customer.email}</span>
                        </div>
                      )}
                      {!customer.phone && !customer.email && (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="secondary">{customer.totalPurchases}</Badge>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {formatCurrency(customer.totalSpent)}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {customer.lastPurchaseDate ? format(new Date(customer.lastPurchaseDate), "MMM d, yyyy") : "-"}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant={customer.isActive ? "default" : "secondary"}>
                      {customer.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => router.push(`/dashboard/customers/${customer.id}`)}>
                          <Eye className="mr-2 h-4 w-4" />
                          View
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setEditCustomer(customer)}>
                          <Pencil className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setDeleteCustomer(customer)}
                          className="text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {editCustomer && (
        <CustomerDialog
          open={!!editCustomer}
          onOpenChange={() => setEditCustomer(null)}
          customer={editCustomer}
        />
      )}

      <AlertDialog open={!!deleteCustomer} onOpenChange={() => setDeleteCustomer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete customer?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteCustomer && deleteCustomer.totalPurchases > 0
                ? `"${deleteCustomer.name}" has ${deleteCustomer.totalPurchases} purchase(s) on record, so they'll be deactivated instead of deleted to preserve sales history.`
                : `This action cannot be undone. "${deleteCustomer?.name}" will be permanently deleted.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Removing..." : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
