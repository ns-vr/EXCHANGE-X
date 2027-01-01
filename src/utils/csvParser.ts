import Papa from 'papaparse';
import { DatasetColumnMapping, DatasetMetadata, OrderSide, OrderStatus, OrderType, RawOrderRow } from '../shared/types';

export interface ParsedCsvPreview {
  fileName: string;
  fileSizeBytes: number;
  columns: string[];
  previewRows: Array<Record<string, string>>;
  allRows: Array<Record<string, string>>;
  suggestedMapping: DatasetColumnMapping;
}

export interface ValidationResult {
  validRows: RawOrderRow[];
  invalidCount: number;
  missingValueCount: number;
  warnings: string[];
  errors: string[];
}

const FIELD_CANDIDATES: Record<keyof DatasetColumnMapping, string[]> = {
  orderId: ['order_id', 'orderid', 'id', 'ord_id', 'client_order_id', 'clordid'],
  timestamp: ['timestamp', 'time', 'ts', 'date', 'datetime', 'created_at', 'epoch'],
  orderType: ['order_type', 'ordertype', 'type', 'ord_type', 'kind'],
  side: ['side', 'direction', 'action', 'buy_sell', 'bs'],
  price: ['price', 'px', 'limit_price', 'rate', 'quote'],
  quantity: ['quantity', 'qty', 'size', 'volume', 'amount', 'shares'],
  participantId: ['participant_id', 'participant', 'trader', 'account', 'firm', 'desk', 'user_id'],
  status: ['status', 'state', 'order_status', 'exec_status'],
};

function autoMapColumns(columns: string[]): DatasetColumnMapping {
  const lower = columns.map((c) => c.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const mapping: DatasetColumnMapping = {};
  (Object.keys(FIELD_CANDIDATES) as Array<keyof DatasetColumnMapping>).forEach((field) => {
    const candidates = FIELD_CANDIDATES[field];
    const matchIdx = lower.findIndex((c) => candidates.includes(c));
    if (matchIdx !== -1) {
      mapping[field] = columns[matchIdx];
    } else {
      const partialIdx = lower.findIndex((c) => candidates.some((cand) => c.includes(cand)));
      if (partialIdx !== -1) mapping[field] = columns[partialIdx];
    }
  });
  return mapping;
}

export function parseCsvFile(file: File): Promise<ParsedCsvPreview> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const columns = (results.meta.fields || []).filter(Boolean);
        if (columns.length === 0) {
          reject(new Error('No header columns detected in the uploaded CSV file. Ensure the first row contains column names.'));
          return;
        }
        const allRows = results.data || [];
        resolve({
          fileName: file.name,
          fileSizeBytes: file.size,
          columns,
          previewRows: allRows.slice(0, 8),
          allRows,
          suggestedMapping: autoMapColumns(columns),
        });
      },
      error: (err) => reject(new Error(`CSV parsing failed: ${err.message}`)),
    });
  });
}

