import { createHash } from "crypto";

import {
  POS_CSV_MAX_BYTES,
  POS_CSV_MAX_ROWS,
  POS_TRANSACTION_TYPE,
  isPosTransactionType,
  type PosTransactionType,
} from "@/lib/constants";

/** Canonical logical fields for a generic CSV sales import. */
export const POS_CSV_FIELDS = [
  "transactionId",
  "transactionLineId",
  "transactionTimestamp",
  "productId",
  "productName",
  "quantity",
  "transactionType",
  "originalTransactionReference",
  "unitSellingPrice",
  "currency",
] as const;

export type PosCsvField = (typeof POS_CSV_FIELDS)[number];

export type PosCsvColumnMap = Partial<Record<PosCsvField, string>>;

export const DEFAULT_POS_CSV_COLUMN_MAP: PosCsvColumnMap = {
  transactionId: "Transaction ID",
  transactionLineId: "Transaction line ID",
  transactionTimestamp: "Transaction timestamp",
  productId: "Product ID",
  productName: "Product name",
  quantity: "Quantity",
  transactionType: "Transaction type",
  originalTransactionReference: "Original transaction reference",
  unitSellingPrice: "Unit selling price",
  currency: "Currency",
};

export const POS_CSV_TEMPLATE_HEADERS = [
  "Transaction ID",
  "Transaction line ID",
  "Transaction timestamp",
  "Product ID",
  "Product name",
  "Quantity",
  "Transaction type",
  "Original transaction reference",
  "Unit selling price",
  "Currency",
] as const;

export const POS_CSV_TEMPLATE_BODY = [
  "TXN-1001,LINE-1,2026-11-20T18:30:00Z,POS-309,Aperol Spritz,10,SALE,,,EUR",
  "TXN-1002,LINE-1,2026-11-20T19:00:00Z,POS-309,Aperol Spritz,1,VOID,TXN-1001,,EUR",
  "TXN-1003,LINE-1,2026-11-20T19:15:00Z,POS-309,Aperol Spritz,1,REFUND,TXN-1001,,EUR",
].join("\n");

export function buildPosCsvTemplate(): string {
  return `${POS_CSV_TEMPLATE_HEADERS.join(",")}\n${POS_CSV_TEMPLATE_BODY}\n`;
}

export type ParsedCsvRow = {
  rowNumber: number;
  cells: Record<string, string>;
};

export type PosCsvParsedLine = {
  rowNumber: number;
  transactionId: string;
  transactionLineId: string | null;
  transactionAt: Date;
  productId: string;
  productName: string | null;
  quantity: number;
  transactionType: PosTransactionType;
  originalTransactionReference: string | null;
  unitSellingPrice: number | null;
  currency: string | null;
  raw: Record<string, string>;
};

export type PosCsvParseResult =
  | {
      ok: true;
      headers: string[];
      rows: ParsedCsvRow[];
      lines: PosCsvParsedLine[];
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
      headers?: string[];
      rowErrors?: Array<{ rowNumber: number; error: string }>;
    };

function normalizeHeader(value: string) {
  return value.trim().replace(/^\uFEFF/, "");
}

/** RFC4180-ish CSV parse (quoted fields, commas, CRLF). */
export function parseCsvText(text: string): {
  headers: string[];
  rows: ParsedCsvRow[];
} {
  const raw = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let cell = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && raw[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== "")) rows.push(row);
  }

  if (rows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = rows[0].map(normalizeHeader);
  const dataRows: ParsedCsvRow[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cells: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      cells[headers[c]] = (rows[i][c] ?? "").trim();
    }
    dataRows.push({ rowNumber: i + 1, cells });
  }
  return { headers, rows: dataRows };
}

function mapCell(
  cells: Record<string, string>,
  columnMap: PosCsvColumnMap,
  field: PosCsvField,
): string {
  const header = columnMap[field];
  if (!header) return "";
  return (cells[header] ?? "").trim();
}

