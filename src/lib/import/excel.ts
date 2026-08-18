import ExcelJS from "exceljs";

export const MAX_IMPORT_FILE_SIZE = 5 * 1024 * 1024; // 5MB
export const ALLOWED_IMPORT_MIME_TYPES = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
];

export interface ImportColumn {
  header: string;
  key: string;
  width?: number;
}

/** Builds a downloadable .xlsx template with the given headers and an optional example row. */
export async function buildTemplateWorkbook(
  sheetName: string,
  columns: ImportColumn[],
  exampleRow?: Record<string, string | number>
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Petly POS";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName);
  sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 20 }));
  sheet.getRow(1).font = { bold: true };

  if (exampleRow) {
    sheet.addRow(exampleRow);
    sheet.getRow(2).font = { italic: true, color: { argb: "FF888888" } };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/** Validates the uploaded file's type/size before attempting to parse it. */
export function validateImportFile(file: File): string | null {
  if (!file) return "No file provided";
  if (file.size === 0) return "The uploaded file is empty";
  if (file.size > MAX_IMPORT_FILE_SIZE) return "File too large. Maximum size is 5MB.";
  const isXlsxExtension = file.name.toLowerCase().endsWith(".xlsx");
  if (!isXlsxExtension && !ALLOWED_IMPORT_MIME_TYPES.includes(file.type)) {
    return "Invalid file type. Only .xlsx Excel files are accepted.";
  }
  return null;
}

/**
 * Parses an uploaded .xlsx buffer into row objects keyed by the header text
 * of the first row (case-insensitive, trimmed). Fully in-memory — nothing is
 * written to disk.
 */
export async function parseImportWorkbook(
  buffer: ArrayBuffer
): Promise<{ headers: string[]; rows: { rowNumber: number; data: Record<string, string> }[] }> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return { headers: [], rows: [] };
  }

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber] = String(cell.value ?? "").trim();
  });

  const rows: { rowNumber: number; data: Record<string, string> }[] = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    if (row.cellCount === 0) continue;

    const data: Record<string, string> = {};
    let hasAnyValue = false;
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const header = headers[colNumber];
      if (!header) return;
      const raw = cell.value;
      let value = "";
      if (raw !== null && raw !== undefined) {
        if (typeof raw === "object" && "text" in raw) {
          value = String((raw as { text: unknown }).text ?? "");
        } else if (typeof raw === "object" && "result" in raw) {
          value = String((raw as { result: unknown }).result ?? "");
        } else {
          value = String(raw);
        }
      }
      value = value.trim();
      if (value) hasAnyValue = true;
      data[header] = value;
    });

    if (hasAnyValue) {
      rows.push({ rowNumber, data });
    }
  }

  return { headers: headers.filter(Boolean), rows };
}
