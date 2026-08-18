import type { ImportColumn } from "./excel";

export const PRODUCT_IMPORT_COLUMNS: ImportColumn[] = [
  { header: "Product Name", key: "Product Name", width: 28 },
  { header: "SKU", key: "SKU", width: 16 },
  { header: "Barcode", key: "Barcode", width: 16 },
  { header: "Category", key: "Category", width: 18 },
  { header: "Description", key: "Description", width: 30 },
  { header: "Purchase Price", key: "Purchase Price", width: 14 },
  { header: "Selling Price", key: "Selling Price", width: 14 },
  { header: "Stock Quantity", key: "Stock Quantity", width: 14 },
  { header: "Minimum Stock Level", key: "Minimum Stock Level", width: 18 },
  { header: "Maximum Stock Level", key: "Maximum Stock Level", width: 18 },
  { header: "Supplier", key: "Supplier", width: 18 },
  { header: "Tax (%)", key: "Tax (%)", width: 10 },
  { header: "Unit", key: "Unit", width: 10 },
  { header: "Status", key: "Status", width: 10 },
];

export const PRODUCT_IMPORT_EXAMPLE_ROW = {
  "Product Name": "Premium Dog Food 5kg",
  SKU: "DOG-FOOD-5KG",
  Barcode: "8901234567890",
  Category: "Dog Food",
  Description: "Grain-free premium dog food",
  "Purchase Price": 1200,
  "Selling Price": 1800,
  "Stock Quantity": 50,
  "Minimum Stock Level": 10,
  "Maximum Stock Level": 100,
  Supplier: "Petly Distributors",
  "Tax (%)": 13,
  Unit: "unit",
  Status: "Active",
};

export interface ParsedProductRow {
  name: string;
  sku: string;
  barcode: string | null;
  categoryName: string;
  categoryId: string;
  description: string | null;
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  minStock: number;
  maxStock: number | null;
  supplierName: string | null;
  supplierId: string | null;
  taxRate: number;
  unit: string;
  isActive: boolean;
}

export interface ValidatedRow<T> {
  row: number;
  data: T | null;
  raw: Record<string, string>;
  errors: string[];
}

function parseNumber(value: string): number | null {
  if (value === undefined || value === null || value.trim() === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * Validates parsed Excel rows against required fields, numeric ranges, and
 * duplicate/reference checks (SKU, barcode, category, supplier) — both
 * within the file itself and against the database. Never writes to the DB.
 */
export function validateProductRows(
  rows: { rowNumber: number; data: Record<string, string> }[],
  refs: {
    categoriesByName: Map<string, string>;
    suppliersByName: Map<string, string>;
    existingSkus: Set<string>;
    existingBarcodes: Set<string>;
  }
): ValidatedRow<ParsedProductRow>[] {
  const seenSkus = new Map<string, number>();
  const seenBarcodes = new Map<string, number>();

  return rows.map(({ rowNumber, data }) => {
    const errors: string[] = [];

    const name = (data["Product Name"] || "").trim();
    const sku = (data["SKU"] || "").trim();
    const barcode = (data["Barcode"] || "").trim() || null;
    const categoryName = (data["Category"] || "").trim();
    const description = (data["Description"] || "").trim() || null;
    const supplierName = (data["Supplier"] || "").trim() || null;
    const unit = (data["Unit"] || "unit").trim() || "unit";
    const statusRaw = (data["Status"] || "Active").trim().toLowerCase();

    if (!name) errors.push("Product Name is required");
    if (!sku) errors.push("SKU is required");
    if (!categoryName) errors.push("Category is required");

    if (sku) {
      if (refs.existingSkus.has(sku.toLowerCase())) {
        errors.push(`Duplicate SKU: "${sku}" already exists in the database`);
      } else if (seenSkus.has(sku.toLowerCase())) {
        errors.push(`Duplicate SKU: "${sku}" also appears in row ${seenSkus.get(sku.toLowerCase())}`);
      } else {
        seenSkus.set(sku.toLowerCase(), rowNumber);
      }
    }

    if (barcode) {
      if (refs.existingBarcodes.has(barcode.toLowerCase())) {
        errors.push(`Duplicate barcode: "${barcode}" already exists in the database`);
      } else if (seenBarcodes.has(barcode.toLowerCase())) {
        errors.push(`Duplicate barcode: "${barcode}" also appears in row ${seenBarcodes.get(barcode.toLowerCase())}`);
      } else {
        seenBarcodes.set(barcode.toLowerCase(), rowNumber);
      }
    }

    const categoryId = categoryName ? refs.categoriesByName.get(categoryName.toLowerCase()) : undefined;
    if (categoryName && !categoryId) {
      errors.push(`Category "${categoryName}" does not exist`);
    }

    const supplierId = supplierName ? refs.suppliersByName.get(supplierName.toLowerCase()) : undefined;
    if (supplierName && !supplierId) {
      errors.push(`Supplier "${supplierName}" does not exist`);
    }

    const purchasePrice = parseNumber(data["Purchase Price"]);
    if (purchasePrice === null) errors.push("Purchase Price must be a number");
    else if (purchasePrice < 0) errors.push("Purchase Price cannot be negative");

    const sellingPrice = parseNumber(data["Selling Price"]);
    if (sellingPrice === null) errors.push("Selling Price must be a number");
    else if (sellingPrice < 0) errors.push("Selling Price cannot be negative");

    const stockQuantity = parseNumber(data["Stock Quantity"]) ?? 0;
    if (stockQuantity < 0) errors.push("Stock Quantity cannot be negative");

    const minStock = parseNumber(data["Minimum Stock Level"]) ?? 10;
    if (minStock < 0) errors.push("Minimum Stock Level cannot be negative");

    const maxStockRaw = data["Maximum Stock Level"];
    const maxStock = maxStockRaw && maxStockRaw.trim() ? parseNumber(maxStockRaw) : null;
    if (maxStockRaw && maxStockRaw.trim() && maxStock === null) {
      errors.push("Maximum Stock Level must be a number");
    } else if (maxStock !== null && maxStock < 0) {
      errors.push("Maximum Stock Level cannot be negative");
    }

    const taxRate = parseNumber(data["Tax (%)"]) ?? 0;
    if (taxRate < 0 || taxRate > 100) errors.push("Tax (%) must be between 0 and 100");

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
      data: {
        name,
        sku,
        barcode,
        categoryName,
        categoryId: categoryId as string,
        description,
        purchasePrice: purchasePrice as number,
        sellingPrice: sellingPrice as number,
        stockQuantity,
        minStock,
        maxStock,
        supplierName,
        supplierId: supplierId ?? null,
        taxRate,
        unit,
        isActive,
      },
    };
  });
}
