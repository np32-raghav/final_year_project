"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductDialog } from "./product-dialog";
import { ImportDialog } from "@/components/dashboard/import/import-dialog";
import type { Category, Supplier } from "@prisma/client";

interface ProductsHeaderProps {
  categories: Category[];
  suppliers: Supplier[];
}

const PRODUCT_PREVIEW_COLUMNS = [
  { key: "Product Name", label: "Product Name" },
  { key: "SKU", label: "SKU" },
  { key: "Category", label: "Category" },
  { key: "Selling Price", label: "Selling Price" },
];

export function ProductsHeader({ categories, suppliers }: ProductsHeaderProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  return (
    <div className="flex items-center justify-between">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Products</h1>
        <p className="text-muted-foreground">
          Manage your store&apos;s product catalog
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          Import from Excel
        </Button>
        <Button onClick={() => setOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          New Product
        </Button>
      </div>

      <ProductDialog
        open={open}
        onOpenChange={setOpen}
        categories={categories}
        suppliers={suppliers}
      />

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        entityLabel="Products"
        templateUrl="/api/products/import/template"
        templateFilename="product-import-template.xlsx"
        validateUrl="/api/products/import/validate"
        confirmUrl="/api/products/import/confirm"
        previewColumns={PRODUCT_PREVIEW_COLUMNS}
        onImported={() => router.refresh()}
      />
    </div>
  );
}
