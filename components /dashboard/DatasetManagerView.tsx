import { DragEvent, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  GitMerge,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { DatasetColumnMapping, DatasetMetadata, HistoricalReport } from '../../shared/types';
import { rowsToCsvString } from '../../engine/sampleDatasets';
import {
  buildUploadedDataset,
  parseCsvFile,
  ParsedCsvPreview,
  validateAndTransformRows,
} from '../../utils/csvParser';
import { ConfirmDialog, SectionHeader } from '../ui/Primitives';
import { downloadCsv } from '../../utils/exporters';

interface DatasetManagerViewProps {
  datasets: DatasetMetadata[];
  activeDatasetId: string | null;
  onActivateDataset: (ds: DatasetMetadata) => Promise<void>;
  onAddDataset: (ds: DatasetMetadata) => void;
  onRenameDataset: (id: string, name: string) => void;
  onDeleteDataset: (id: string) => void;
  onRestoreSamples: () => void;
  onAddReport: (report: HistoricalReport) => void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

const REQUIRED_FIELDS: Array<{ key: keyof DatasetColumnMapping; label: string; required?: boolean }> = [
  { key: 'orderId', label: 'Order ID' },
  { key: 'timestamp', label: 'Timestamp' },
  { key: 'orderType', label: 'Order Type' },
  { key: 'side', label: 'Side (BUY/SELL)', required: true },
  { key: 'price', label: 'Price' },
  { key: 'quantity', label: 'Quantity', required: true },
  { key: 'participantId', label: 'Participant ID' },
  { key: 'status', label: 'Status' },
];

export function DatasetManagerView({
  datasets,
  activeDatasetId,
  onActivateDataset,
  onAddDataset,
  onRenameDataset,
  onDeleteDataset,
  onRestoreSamples,
  onAddReport,
  onNotify,
}: DatasetManagerViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<ParsedCsvPreview | null>(null);
  const [mapping, setMapping] = useState<DatasetColumnMapping>({});
  const [uploadName, setUploadName] = useState('');
  const [uploadSymbol, setUploadSymbol] = useState('CUSTOM');
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [uploadWarnings, setUploadWarnings] = useState<string[]>([]);

  const [selectedForMerge, setSelectedForMerge] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<DatasetMetadata | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(activeDatasetId);

  const inspected = datasets.find((d) => d.id === inspectedId) ?? null;

  const processFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      onNotify('error', 'Please upload a valid .csv file.');
      return;
    }
    try {
      const parsed = await parseCsvFile(file);
      setPreview(parsed);
      setMapping(parsed.suggestedMapping);
      setUploadName(file.name.replace(/\.csv$/i, ''));
      const check = validateAndTransformRows(parsed.allRows, parsed.suggestedMapping);
      setUploadErrors(check.errors);
      setUploadWarnings(check.warnings);
      onNotify('info', `Parsed "${file.name}" (${parsed.allRows.length} rows). Review mapping before importing.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to parse CSV file.');
    }
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleMappingChange = (field: keyof DatasetColumnMapping, col: string) => {
    if (!preview) return;
    const nextMap = { ...mapping, [field]: col || undefined };
    setMapping(nextMap);
    const check = validateAndTransformRows(preview.allRows, nextMap);
    setUploadErrors(check.errors);
    setUploadWarnings(check.warnings);
  };

  const handleConfirmImport = () => {
    if (!preview) return;
    const validation = validateAndTransformRows(preview.allRows, mapping, uploadSymbol.slice(0, 3).toUpperCase() || 'IMP');
    setUploadErrors(validation.errors);
    setUploadWarnings(validation.warnings);
    if (validation.errors.length > 0) return;

    const ds = buildUploadedDataset({
      name: uploadName,
      symbol: uploadSymbol,
      preview,
      mapping,
      validation,
    });
    onAddDataset(ds);
    setPreview(null);
    setUploadErrors([]);
    setUploadWarnings([]);
    setInspectedId(ds.id);
    onNotify('success', `Imported "${ds.name}" (${ds.rowCount} validated orders).`);
  };

  const toggleMergeSelect = (id: string) => {
    setSelectedForMerge((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCombine = () => {
    if (selectedForMerge.length < 2) {
      onNotify('error', 'Select at least two datasets to combine.');
      return;
    }
    const chosen = datasets.filter((d) => selectedForMerge.includes(d.id));
    const combinedRows = chosen.flatMap((d) =>
      d.rows.map((r, i) => ({
        ...r,
        orderId: `${d.symbol.slice(0, 3)}-${r.orderId}-${i}`,
      }))
    );
    combinedRows.sort((a, b) => a.timestamp - b.timestamp);
    const now = Date.now();
    const merged: DatasetMetadata = {
      id: `ds-combined-${now.toString(36)}`,
      name: `Combined (${chosen.map((c) => c.symbol).join(' + ')})`,
      source: 'combined',
      symbol: chosen[0].symbol,
      fileSizeBytes: chosen.reduce((s, c) => s + c.fileSizeBytes, 0),
      rowCount: combinedRows.length,
      columns: chosen[0].columns,
      uploadedAt: now,
      description: `Merged from ${chosen.map((c) => c.name).join(', ')}.`,
      warnings: [],
      rows: combinedRows,
      history: [{ timestamp: now, action: `Combined ${chosen.length} datasets (${combinedRows.length} total orders)` }],
    };
    onAddDataset(merged);
    setSelectedForMerge([]);
    setInspectedId(merged.id);
    onNotify('success', `Created combined dataset "${merged.name}" with ${merged.rowCount} orders.`);
  };

  const handleDownloadSample = () => {
    const sample = datasets.find((d) => d.source === 'sample') ?? datasets[0];
    if (!sample) return;
    const csv = rowsToCsvString(sample.rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sample-${sample.symbol.toLowerCase()}-orders.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportDataset = (ds: DatasetMetadata) => {
    downloadCsv(
      `${ds.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
      ['order_id', 'timestamp', 'order_type', 'side', 'price', 'quantity', 'participant_id', 'status'],
      ds.rows.map((r) => [r.orderId, r.timestamp, r.orderType, r.side, r.price, r.quantity, r.participantId, r.status])
    );
  };

  const handleActivate = async (ds: DatasetMetadata) => {
    await onActivateDataset(ds);
    onAddReport({
      id: `RPT-DS-${Date.now().toString(36).toUpperCase()}`,
      timestamp: Date.now(),
      type: 'DATASET_REPLAY',
      title: `Dataset Replay: ${ds.name}`,
      datasetId: ds.id,
      datasetName: ds.name,
      configSummary: `${ds.rowCount} orders · Symbol ${ds.symbol} · Source: ${ds.source}`,
      keyMetrics: {
        Symbol: ds.symbol,
        Rows: ds.rowCount,
        Source: ds.source,
        'File KB': (ds.fileSizeBytes / 1024).toFixed(1),
      },
      findings: [
        `Replayed ${ds.rowCount} validated orders chronologically into the live FIFO matching engine.`,
      ],
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Dataset Manager"
        description="Upload, validate, map columns, combine, rename, export, and replay custom CSV order datasets across the entire exchange simulator."
        actions={
          <>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Sample CSV
            </button>
            <button
              type="button"
              onClick={onRestoreSamples}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Samples
            </button>
            {selectedForMerge.length >= 2 && (
              <button
                type="button"
                onClick={handleCombine}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-md cursor-pointer"
              >
                <GitMerge className="w-3.5 h-3.5" />
                Combine Selected ({selectedForMerge.length})
              </button>
            )}
          </>
        }
      />

      {/* Drag & Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`ex-panel rounded-lg p-7 border-dashed transition-colors text-center ${
          dragging ? 'border-orange-500 bg-orange-500/8' : 'border-white/15'
        }`}
      >
        <Upload className="w-6 h-6 text-orange-400 mx-auto mb-2" />
        <p className="text-sm font-medium text-slate-900 dark:text-white">
          Drop a CSV order dataset here, or browse files
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Supports flexible column names (order_id, timestamp, order_type, side, price, quantity, participant_id, status).
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void processFile(f);
            e.target.value = '';
          }}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md cursor-pointer"
        >
          Choose CSV File
        </button>
      </div>

      {/* Column Mapping & Validation Preview Panel */}
      {preview && (
        <div className="ex-panel rounded-lg p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Review &amp; Map Columns — {preview.fileName}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {preview.allRows.length} rows detected · {(preview.fileSizeBytes / 1024).toFixed(1)} KB · {preview.columns.length} columns
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel Import
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Dataset Name</label>
              <input
                type="text"
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-[#090C12] border border-white/12 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Instrument Symbol</label>
              <input
                type="text"
                value={uploadSymbol}
                onChange={(e) => setUploadSymbol(e.target.value.toUpperCase())}
                className="w-full h-9 px-3 rounded-md bg-[#090C12] border border-white/12 font-mono text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {REQUIRED_FIELDS.map((f) => (
              <div key={f.key}>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {f.label} {f.required && <span className="text-orange-400">*</span>}
                </label>
                <select
                  value={mapping[f.key] || ''}
                  onChange={(e) => handleMappingChange(f.key, e.target.value)}
                  className="w-full h-8 px-2 rounded-md bg-[#090C12] border border-white/12 text-xs text-white"
                >
                  <option value="">— Unmapped —</option>
                  {preview.columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {uploadErrors.length > 0 && (
            <div className="p-3 rounded-md bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300 space-y-1">
              {uploadErrors.map((err, i) => (
                <div key={i}>• {err}</div>
              ))}
            </div>
          )}
          {uploadWarnings.length > 0 && (
            <div className="p-3 rounded-md bg-amber-500/12 border border-amber-500/30 text-xs text-amber-200 space-y-1">
              {uploadWarnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto max-h-48 border border-white/8 rounded-md">
            <table className="w-full text-[11px] font-mono">
              <thead className="bg-[#090C12] text-slate-400">
                <tr>
                  {preview.columns.map((c) => (
                    <th key={c} className="py-1.5 px-2 text-left font-medium whitespace-nowrap">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {preview.previewRows.map((row, idx) => (
                  <tr key={idx}>
                    {preview.columns.map((c) => (
                      <td key={c} className="py-1.5 px-2 text-slate-300 whitespace-nowrap">
                        {row[c] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={uploadErrors.length > 0}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-40 rounded-md cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Validate &amp; Add Dataset
            </button>
          </div>
        </div>
      )}

      {/* Dataset Library Table */}
      <div className="ex-panel rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/8 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Available Datasets ({datasets.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Check two or more boxes to combine compatible datasets
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-[#0D1017] text-slate-500 border-b border-white/8">
              <tr>
                <th className="py-2.5 px-3 w-8" />
                <th className="py-2.5 px-2 text-left font-medium">Dataset Name</th>
                <th className="py-2.5 px-2 text-left font-medium">Symbol</th>
                <th className="py-2.5 px-2 text-left font-medium">Source</th>
                <th className="py-2.5 px-2 text-right font-medium">Rows</th>
                <th className="py-2.5 px-2 text-right font-medium">Size</th>
                <th className="py-2.5 px-2 text-left font-medium">Uploaded</th>
                <th className="py-2.5 px-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {datasets.map((ds) => {
                const isActive = ds.id === activeDatasetId;
                return (
                  <tr
                    key={ds.id}
                    onClick={() => setInspectedId(ds.id)}
                    className={`cursor-pointer hover:bg-white/4 ${isActive ? 'bg-orange-500/8' : ''}`}
                  >
                    <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedForMerge.includes(ds.id)}
                        onChange={() => toggleMergeSelect(ds.id)}
                        aria-label={`Select ${ds.name} for combining`}
                        className="accent-violet-500"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      {editingId === ds.id ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="h-7 px-2 rounded bg-[#090C12] border border-orange-500 text-xs text-white"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (editName.trim()) onRenameDataset(ds.id, editName.trim());
                              setEditingId(null);
                            }}
                            className="text-emerald-400 text-xs px-1.5 cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <FileSpreadsheet className="w-4 h-4 text-slate-500 shrink-0" />
                          <span className="font-medium text-slate-900 dark:text-white">{ds.name}</span>
                          {isActive && <span className="text-[11px] text-orange-400">· Active</span>}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-300">{ds.symbol}</td>
                    <td className="py-2.5 px-2 text-slate-400 capitalize">{ds.source}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-200">
                      {ds.rowCount.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">
                      {(ds.fileSizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-2.5 px-2 text-slate-500 whitespace-nowrap">
                      {new Date(ds.uploadedAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleActivate(ds)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportDataset(ds)}
                          aria-label="Export CSV"
                          className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(ds.id);
                            setEditName(ds.name);
                          }}
                          aria-label="Rename dataset"
                          className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(ds)}
                          aria-label="Delete dataset"
                          className="p-1.5 text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Dataset Preview & History */}
      {inspected && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-8 ex-panel rounded-lg p-5 overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">Data Preview — {inspected.name}</h3>
              <span className="text-[11px] text-slate-500">First 12 validated rows</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] font-mono tabular-nums">
                <thead className="text-slate-500 border-b border-white/8">
                  <tr>
                    <th className="py-1.5 px-2 text-left">Order ID</th>
                    <th className="py-1.5 px-2 text-left">Type</th>
                    <th className="py-1.5 px-2 text-left">Side</th>
                    <th className="py-1.5 px-2 text-right">Price</th>
                    <th className="py-1.5 px-2 text-right">Qty</th>
                    <th className="py-1.5 px-2 text-left">Participant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {inspected.rows.slice(0, 12).map((r) => (
                    <tr key={r.orderId}>
                      <td className="py-1.5 px-2 text-slate-300">{r.orderId}</td>
                      <td className="py-1.5 px-2 text-slate-400">{r.orderType}</td>
                      <td className={`py-1.5 px-2 ${r.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {r.side}
                      </td>
                      <td className="py-1.5 px-2 text-right text-slate-200">
                        {r.orderType === 'MARKET' ? 'MKT' : `$${r.price.toFixed(2)}`}
                      </td>
                      <td className="py-1.5 px-2 text-right text-slate-300">{r.quantity}</td>
                      <td className="py-1.5 px-2 text-slate-400 font-sans">{r.participantId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-4 ex-panel rounded-lg p-5">
            <h3 className="text-sm font-semibold text-white mb-3">Dataset History</h3>
            <ul className="space-y-2.5 text-xs">
              {inspected.history.map((h, i) => (
                <li key={i} className="pb-2 border-b border-white/6 last:border-0">
                  <div className="text-slate-200">{h.action}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {new Date(h.timestamp).toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete Dataset"
        message={`Remove "${pendingDelete?.name}" from your dataset library? You can restore built-in sample datasets anytime.`}
        confirmLabel="Delete Dataset"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            onDeleteDataset(pendingDelete.id);
            if (inspectedId === pendingDelete.id) setInspectedId(null);
            onNotify('info', `Removed dataset "${pendingDelete.name}".`);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
