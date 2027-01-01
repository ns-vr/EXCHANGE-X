import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileText, Play, RotateCcw, Square, StepForward } from 'lucide-react';
import { EngineSnapshot, HistoricalReport, MarketMakingConfig, MarketMakingState } from '../../shared/types';
import { KpiCard, SectionHeader } from '../ui/Primitives';
import { downloadCsv, exportPdfReport } from '../../utils/exporters';

interface MarketMakingViewProps {
  snapshot: EngineSnapshot;
  mmState: MarketMakingState;
  onUpdateConfig: (cfg: Partial<MarketMakingConfig>) => Promise<void>;
  onStep: () => Promise<void>;
  onReset: () => Promise<void>;
  onAddReport: (report: HistoricalReport) => void;
}

export function MarketMakingView({
  snapshot,
  mmState,
  onUpdateConfig,
  onStep,
  onReset,
  onAddReport,
}: MarketMakingViewProps) {
  const [draft, setDraft] = useState<MarketMakingConfig>(() => ({ ...mmState.config }));

  const toggleStrategy = async () => {
    const nextEnabled = !mmState.config.enabled;
    await onUpdateConfig({ ...draft, enabled: nextEnabled });
    if (nextEnabled) {
      onAddReport({
        id: `RPT-MM-${Date.now().toString(36).toUpperCase()}`,
        timestamp: Date.now(),
        type: 'MARKET_MAKING',
        title: `Market Making (${draft.spreadBps} bps spread)`,
        datasetId: snapshot.activeDatasetId,
        datasetName: snapshot.activeDatasetName,
        configSummary: `Size ${draft.quoteSize} · Max Inv ${draft.maxInventory} · Skew ${draft.skewFactor} bps/sh`,
        keyMetrics: {
          'Spread (bps)': draft.spreadBps,
          'Quote Size': draft.quoteSize,
          'Max Inventory': draft.maxInventory,
          'Total P&L': `$${mmState.totalPnl.toFixed(2)}`,
        },
        findings: [
          `Automated quoting activated for participant ${draft.participantId} with inventory-skewed bid/ask pricing.`,
        ],
      });
    }
  };

  const applyParams = async () => {
    await onUpdateConfig({ ...draft, enabled: mmState.config.enabled });
  };

  const exportCsv = () => {
    downloadCsv(
      'exchangex-market-making-curve.csv',
      ['Step', 'Time', 'Realized PnL', 'Unrealized PnL', 'Total PnL', 'Inventory', 'Mid Price', 'Spread Captured'],
      mmState.equityCurve.map((pt) => [
        pt.step,
        pt.label,
        pt.realizedPnl,
        pt.unrealizedPnl,
        pt.totalPnl,
        pt.inventory,
        pt.midPrice,
        pt.spreadCaptured,
      ])
    );
  };

  const exportPdf = () => {
    exportPdfReport({
      filename: 'exchangex-market-making-report.pdf',
      title: 'Automated Market-Making Performance Report',
      datasetName: snapshot.activeDatasetName,
      configItems: [
        { label: 'Target Spread', value: `${mmState.config.spreadBps} bps` },
        { label: 'Quote Size', value: `${mmState.config.quoteSize} shares` },
        { label: 'Max Inventory Limit', value: `±${mmState.config.maxInventory} shares` },
        { label: 'Inventory Skew Factor', value: `${mmState.config.skewFactor} bps / unit` },
        { label: 'Requote Threshold', value: `${mmState.config.requoteThresholdBps} bps` },
      ],
      metrics: [
        { label: 'Realised P&L', value: `$${mmState.realizedPnl.toFixed(2)}` },
        { label: 'Unrealised P&L', value: `$${mmState.unrealizedPnl.toFixed(2)}` },
        { label: 'Total P&L', value: `$${mmState.totalPnl.toFixed(2)}` },
        { label: 'Inventory Exposure', value: `${mmState.inventory} shares` },
        { label: 'Fill Rate', value: `${mmState.fillRate.toFixed(1)}%` },
        { label: 'Spread Captured', value: `$${mmState.spreadCaptured.toFixed(2)}` },
        { label: 'Adverse Selection', value: `$${mmState.adverseSelection.toFixed(2)}` },
        { label: 'Max Drawdown', value: `$${mmState.maxDrawdown.toFixed(2)}` },
      ],
      findings: [
        `Strategy posted ${mmState.quotesPlaced} quotes, cancelled/replaced ${mmState.quotesCancelled}, and received ${mmState.fillsCount} fills.`,
        `Net mark-to-market performance reflects actual executions in the live order book with zero synthetic P&L overrides.`,
      ],
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Market-Making Simulator"
        description="Automated two-sided quoting with dynamic spread control, inventory skewing, quote cancel/replace, and realized vs unrealized P&L tied to real fills."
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
          label="Realised P&L"
          value={`${mmState.realizedPnl >= 0 ? '+' : ''}$${mmState.realizedPnl.toFixed(2)}`}
          sublabel={`Total $${mmState.totalPnl.toFixed(2)}`}
          tone={mmState.realizedPnl > 0 ? 'positive' : mmState.realizedPnl < 0 ? 'negative' : 'neutral'}
        />
        <KpiCard
          label="Unrealised P&L"
          value={`${mmState.unrealizedPnl >= 0 ? '+' : ''}$${mmState.unrealizedPnl.toFixed(2)}`}
          sublabel={`Avg entry $${mmState.avgEntryPrice.toFixed(2)}`}
          tone={mmState.unrealizedPnl > 0 ? 'positive' : mmState.unrealizedPnl < 0 ? 'negative' : 'neutral'}
        />
        <KpiCard
          label="Inventory Exposure"
          value={`${mmState.inventory > 0 ? '+' : ''}${mmState.inventory}`}
          sublabel={`Limit ±${mmState.config.maxInventory} sh`}
          tone={Math.abs(mmState.inventory) > mmState.config.maxInventory * 0.75 ? 'accent' : 'neutral'}
        />
        <KpiCard
          label="Fill Rate"
          value={`${mmState.fillRate.toFixed(1)}%`}
          sublabel={`${mmState.fillsCount} fills / ${mmState.quotesPlaced} quotes`}
        />
        <KpiCard
          label="Spread Captured"
          value={`$${mmState.spreadCaptured.toFixed(2)}`}
          sublabel="Half-spread at fill vs mid"
          tone="positive"
        />
        <KpiCard
          label="Adverse Selection"
          value={`$${mmState.adverseSelection.toFixed(2)}`}
          sublabel="Post-fill slippage cost"
          tone={mmState.adverseSelection > 0 ? 'negative' : 'neutral'}
        />
        <KpiCard
          label="Max Drawdown"
          value={`$${mmState.maxDrawdown.toFixed(2)}`}
          sublabel={`Peak $${mmState.peakPnl.toFixed(2)}`}
        />
        <KpiCard
          label="Active Quotes"
          value={
            mmState.activeBidPrice || mmState.activeAskPrice
              ? `${mmState.activeBidPrice?.toFixed(2) ?? '—'} / ${mmState.activeAskPrice?.toFixed(2) ?? '—'}`
              : 'Flat'
          }
          sublabel={`${mmState.quotesCancelled} cancelled / replaced`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-4 ex-panel rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Strategy Parameters
            </h3>
            <span className={`text-xs font-medium ${mmState.config.enabled ? 'text-emerald-400' : 'text-slate-500'}`}>
              {mmState.config.enabled ? 'Quoting Active' : 'Paused'}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Target Spread (bps)</span>
                <span className="font-mono text-white tabular-nums">{draft.spreadBps} bps</span>
              </label>
              <input
                type="range"
                min={2}
                max={80}
                value={draft.spreadBps}
                onChange={(e) => setDraft({ ...draft, spreadBps: Number(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </div>

            <div>
              <label className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Quote Size (shares)</span>
                <span className="font-mono text-white tabular-nums">{draft.quoteSize}</span>
              </label>
              <input
                type="range"
                min={10}
                max={400}
                step={10}
                value={draft.quoteSize}
                onChange={(e) => setDraft({ ...draft, quoteSize: Number(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </div>

            <div>
              <label className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Max Inventory</span>
                <span className="font-mono text-white tabular-nums">{draft.maxInventory} sh</span>
              </label>
              <input
                type="range"
                min={100}
                max={3000}
                step={50}
                value={draft.maxInventory}
                onChange={(e) => setDraft({ ...draft, maxInventory: Number(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </div>

            <div>
              <label className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Inventory Skew (bps/sh)</span>
                <span className="font-mono text-white tabular-nums">{draft.skewFactor.toFixed(2)}</span>
              </label>
              <input
                type="range"
                min={0}
                max={0.4}
                step={0.01}
                value={draft.skewFactor}
                onChange={(e) => setDraft({ ...draft, skewFactor: Number(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </div>

            <div>
              <label className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Requote Threshold (bps)</span>
                <span className="font-mono text-white tabular-nums">{draft.requoteThresholdBps} bps</span>
              </label>
              <input
                type="range"
                min={1}
                max={30}
                value={draft.requoteThresholdBps}
                onChange={(e) => setDraft({ ...draft, requoteThresholdBps: Number(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-white/8 space-y-2">
            <button
              type="button"
              onClick={toggleStrategy}
              className={`w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white rounded-md cursor-pointer ${
                mmState.config.enabled ? 'bg-rose-600 hover:bg-rose-700' : 'bg-orange-500 hover:bg-orange-600'
              }`}
            >
              {mmState.config.enabled ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {mmState.config.enabled ? 'Stop Automated Quoting' : 'Enable Automated Quoting'}
            </button>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={applyParams}
                className="h-8 text-xs font-medium text-slate-200 bg-white/6 hover:bg-white/12 rounded-md cursor-pointer"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={onStep}
                className="h-8 inline-flex items-center justify-center gap-1 text-xs font-medium text-violet-300 bg-violet-500/12 hover:bg-violet-500/20 rounded-md cursor-pointer"
              >
                <StepForward className="w-3 h-3" />
                Step
              </button>
              <button
                type="button"
                onClick={onReset}
                className="h-8 inline-flex items-center justify-center gap-1 text-xs font-medium text-slate-300 bg-white/6 hover:bg-white/12 rounded-md cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Tip: Enable automated quoting here, then start a Market Simulation or submit crossing
            orders from the Order Book to observe inventory skewing and fills in real time.
          </p>
        </div>

        <div className="xl:col-span-8 space-y-5">
          <div className="ex-panel rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              Realised, Unrealised &amp; Total P&amp;L ($)
            </h3>
            <p className="text-xs text-slate-500 mb-4">Updated on every quote cycle and counter-party fill</p>
            <div className="h-60 w-full">
              {mmState.equityCurve.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={mmState.equityCurve} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="label" tick={{ fill: '#687285', fontSize: 10 }} minTickGap={20} />
                    <YAxis tick={{ fill: '#687285', fontSize: 10 }} width={56} tickFormatter={(v) => `$${v}`} />
                    <ReferenceLine y={0} stroke="rgba(148,163,184,0.35)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0D1017',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 6,
                        fontSize: 11,
                        color: '#F1F4F9',
                      }}
                    />
                    <Line type="monotone" dataKey="totalPnl" name="Total P&L" stroke="#f97316" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="realizedPnl" name="Realised" stroke="#10b981" strokeWidth={1.6} dot={false} />
                    <Line type="monotone" dataKey="unrealizedPnl" name="Unrealised" stroke="#a78bfa" strokeWidth={1.4} dot={false} strokeDasharray="4 2" />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  Enable Automated Quoting or click Step to begin recording P&amp;L history.
                </div>
              )}
            </div>
          </div>

          <div className="ex-panel rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              Inventory Exposure Over Time (shares)
            </h3>
            <p className="text-xs text-slate-500 mb-4">Skew shifts bid/ask mid down when long and up when short</p>
            <div className="h-44 w-full">
              {mmState.equityCurve.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={mmState.equityCurve} margin={{ top: 4, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="label" tick={{ fill: '#687285', fontSize: 10 }} minTickGap={20} />
                    <YAxis tick={{ fill: '#687285', fontSize: 10 }} width={48} />
                    <ReferenceLine y={0} stroke="rgba(148,163,184,0.35)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0D1017',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 6,
                        fontSize: 11,
                        color: '#F1F4F9',
                      }}
                    />
                    <Area type="stepAfter" dataKey="inventory" name="Inventory" stroke="#7c3aed" fill="rgba(124,58,237,0.22)" strokeWidth={1.6} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No inventory snapshots recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