function normalizeTimestamp(val: string | undefined, fallbackTs: number): number {
  if (!val || !val.trim()) return fallbackTs;
  const trimmed = val.trim();
  const num = Number(trimmed);
  if (Number.isFinite(num) && num > 0) {
    // Convert seconds to ms if epoch looks like seconds
    return num < 1e12 ? Math.round(num * 1000) : Math.round(num);
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : fallbackTs;
}

function normalizeSide(val: string | undefined): OrderSide | null {
  if (!val) return null;
  const v = val.trim().toUpperCase();
  if (['BUY', 'BID', 'B', 'LONG'].includes(v)) return 'BUY';
  if (['SELL', 'ASK', 'OFFER', 'S', 'SHORT'].includes(v)) return 'SELL';
  return null;
}

function normalizeOrderType(val: string | undefined): OrderType {
  if (!val) return 'LIMIT';
  const v = val.trim().toUpperCase();
  if (['MARKET', 'MKT', 'M'].includes(v)) return 'MARKET';
  return 'LIMIT';
}

function normalizeStatus(val: string | undefined): OrderStatus {
  if (!val) return 'NEW';
  const v = val.trim().toUpperCase();
  if (v === 'FILLED' || v === 'PARTIALLY_FILLED' || v === 'CANCELLED' || v === 'REJECTED') {
    return v as OrderStatus;
  }
  return 'NEW';
}

export function validateAndTransformRows(
  allRows: Array<Record<string, string>>,
  mapping: DatasetColumnMapping,
  idPrefix = 'CSV'
): ValidationResult {
  const validRows: RawOrderRow[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  let invalidCount = 0;
  let missingValueCount = 0;

  if (!mapping.side) errors.push('Required field "Side" is not mapped. Map a column containing BUY/SELL or B/S values.');
  if (!mapping.quantity) errors.push('Required field "Quantity" is not mapped. Map a column containing positive order sizes.');
  if (!mapping.price) {
    warnings.push('No "Price" column mapped. Rows will default to MARKET orders unless a price column is selected.');
  }

  if (errors.length > 0) {
    return { validRows, invalidCount: allRows.length, missingValueCount, warnings, errors };
  }

  const baseTs = Date.now() - allRows.length * 100;
  const seenIds = new Set<string>();
  let duplicateIdFixes = 0;

  for (let i = 0; i < allRows.length; i++) {
    const raw = allRows[i];
    const side = normalizeSide(mapping.side ? raw[mapping.side] : undefined);
    const qtyRaw = mapping.quantity ? raw[mapping.quantity] : undefined;
    const qty = Number(qtyRaw);

    if (!side || !qtyRaw || !Number.isFinite(qty) || qty <= 0) {
      invalidCount++;
      if (!side || !qtyRaw) missingValueCount++;
      continue;
    }

    const orderType = mapping.orderType ? normalizeOrderType(raw[mapping.orderType]) : mapping.price ? 'LIMIT' : 'MARKET';
    const priceRaw = mapping.price ? raw[mapping.price] : undefined;
    const price = priceRaw ? Number(priceRaw) : 0;

    if (orderType === 'LIMIT' && (!Number.isFinite(price) || price <= 0)) {
      invalidCount++;
      missingValueCount++;
      continue;
    }

    let orderId = (mapping.orderId && raw[mapping.orderId]?.trim()) || `${idPrefix}-${String(i + 1).padStart(5, '0')}`;
    if (seenIds.has(orderId)) {
      orderId = `${orderId}-${i + 1}`;
      duplicateIdFixes++;
    }
    seenIds.add(orderId);

    const participantId =
      (mapping.participantId && raw[mapping.participantId]?.trim()) || `PT-${String((i % 8) + 1).padStart(2, '0')}`;

    const timestamp = normalizeTimestamp(mapping.timestamp ? raw[mapping.timestamp] : undefined, baseTs + i * 100);
    const status = normalizeStatus(mapping.status ? raw[mapping.status] : undefined);

    validRows.push({
      orderId,
      timestamp,
      orderType,
      side,
      price: orderType === 'MARKET' ? 0 : Number(price.toFixed(4)),
      quantity: Math.round(qty),
      participantId,
      status,
    });
  }

  if (invalidCount > 0) {
    warnings.push(`${invalidCount} row(s) skipped due to invalid or missing Side, Price, or Quantity values.`);
  }
  if (duplicateIdFixes > 0) {
    warnings.push(`${duplicateIdFixes} duplicate Order ID(s) were automatically disambiguated.`);
  }
  if (validRows.length === 0) {
    errors.push('No valid orders remained after validation. Check column mapping and ensure prices and quantities are positive numbers.');
  }

  return { validRows, invalidCount, missingValueCount, warnings, errors };
}

export function buildUploadedDataset(params: {
  name: string;
  symbol: string;
  preview: ParsedCsvPreview;
  mapping: DatasetColumnMapping;
  validation: ValidationResult;
}): DatasetMetadata {
  const now = Date.now();
  return {
    id: `ds-upload-${now.toString(36)}`,
    name: params.name.trim() || params.preview.fileName.replace(/\.csv$/i, ''),
    source: 'upload',
    symbol: params.symbol.trim().toUpperCase() || 'CUSTOM',
    fileSizeBytes: params.preview.fileSizeBytes,
    rowCount: params.validation.validRows.length,
    columns: params.preview.columns,
    uploadedAt: now,
    description: `Imported from ${params.preview.fileName} with ${params.validation.validRows.length} validated orders.`,
    columnMapping: params.mapping,
    warnings: params.validation.warnings,
    rows: params.validation.validRows,
    history: [
      {
        timestamp: now,
        action: `Imported ${params.validation.validRows.length} valid rows from ${params.preview.fileName}`,
      },
    ],
  };
}
