import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Cpu, Download, FileText } from 'lucide-react';
import { BenchmarkResult, HistoricalReport } from '../../shared/types';
import { runEngineBenchmark } from '../../engine/benchmarkRunner';
import { EmptyState, KpiCard, SectionHeader } from '../ui/Primitives';
import { downloadCsv, exportPdfReport } from '../../utils/exporters';

interface PerformanceLabViewProps {
  benchmarks: BenchmarkResult[];
  activeDatasetName: string;
  onSaveBenchmark: (result: BenchmarkResult) => void;
  onAddReport: (report: HistoricalReport) => void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

export function PerformanceLabView({
  benchmarks,
  activeDatasetName,
  onSaveBenchmark,
  onAddReport,
  onNotify,
}: PerformanceLabViewProps) {
  const [orderCount, setOrderCount] = useState(5000);
  const [bookDepth, setBookDepth] = useState(300);
  const [limitRatio, setLimitRatio] = useState(0.78);
  const [environment, setEnvironment] = useState<'server' | 'browser'>('browser');
  const [label, setLabel] = useState('');
  const [running, setRunning] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(benchmarks[0]?.id ?? null);

  const current = benchmarks.find((b) => b.id === selectedId) ?? benchmarks[0] ?? null;

  const handleRunBenchmark = async () => {
    setRunning(true);
    try {
      let result: BenchmarkResult;
      if (environment === 'server') {
        const res = await fetch('/api/benchmark', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            label: label.trim() || undefined,
            orderCount,
            bookDepthTarget: bookDepth,
            limitRatio,
            datasetName: activeDatasetName,
          }),
        });
        if (!res.ok) throw new Error('Server benchmark request failed.');
        result = await res.json();
      } else {
        // Yield briefly so spinner renders before synchronous workload
        await new Promise((r) => window.setTimeout(r, 40));
        result = runEngineBenchmark({
          label: label.trim() || undefined,
          orderCount,
          bookDepthTarget: bookDepth,
          limitRatio,
          datasetName: activeDatasetName,
          environment: 'browser',
        });
      }

