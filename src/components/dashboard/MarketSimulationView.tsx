import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileText, Pause, Play, RotateCcw, Save } from 'lucide-react';
import {
  DatasetMetadata,
  EngineSnapshot,
  HistoricalReport,
  SimulationConfig,
  SimulationStatus,
} from '../../shared/types';
import { KpiCard, SectionHeader } from '../ui/Primitives';
import { downloadCsv, exportPdfReport } from '../../utils/exporters';

interface MarketSimulationViewProps {
  snapshot: EngineSnapshot;
  simStatus: SimulationStatus;
  datasets: DatasetMetadata[];
  activeDatasetId: string | null;
  onControl: (action: 'start' | 'pause' | 'resume' | 'reset', config?: Partial<SimulationConfig>) => Promise<void>;
  onAddReport: (report: HistoricalReport) => void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

const SCENARIO_PRESETS: Record<SimulationConfig['scenario'], Partial<SimulationConfig>> = {
  BALANCED: { name: 'Balanced Continuous Flow', volatilityPct: 0.25, buyBias: 0.5, marketOrderRatio: 0.22, arrivalRateMs: 420, liquidityDepth: 12 },
  BULL_TREND: { name: 'Institutional Buy Sweep', volatilityPct: 0.34, buyBias: 0.64, marketOrderRatio: 0.3, arrivalRateMs: 360, liquidityDepth: 10 },
  BEAR_TREND: { name: 'Macro Sell-Off Flow', volatilityPct: 0.38, buyBias: 0.36, marketOrderRatio: 0.32, arrivalRateMs: 340, liquidityDepth: 10 },
  VOLATILE_OPEN: { name: 'Volatile Opening Auction', volatilityPct: 0.72, buyBias: 0.5, marketOrderRatio: 0.4, arrivalRateMs: 260, liquidityDepth: 8 },
  LOW_LIQUIDITY: { name: 'Thin Book Stress Test', volatilityPct: 0.55, buyBias: 0.48, marketOrderRatio: 0.36, arrivalRateMs: 380, liquidityDepth: 5 },
  MEAN_REVERTING: { name: 'Range-Bound Mean Reversion', volatilityPct: 0.22, buyBias: 0.5, marketOrderRatio: 0.18, arrivalRateMs: 460, liquidityDepth: 14 },
  CUSTOM: {},
};

export function MarketSimulationView({
  snapshot,
  simStatus,
  datasets,
  activeDatasetId,
  onControl,
  onAddReport,
  onNotify,
}: MarketSimulationViewProps) {
  const [config, setConfig] = useState<SimulationConfig>(() => ({
    ...simStatus.config,
    datasetId: activeDatasetId ?? simStatus.config.datasetId,
    initialPrice: snapshot.metrics.midPrice ?? simStatus.config.initialPrice,
  }));
  const [customPresets, setCustomPresets] = useState<SimulationConfig[]>([]);

  const applyScenario = (scenario: SimulationConfig['scenario']) => {
    const preset = SCENARIO_PRESETS[scenario];
    setConfig((prev) => ({
      ...prev,
      scenario,
      ...preset,
    }));
  };

  const handleSavePreset = () => {
    setCustomPresets((prev) => [{ ...config, scenario: 'CUSTOM' as const }, ...prev].slice(0, 6));
    onNotify('success', `Saved custom scenario "${config.name}".`);
  };

  const handleStart = async () => {
    await onControl('start', {
      ...config,
      datasetId: activeDatasetId,
      initialPrice: snapshot.metrics.midPrice ?? config.initialPrice,
    });
    const ds = datasets.find((d) => d.id === activeDatasetId);
    onAddReport({
      id: `RPT-SIM-${Date.now().toString(36).toUpperCase()}`,
      timestamp: Date.now(),
      type: 'SIMULATION',
      title: `Simulation: ${config.name}`,
      datasetId: ds?.id ?? null,
      datasetName: ds?.name ?? snapshot.activeDatasetName,
      configSummary: `${config.scenario} · ${config.participants} participants · vol ${config.volatilityPct}% · ${config.arrivalRateMs}ms arrival`,
      keyMetrics: {
        Scenario: config.scenario,
        Participants: config.participants,
        'Buy Bias': `${(config.buyBias * 100).toFixed(0)}%`,
        'Volatility %': config.volatilityPct,
        'Market Ratio': `${(config.marketOrderRatio * 100).toFixed(0)}%`,
      },
      findings: [
        `Launched ${config.durationSeconds}s live order-flow simulation with ${config.participants} autonomous participants.`,
        `Incoming order interval set to ${config.arrivalRateMs}ms with ${(config.marketOrderRatio * 100).toFixed(0)}% market orders.`,
      ],
    });
  };

  const exportCsv = () => {
    downloadCsv(
      `exchangex-simulation-${config.scenario.toLowerCase()}.csv`,
      ['Step', 'Time', 'Price', 'Mid Price', 'VWAP', 'Spread', 'Volume', 'Imbalance', 'Order Flow'],
      snapshot.priceSeries.map((p) => [
        p.index,
        p.label,
        p.price,
        p.midPrice ?? '',
        p.vwap ?? '',
        p.spread,
        p.volume,
        p.imbalance,
        p.orderFlow,
      ])
    );
  };

  const exportPdf = () => {
    exportPdfReport({
      filename: `exchangex-simulation-${config.scenario.toLowerCase()}.pdf`,
      title: `Market Simulation Report — ${config.name}`,
      datasetName: snapshot.activeDatasetName,
      configItems: [
        { label: 'Scenario', value: config.scenario },
        { label: 'Participants', value: String(config.participants) },
        { label: 'Volatility (%)', value: String(config.volatilityPct) },
        { label: 'Buy Flow Bias', value: `${(config.buyBias * 100).toFixed(0)}%` },
        { label: 'Arrival Rate', value: `${config.arrivalRateMs} ms / order` },
        { label: 'Market Order Ratio', value: `${(config.marketOrderRatio * 100).toFixed(0)}%` },
        { label: 'Duration', value: `${config.durationSeconds} s` },
      ],
      metrics: [
        { label: 'Simulation State', value: simStatus.state },
        { label: 'Elapsed', value: `${simStatus.elapsedSeconds.toFixed(1)} s` },
        { label: 'Orders Generated', value: simStatus.ordersGenerated.toLocaleString() },
        { label: 'Trades Generated', value: simStatus.tradesGenerated.toLocaleString() },
        { label: 'Current Mid Price', value: snapshot.metrics.midPrice ? `$${snapshot.metrics.midPrice.toFixed(2)}` : '—' },
        { label: 'Current Spread', value: snapshot.metrics.spreadBps !== null ? `${snapshot.metrics.spreadBps.toFixed(1)} bps` : '—' },
      ],
      findings: [
        `Simulation produced ${simStatus.ordersGenerated} orders and ${simStatus.tradesGenerated} fills directly inside the authoritative order book.`,
        `Ending order-book imbalance stands at ${(snapshot.metrics.orderBookImbalance * 100).toFixed(1)}%.`,
      ],
    });
  };

  const progressPct = Math.min(100, (simStatus.elapsedSeconds / Math.max(1, simStatus.config.durationSeconds)) * 100);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Market Simulation"
        description="Configure multi-participant order flows, volatility regimes, and liquidity scenarios. Simulation orders match live in the order book and update live."
        actions={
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
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          label="Engine State"
          value={simStatus.state}
          sublabel={simStatus.runId || 'Ready to run'}
          tone={simStatus.state === 'RUNNING' ? 'positive' : simStatus.state === 'PAUSED' ? 'accent' : 'neutral'}
        />
        <KpiCard
          label="Orders Generated"
          value={simStatus.ordersGenerated.toLocaleString()}
          sublabel={`Rate ${simStatus.config.arrivalRateMs} ms/order`}
        />
        <KpiCard
          label="Trades Matched"
          value={simStatus.tradesGenerated.toLocaleString()}
          sublabel={`Live mid ${snapshot.metrics.midPrice ? `$${snapshot.metrics.midPrice.toFixed(2)}` : '—'}`}
        />
        <KpiCard
          label="Elapsed Time"
          value={`${simStatus.elapsedSeconds.toFixed(1)}s`}
          sublabel={`of ${simStatus.config.durationSeconds}s (${progressPct.toFixed(0)}%)`}
        />
      </div>

      {/* Controls & Parameters */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 ex-panel rounded-lg p-5 space-y-5">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">Scenario Preset</label>
            <div className="grid grid-cols-2 gap-2">
              {([
                ['BALANCED', 'Balanced Flow'],
                ['BULL_TREND', 'Bull Trend'],
                ['BEAR_TREND', 'Bear Trend'],
                ['VOLATILE_OPEN', 'Volatile Open'],
                ['LOW_LIQUIDITY', 'Low Liquidity'],
                ['MEAN_REVERTING', 'Mean Reverting'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyScenario(key)}
                  className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors cursor-pointer ${
                    config.scenario === key
                      ? 'bg-orange-500/15 border-orange-500/50 text-orange-300'
                      : 'bg-slate-50 dark:bg-[#090C12] border-slate-200 dark:border-white/8 text-slate-600 dark:text-slate-300 hover:border-white/20'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Scenario Name</label>
              <input
                type="text"
                value={config.name}
                onChange={(e) => setConfig({ ...config, name: e.target.value })}
                className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 text-xs text-slate-900 dark:text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Participants</span>
                  <span className="font-mono text-white tabular-nums">{config.participants}</span>
                </label>
                <input
                  type="range"
                  min={2}
                  max={40}
                  value={config.participants}
                  onChange={(e) => setConfig({ ...config, participants: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
              </div>

              <div>
                <label className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Volatility (%)</span>
                  <span className="font-mono text-white tabular-nums">{config.volatilityPct.toFixed(2)}%</span>
                </label>
                <input
                  type="range"
                  min={0.05}
                  max={2.0}
                  step={0.05}
                  value={config.volatilityPct}
                  onChange={(e) => setConfig({ ...config, volatilityPct: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
              </div>

              <div>
                <label className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Buy Flow Bias</span>
                  <span className="font-mono text-white tabular-nums">{Math.round(config.buyBias * 100)}%</span>
                </label>
                <input
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.01}
                  value={config.buyBias}
                  onChange={(e) => setConfig({ ...config, buyBias: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
              </div>

              <div>
                <label className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Market Order %</span>
                  <span className="font-mono text-white tabular-nums">{Math.round(config.marketOrderRatio * 100)}%</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.02}
                  value={config.marketOrderRatio}
                  onChange={(e) => setConfig({ ...config, marketOrderRatio: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
              </div>

              <div>
                <label className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Arrival Rate</span>
                  <span className="font-mono text-white tabular-nums">{config.arrivalRateMs} ms</span>
                </label>
                <input
                  type="range"
                  min={120}
                  max={1500}
                  step={20}
                  value={config.arrivalRateMs}
                  onChange={(e) => setConfig({ ...config, arrivalRateMs: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
              </div>

              <div>
                <label className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Duration (sec)</span>
                  <span className="font-mono text-white tabular-nums">{config.durationSeconds}s</span>
                </label>
                <input
                  type="range"
                  min={15}
                  max={300}
                  step={15}
                  value={config.durationSeconds}
                  onChange={(e) => setConfig({ ...config, durationSeconds: Number(e.target.value) })}
                  className="w-full accent-orange-500"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-400 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={config.seedWithDataset}
                onChange={(e) => setConfig({ ...config, seedWithDataset: e.target.checked })}
                className="accent-orange-500"
              />
              Preserve current order book liquidity (off = fresh ladder seed)
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/8">
            {simStatus.state === 'RUNNING' ? (
              <button
                type="button"
                onClick={() => onControl('pause')}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
            ) : simStatus.state === 'PAUSED' ? (
              <button
                type="button"
                onClick={() => onControl('resume')}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Resume
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStart}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Start Simulation
              </button>
            )}
            <button
              type="button"
              onClick={() => onControl('reset', config)}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 bg-white/6 hover:bg-white/12 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleSavePreset}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 bg-violet-500/12 hover:bg-violet-500/20 rounded-md cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
          </div>

          {customPresets.length > 0 && (
            <div className="pt-3 border-t border-white/8">
              <div className="text-[11px] font-medium text-slate-500 mb-2">Saved Custom Scenarios</div>
              <div className="flex flex-wrap gap-2">
                {customPresets.map((p, idx) => (
                  <button
                    key={`${p.name}-${idx}`}
                    type="button"
                    onClick={() => setConfig({ ...p })}
                    className="px-2.5 py-1 text-[11px] text-slate-300 bg-white/6 hover:bg-white/12 rounded cursor-pointer"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Price & Spread Evolution */}
        <div className="xl:col-span-7 space-y-5">
          <div className="ex-panel rounded-lg p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Simulated Mid-Price &amp; Trade Execution Path
                </h3>
                <p className="text-xs text-slate-500">Live updates driven by matching-engine ticks</p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {progressPct.toFixed(0)}% elapsed
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/8 overflow-hidden mb-4">
              <div className="h-full bg-orange-500 transition-all duration-300" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={snapshot.priceSeries} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="label" tick={{ fill: '#687285', fontSize: 10 }} minTickGap={26} />
                  <YAxis domain={['auto', 'auto']} tick={{ fill: '#687285', fontSize: 10 }} width={60} tickFormatter={(v) => `$${Number(v).toFixed(2)}`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0D1017',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 6,
                      fontSize: 11,
                      color: '#F1F4F9',
                    }}
                  />
                  <Area type="monotone" dataKey="price" name="Trade Price" stroke="#f97316" fill="rgba(249,115,22,0.14)" strokeWidth={1.8} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="ex-panel rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              Bid-Ask Spread Dynamics ($)
            </h3>
            <p className="text-xs text-slate-500 mb-4">Liquidity resilience across simulated bursts</p>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={snapshot.priceSeries} margin={{ top: 4, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="label" tick={{ fill: '#687285', fontSize: 10 }} minTickGap={26} />
                  <YAxis tick={{ fill: '#687285', fontSize: 10 }} width={48} tickFormatter={(v) => `$${Number(v).toFixed(2)}`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0D1017',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 6,
                      fontSize: 11,
                      color: '#F1F4F9',
                    }}
                  />
                  <Area type="stepAfter" dataKey="spread" name="Spread ($)" stroke="#7c3aed" fill="rgba(124,58,237,0.16)" strokeWidth={1.6} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
