"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CategoryDialog } from "./category-dialog";
import { ImportDialog } from "@/components/dashboard/import/import-dialog";
import type { Category } from "@prisma/client";

interface CategoriesHeaderProps {
  parentCategories: Category[];
}

const CATEGORY_PREVIEW_COLUMNS = [
  { key: "Category Name", label: "Category Name" },
  { key: "Parent Category", label: "Parent Category" },
  { key: "Status", label: "Status" },
];

export function CategoriesHeader({ parentCategories }: CategoriesHeaderProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  return (
    <div className="flex items-center justify-between">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Categories</h1>
        <p className="text-muted-foreground">
          Organize products into hierarchical categories
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          Import from Excel
        </Button>
        <Button onClick={() => setOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          New Category
        </Button>
      </div>

      <CategoryDialog
        open={open}
        onOpenChange={setOpen}
        parentCategories={parentCategories}
      />

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        entityLabel="Categories"
        templateUrl="/api/categories/import/template"
        templateFilename="category-import-template.xlsx"
        validateUrl="/api/categories/import/validate"
        confirmUrl="/api/categories/import/confirm"
        previewColumns={CATEGORY_PREVIEW_COLUMNS}
        onImported={() => router.refresh()}
      />
    </div>
  );
}
