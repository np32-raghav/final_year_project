import type { ImportColumn } from "./excel";
import type { ValidatedRow } from "./products";

export const CATEGORY_IMPORT_COLUMNS: ImportColumn[] = [
  { header: "Category Name", key: "Category Name", width: 24 },
  { header: "Description", key: "Description", width: 32 },
  { header: "Parent Category", key: "Parent Category", width: 20 },
  { header: "Status", key: "Status", width: 10 },
];

export const CATEGORY_IMPORT_EXAMPLE_ROW = {
  "Category Name": "Dog Toys",
  Description: "Chew toys, balls, and interactive toys for dogs",
  "Parent Category": "",
  Status: "Active",
};

export interface ParsedCategoryRow {
  name: string;
  description: string | null;
  parentName: string | null;
  parentId: string | null;
  isActive: boolean;
}

export function validateCategoryRows(
  rows: { rowNumber: number; data: Record<string, string> }[],
  refs: {
    existingNames: Set<string>;
    parentsByName: Map<string, string>;
  }
): ValidatedRow<ParsedCategoryRow>[] {
  const seenNames = new Map<string, number>();

  return rows.map(({ rowNumber, data }) => {
    const errors: string[] = [];

    const name = (data["Category Name"] || "").trim();
    const description = (data["Description"] || "").trim() || null;
    const parentName = (data["Parent Category"] || "").trim() || null;
    const statusRaw = (data["Status"] || "Active").trim().toLowerCase();

    if (!name) errors.push("Category Name is required");

    if (name) {
      if (refs.existingNames.has(name.toLowerCase())) {
        errors.push(`Duplicate category: "${name}" already exists in the database`);
      } else if (seenNames.has(name.toLowerCase())) {
        errors.push(`Duplicate category: "${name}" also appears in row ${seenNames.get(name.toLowerCase())}`);
      } else {
        seenNames.set(name.toLowerCase(), rowNumber);
      }
    }

    let parentId: string | null = null;
    if (parentName) {
      parentId = refs.parentsByName.get(parentName.toLowerCase()) ?? null;
      if (!parentId) {
        errors.push(`Parent category "${parentName}" does not exist`);
      }
      if (parentName.toLowerCase() === name.toLowerCase()) {
        errors.push("A category cannot be its own parent");
      }
    }

    let isActive = true;
    if (statusRaw && !["active", "inactive"].includes(statusRaw)) {
      errors.push('Status must be "Active" or "Inactive"');
    } else {
      isActive = statusRaw !== "inactive";
    }

    if (errors.length > 0) {
      return { row: rowNumber, data: null, raw: data, errors };
    }

    return {
      row: rowNumber,
      raw: data,
      errors: [],
      data: { name, description, parentName, parentId, isActive },
    };
  });
}