function parseTimestamp(value: string): Date | null {
  if (!value) return null;
  // Require explicit offset or Z — never guess local timezone.
  const hasZone =
    /[zZ]$/.test(value) || /[+-]\d{2}:?\d{2}$/.test(value);
  if (!hasZone) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function parseQuantity(value: string): number | null {
  if (!value) return null;
  if (!/^-?\d+(\.\d+)?$/.test(value)) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

function normalizeTxnType(raw: string): PosTransactionType | null {
  if (!raw) return POS_TRANSACTION_TYPE.SALE;
  const upper = raw.trim().toUpperCase();
  if (isPosTransactionType(upper)) return upper;
  return null;
}

export function validateAndMapCsv(
  text: string,
  columnMap: PosCsvColumnMap,
  options?: { maxBytes?: number; maxRows?: number },
): PosCsvParseResult {
  const maxBytes = options?.maxBytes ?? POS_CSV_MAX_BYTES;
  const maxRows = options?.maxRows ?? POS_CSV_MAX_ROWS;
  const byteLength = Buffer.byteLength(text, "utf8");
  if (byteLength > maxBytes) {
    return {
      ok: false,
      error: `CSV exceeds maximum size of ${Math.round(maxBytes / 1024 / 1024)} MB.`,
    };
  }
  if (!text.trim()) {
    return { ok: false, error: "CSV file is empty." };
  }

  const { headers, rows } = parseCsvText(text);
  if (headers.length === 0) {
    return { ok: false, error: "CSV has no header row." };
  }
  if (rows.length === 0) {
    return { ok: false, error: "CSV has a header but no data rows." };
  }
  if (rows.length > maxRows) {
    return {
      ok: false,
      error: `CSV has ${rows.length} rows; maximum is ${maxRows}.`,
    };
  }

  const required: PosCsvField[] = [
    "transactionId",
    "transactionTimestamp",
    "productId",
    "quantity",
  ];
  for (const field of required) {
    const header = columnMap[field];
    if (!header) {
      return {
        ok: false,
        error: `Column mapping missing required field: ${field}.`,
      };
    }
    if (!headers.includes(header)) {
      return {
        ok: false,
        error: `Mapped column "${header}" for ${field} was not found in the CSV header.`,
        headers,
      };
    }
  }

  const lines: PosCsvParsedLine[] = [];
  const rowErrors: Array<{ rowNumber: number; error: string }> = [];
  const warnings: string[] = [];

  for (const row of rows) {
    const transactionId = mapCell(row.cells, columnMap, "transactionId");
    const productId = mapCell(row.cells, columnMap, "productId");
    const qtyRaw = mapCell(row.cells, columnMap, "quantity");
    const tsRaw = mapCell(row.cells, columnMap, "transactionTimestamp");
    const typeRaw = mapCell(row.cells, columnMap, "transactionType");
    const productName =
      mapCell(row.cells, columnMap, "productName") || null;
    const lineId =
      mapCell(row.cells, columnMap, "transactionLineId") || null;
    const originalRef =
      mapCell(row.cells, columnMap, "originalTransactionReference") ||
      null;
    const priceRaw = mapCell(row.cells, columnMap, "unitSellingPrice");
    const currency = mapCell(row.cells, columnMap, "currency") || null;

    if (!transactionId) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        error: "Transaction ID is required.",
      });
      continue;
    }
    if (!productId) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        error: "Product ID is required.",
      });
      continue;
    }

    const quantity = parseQuantity(qtyRaw);
    if (quantity === null) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        error: `Invalid quantity "${qtyRaw}". Use a plain number; never guess.`,
      });
      continue;
    }
    if (quantity === 0) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        error: "Quantity cannot be zero.",
      });
      continue;
    }
    // Negative quantity is not auto-interpreted as refund.
    if (quantity < 0) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        error:
          "Negative quantity is not treated as a refund. Set Transaction type explicitly and use a positive quantity.",
      });
      continue;
    }

    const transactionAt = parseTimestamp(tsRaw);
    if (!transactionAt) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        error: `Invalid or ambiguous timestamp "${tsRaw}". Include an explicit timezone offset or Z.`,
      });
      continue;
    }

    const transactionType = normalizeTxnType(typeRaw);
    if (!transactionType) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        error: `Unsupported transaction type "${typeRaw}". Use SALE, VOID, or REFUND.`,
      });
      continue;
    }

    let unitSellingPrice: number | null = null;
    if (priceRaw) {
      const p = parseQuantity(priceRaw);
      if (p === null) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          error: `Invalid unit selling price "${priceRaw}".`,
        });
        continue;
      }
      unitSellingPrice = p;
    }

    if (
      (transactionType === POS_TRANSACTION_TYPE.VOID ||
        transactionType === POS_TRANSACTION_TYPE.REFUND) &&
      !originalRef
    ) {
      warnings.push(
        `Row ${row.rowNumber}: ${transactionType} without original transaction reference — will require review if original cannot be linked.`,
      );
    }

    lines.push({
      rowNumber: row.rowNumber,
      transactionId,
      transactionLineId: lineId,
      transactionAt,
      productId,
      productName,
      quantity,
      transactionType,
      originalTransactionReference: originalRef,
      unitSellingPrice,
      currency,
      raw: row.cells,
    });
  }

  if (rowErrors.length > 0 && lines.length === 0) {
    return {
      ok: false,
      error: `All ${rowErrors.length} data row(s) failed validation.`,
      headers,
      rowErrors,
    };
  }

  return {
    ok: true,
    headers,
    rows,
    lines,
    warnings:
      rowErrors.length > 0
        ? [
            ...warnings,
            `${rowErrors.length} row(s) skipped due to validation errors.`,
            ...rowErrors.map((e) => `Row ${e.rowNumber}: ${e.error}`),
          ]
        : warnings,
  };
}

export function fingerprintCsv(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function contentHashForTransaction(parts: {
  transactionId: string;
  transactionType: string;
  transactionAt: string;
  lines: Array<{
    productId: string;
    quantity: number;
    lineId?: string | null;
  }>;
}): string {
  const payload = JSON.stringify(parts);
  return createHash("sha256").update(payload, "utf8").digest("hex");
}
