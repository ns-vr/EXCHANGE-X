import { useMemo, useState } from 'react';
import { Download, FileText, Search, Trash2 } from 'lucide-react';
import { HistoricalReport } from '../../shared/types';
import { ConfirmDialog, EmptyState, SectionHeader } from '../ui/Primitives';
import { downloadCsv, exportPdfReport } from '../../utils/exporters';

interface ReportsHistoryViewProps {
  reports: HistoricalReport[];
  onDeleteReport: (id: string) => void;
}

export function ReportsHistoryView({ reports, onDeleteReport }: ReportsHistoryViewProps) {
  const [filterType, setFilterType] = useState<'ALL' | HistoricalReport['type']>('ALL');
  const [search, setSearch] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<HistoricalReport | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (filterType !== 'ALL' && r.type !== filterType) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.datasetName.toLowerCase().includes(q) ||
        r.configSummary.toLowerCase().includes(q)
      );
    });
  }, [reports, filterType, search]);

  const compareItems = reports.filter((r) => compareIds.includes(r.id)).slice(0, 3);

  const exportSinglePdf = (r: HistoricalReport) => {
    exportPdfReport({
      filename: `exchangex-${r.id.toLowerCase()}.pdf`,
      title: r.title,
      subtitle: r.configSummary,
      datasetName: r.datasetName,
      metrics: Object.entries(r.keyMetrics).map(([label, value]) => ({
        label,
        value: String(value),
      })),
      findings: r.findings,
    });
  };

  const exportAllCsv = () => {
    downloadCsv(
      'exchangex-reports-history.csv',
      ['Report ID', 'Timestamp', 'Type', 'Title', 'Dataset', 'Config Summary'],
      filtered.map((r) => [
        r.id,
        new Date(r.timestamp).toISOString(),
        r.type,
        r.title,
        r.datasetName,
        r.configSummary,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Reports & History"
        description="Review past simulations, quantitative experiments, benchmarks, and dataset replays. Search, compare runs, or export reproducible PDF and CSV reports."
        actions={
          reports.length > 0 && (
            <button
              type="button"
              onClick={exportAllCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export History CSV
            </button>
          )
        }
      />

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#0D1017] border border-slate-200 dark:border-white/8">
          {([
            ['ALL', 'All'],
            ['SIMULATION', 'Simulations'],
            ['QUANT_RESEARCH', 'Quant'],
            ['BENCHMARK', 'Benchmarks'],
            ['MARKET_MAKING', 'Market Making'],
            ['DATASET_REPLAY', 'Replays'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterType(key)}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                filterType === key
                  ? 'bg-white dark:bg-[#1A2030] text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reports..."
            className="h-9 pl-8 pr-3 w-full md:w-64 text-xs rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-200 focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Side-by-Side Comparison */}
      {compareItems.length >= 2 && (
        <div className="ex-panel rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">
              Comparing {compareItems.length} Runs
            </h3>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Clear comparison
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {compareItems.map((item) => (
              <div key={item.id} className="p-4 rounded-md bg-[#090C12] border border-white/8">
                <div className="text-xs font-semibold text-white mb-1">{item.title}</div>
                <div className="text-[11px] text-slate-500 mb-3">{item.datasetName}</div>
                <dl className="space-y-1.5 text-xs">
                  {Object.entries(item.keyMetrics).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <dt className="text-slate-400">{k}</dt>
                      <dd className="font-mono text-white tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No historical reports recorded"
          description="Run a Market Simulation, Quantitative Experiment, Benchmark, or Market-Making session to automatically archive reproducible reports here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => {
            const checked = compareIds.includes(r.id);
            return (
              <div key={r.id} className="ex-panel rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setCompareIds((prev) =>
                        prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id].slice(-3)
                      )
                    }
                    aria-label={`Select ${r.title} for comparison`}
                    className="mt-1 accent-orange-500"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mb-1">
                      <span className="text-orange-400 font-medium">{r.type.replace(/_/g, ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{r.datasetName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(r.timestamp).toLocaleString()}</span>
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {r.title}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">{r.configSummary}</p>
                    <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono tabular-nums">
                      {Object.entries(r.keyMetrics).map(([k, v]) => (
                        <span key={k} className="text-slate-400">
                          {k}: <strong className="text-slate-200">{v}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => exportSinglePdf(r)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(r)}
                    aria-label="Delete report"
                    className="p-2 text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Report"
        message={`Permanently remove "${deleteTarget?.title}" from your local report history?`}
        confirmLabel="Delete Report"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteReport(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