      onSaveBenchmark(result);
      setSelectedId(result.id);
      onAddReport({
        id: `RPT-BM-${result.id}`,
        timestamp: result.timestamp,
        type: 'BENCHMARK',
        title: `Benchmark: ${result.label}`,
        datasetId: null,
        datasetName: result.datasetName,
        configSummary: `${result.environment.toUpperCase()} · ${result.orderCount.toLocaleString()} orders · Depth ${result.bookDepthTarget} · ${(result.limitRatio * 100).toFixed(0)}% limit`,
        keyMetrics: {
          'Orders/Sec': result.ordersPerSecond.toLocaleString(),
          'Median (µs)': result.medianLatencyUs,
          'p95 (µs)': result.p95LatencyUs,
          'p99 (µs)': result.p99LatencyUs,
          'Memory Δ (MB)': result.memoryDeltaMb ?? 'N/A',
        },
        findings: [
          `Measured ${result.ordersPerSecond.toLocaleString()} orders/sec (${result.totalDurationMs.toFixed(1)} ms total) on the ${result.environment} runtime.`,
          `Latency distribution: median ${result.medianLatencyUs} µs, p95 ${result.p95LatencyUs} µs, p99 ${result.p99LatencyUs} µs across ${result.tradesExecuted.toLocaleString()} matched fills.`,
        ],
        payload: result,
      });
      onNotify('success', `Benchmark finished: ${result.ordersPerSecond.toLocaleString()} orders/sec (${result.environment}).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setRunning(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      'exchangex-benchmarks.csv',
      ['ID', 'Environment', 'Label', 'Orders', 'Book Depth', 'Orders/Sec', 'Duration (ms)', 'Median (us)', 'p95 (us)', 'p99 (us)', 'Trades', 'Mem Delta (MB)'],
      benchmarks.map((b) => [
        b.id,
        b.environment,
        b.label,
        b.orderCount,
        b.bookDepthTarget,
        b.ordersPerSecond,
        b.totalDurationMs,
        b.medianLatencyUs,
        b.p95LatencyUs,
        b.p99LatencyUs,
        b.tradesExecuted,
        b.memoryDeltaMb ?? '',
      ])
    );
  };

  const exportPdf = () => {
    if (!current) return;
    exportPdfReport({
      filename: `exchangex-benchmark-${current.id.toLowerCase()}.pdf`,
      title: `Performance Benchmark — ${current.label}`,
      subtitle: `Actual wall-clock timing measured on ${current.environment.toUpperCase()} FIFO matching engine.`,
      datasetName: current.datasetName,
      configItems: [
        { label: 'Runtime Environment', value: current.environment.toUpperCase() },
        { label: 'Workload Size', value: `${current.orderCount.toLocaleString()} orders` },
        { label: 'Initial Book Depth', value: `${current.bookDepthTarget} orders / side` },
        { label: 'Limit Order Ratio', value: `${(current.limitRatio * 100).toFixed(0)}%` },
      ],
      metrics: [
        { label: 'Throughput', value: `${current.ordersPerSecond.toLocaleString()} ord/s` },
        { label: 'Total Duration', value: `${current.totalDurationMs.toFixed(2)} ms` },
        { label: 'Median Latency', value: `${current.medianLatencyUs.toFixed(2)} µs` },
        { label: 'p95 Latency', value: `${current.p95LatencyUs.toFixed(2)} µs` },
        { label: 'p99 Latency', value: `${current.p99LatencyUs.toFixed(2)} µs` },
        { label: 'Trades Executed', value: current.tradesExecuted.toLocaleString() },
        { label: 'Heap Before / After', value: current.memoryBeforeMb !== null && current.memoryAfterMb !== null ? `${current.memoryBeforeMb} / ${current.memoryAfterMb} MB` : 'Unavailable' },
        { label: 'Memory Delta', value: current.memoryDeltaMb !== null ? `${current.memoryDeltaMb} MB` : 'Unavailable' },
      ],
      findings: [
        'All measurements were captured live via high-resolution timers around actual submitOrder() executions — no synthetic constants are used.',
        'For native C++20 throughput evaluation, compile /cpp/matching_engine.cpp with -O3.',
      ],
      table: {
        title: 'Throughput Across Batches',
        headers: ['Batch', 'Orders/Sec', 'Book Size', 'p95 Latency (µs)'],
        rows: current.throughputCurve.map((t) => [t.batch, t.ops.toLocaleString(), t.bookSize, t.p95Us]),
      },
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Performance Lab"
        description="Execute live matching-engine benchmarks measuring actual orders per second, tail latency percentiles, and heap memory deltas in your browser."
        actions={
          benchmarks.length > 0 && (
            <>
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV
              </button>
              <button
                type="button"
                onClick={exportPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Export PDF
              </button>
            </>
          )
        }
      />

      {/* Config Runner */}
      <div className="ex-panel rounded-lg p-5">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4 items-end">
          <div className="xl:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Runtime</label>
            <select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as 'server' | 'browser')}
              className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 text-xs text-slate-900 dark:text-white"
            >
              <option value="browser">Browser (Client JS)</option>
            </select>
          </div>

          <div className="xl:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Order Count</label>
            <select
              value={orderCount}
              onChange={(e) => setOrderCount(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 font-mono text-xs text-slate-900 dark:text-white"
            >
              <option value={2000}>2,000 orders</option>
              <option value={5000}>5,000 orders</option>
              <option value={10000}>10,000 orders</option>
              <option value={25000}>25,000 orders</option>
            </select>
          </div>

          <div className="xl:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Book Depth / Side</label>
            <select
              value={bookDepth}
              onChange={(e) => setBookDepth(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 font-mono text-xs text-slate-900 dark:text-white"
            >
              <option value={50}>50 orders</option>
              <option value={300}>300 orders</option>
              <option value={1000}>1,000 orders</option>
              <option value={2500}>2,500 orders</option>
            </select>
          </div>

          <div className="xl:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Limit Ratio ({Math.round(limitRatio * 100)}%)</label>
            <input
              type="range"
              min={0.3}
              max={0.95}
              step={0.05}
              value={limitRatio}
              onChange={(e) => setLimitRatio(Number(e.target.value))}
              className="w-full h-9 accent-orange-500"
            />
          </div>

          <div className="xl:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Run Label</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Optional name"
              className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="xl:col-span-2">
            <button
              type="button"
              disabled={running}
              onClick={handleRunBenchmark}
              className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-60 rounded-md cursor-pointer"
            >
              <Cpu className="w-3.5 h-3.5" />
              {running ? 'Measuring...' : 'Run Benchmark'}
            </button>
          </div>
        </div>
      </div>

      {!current ? (
        <EmptyState
          title="No measured benchmarks yet"
          description="Run a benchmark above to record real wall-clock throughput, latency percentiles (median / p95 / p99), and memory usage. Zero fabricated numbers are displayed."
          actionLabel="Run First Benchmark"
          onAction={handleRunBenchmark}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KpiCard
              label="Orders / Second"
              value={current.ordersPerSecond.toLocaleString()}
              sublabel={`${current.totalDurationMs.toFixed(1)} ms total · ${current.environment}`}
              tone="accent"
            />
            <KpiCard
              label="Median Latency"
              value={`${current.medianLatencyUs.toFixed(2)} µs`}
              sublabel={`Min ${current.minLatencyUs.toFixed(1)} · Mean ${current.meanLatencyUs.toFixed(1)}`}
            />
            <KpiCard
              label="p95 / p99 Latency"
              value={`${current.p95LatencyUs.toFixed(1)} / ${current.p99LatencyUs.toFixed(1)} µs`}
              sublabel={`Max ${current.maxLatencyUs.toFixed(1)} µs`}
            />
            <KpiCard
              label="Heap Memory Δ"
              value={current.memoryDeltaMb !== null ? `${current.memoryDeltaMb >= 0 ? '+' : ''}${current.memoryDeltaMb} MB` : 'N/A'}
              sublabel={current.memoryAfterMb !== null ? `After ${current.memoryAfterMb} MB` : 'Browser API unavailable'}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-6 ex-panel rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                Execution Latency Histogram (µs)
              </h3>
              <p className="text-xs text-slate-500 mb-4">Distribution across {current.orderCount.toLocaleString()} measured orders</p>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={current.latencyHistogram} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="bucket" tick={{ fill: '#687285', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#687285', fontSize: 10 }} width={46} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0D1017',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 6,
                        fontSize: 11,
                        color: '#F1F4F9',
                      }}
                    />
                    <Bar dataKey="count" name="Order Count" fill="#7c3aed" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-6 ex-panel rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                Throughput vs Order-Book Size
              </h3>
              <p className="text-xs text-slate-500 mb-4">Measured orders/sec and batch p95 latency across workload progress</p>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={current.throughputCurve} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="bookSize" tick={{ fill: '#687285', fontSize: 10 }} name="Book Size" />
                    <YAxis tick={{ fill: '#687285', fontSize: 10 }} width={58} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0D1017',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 6,
                        fontSize: 11,
                        color: '#F1F4F9',
                      }}
                    />
                    <Line type="monotone" dataKey="ops" name="Orders / sec" stroke="#f97316" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Historical Runs */}
          <div className="ex-panel rounded-lg p-5 overflow-x-auto">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              Benchmark History ({benchmarks.length})
            </h3>
            <table className="w-full text-xs">
              <thead className="text-slate-500 border-b border-white/8">
                <tr>
                  <th className="py-2 px-2 text-left font-medium">Run Label</th>
                  <th className="py-2 px-2 text-left font-medium">Env</th>
                  <th className="py-2 px-2 text-right font-medium">Orders</th>
                  <th className="py-2 px-2 text-right font-medium">Depth</th>
                  <th className="py-2 px-2 text-right font-medium">Orders/s</th>
                  <th className="py-2 px-2 text-right font-medium">Median</th>
                  <th className="py-2 px-2 text-right font-medium">p95</th>
                  <th className="py-2 px-2 text-right font-medium">p99</th>
                  <th className="py-2 px-2 text-right font-medium">Mem Δ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                {benchmarks.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => setSelectedId(b.id)}
                    className={`cursor-pointer hover:bg-white/5 ${b.id === current.id ? 'bg-orange-500/10' : ''}`}
                  >
                    <td className="py-2 px-2 font-sans text-slate-200">{b.label}</td>
                    <td className="py-2 px-2 font-sans text-slate-400 capitalize">{b.environment}</td>
                    <td className="py-2 px-2 text-right text-slate-300">{b.orderCount.toLocaleString()}</td>
                    <td className="py-2 px-2 text-right text-slate-400">{b.bookDepthTarget}</td>
                    <td className="py-2 px-2 text-right text-orange-400 font-semibold">{b.ordersPerSecond.toLocaleString()}</td>
                    <td className="py-2 px-2 text-right text-slate-200">{b.medianLatencyUs.toFixed(1)} µs</td>
                    <td className="py-2 px-2 text-right text-slate-300">{b.p95LatencyUs.toFixed(1)} µs</td>
                    <td className="py-2 px-2 text-right text-slate-300">{b.p99LatencyUs.toFixed(1)} µs</td>
                    <td className="py-2 px-2 text-right text-slate-400">
                      {b.memoryDeltaMb !== null ? `${b.memoryDeltaMb} MB` : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
