import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileText, FlaskConical } from 'lucide-react';
import { DatasetMetadata, HistoricalReport, QuantExperimentResult } from '../../shared/types';
import { runQuantExperiment } from '../../engine/quantAnalytics';
import { EmptyState, KpiCard, SectionHeader } from '../ui/Primitives';
import { downloadCsv, exportPdfReport } from '../../utils/exporters';

interface QuantResearchViewProps {
  datasets: DatasetMetadata[];
  activeDatasetId: string | null;
  experiments: QuantExperimentResult[];
  onSaveExperiment: (exp: QuantExperimentResult) => void;
  onAddReport: (report: HistoricalReport) => void;
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

export function QuantResearchView({
  datasets,
  activeDatasetId,
  experiments,
  onSaveExperiment,
  onAddReport,
  onNotify,
}: QuantResearchViewProps) {
  const [selectedDsId, setSelectedDsId] = useState<string>(activeDatasetId || datasets[0]?.id || '');
  const [modelType, setModelType] = useState<QuantExperimentResult['modelType']>('DUAL_SIGNAL_OLS');
  const [trainRatio, setTrainRatio] = useState<number>(0.7);
  const [horizonTicks, setHorizonTicks] = useState<number>(5);
  const [expName, setExpName] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [activeExpId, setActiveExpId] = useState<string | null>(experiments[0]?.id ?? null);

  const currentExp = experiments.find((e) => e.id === activeExpId) ?? experiments[0] ?? null;

  const handleRun = () => {
    const ds = datasets.find((d) => d.id === selectedDsId) ?? datasets[0];
    if (!ds) {
      onNotify('error', 'Select or upload a dataset before running research.');
      return;
    }
    setRunning(true);
    try {
      const result = runQuantExperiment({
        name: expName || `${modelType.replace(/_/g, ' ')} — ${ds.symbol}`,
        datasetId: ds.id,
        datasetName: ds.name,
        rows: ds.rows,
        modelType,
        trainRatio,
        horizonTicks,
      });
      onSaveExperiment(result);
      setActiveExpId(result.id);
      onAddReport({
        id: `RPT-QNT-${result.id}`,
        timestamp: result.timestamp,
        type: 'QUANT_RESEARCH',
        title: `Quant Experiment: ${result.name}`,
        datasetId: ds.id,
        datasetName: ds.name,
        configSummary: `${result.modelType} · Split ${Math.round(result.trainRatio * 100)}/${Math.round((1 - result.trainRatio) * 100)} · Horizon +${result.horizonTicks} ticks`,
        keyMetrics: {
          'Dir. Accuracy': `${result.metrics.directionalAccuracy}%`,
          'Baseline Acc.': `${result.metrics.baselineAccuracy}%`,
          MAE: result.metrics.mae,
          RMSE: result.metrics.rmse,
          'Avg Spread (bps)': result.summaryMetrics.avgSpreadBps,
        },
        findings: [
          `Out-of-sample directional accuracy achieved ${result.metrics.directionalAccuracy}% vs majority-class baseline ${result.metrics.baselineAccuracy}% across ${result.testCount} held-out ticks.`,
          `Measured Kyle's lambda price impact slope is ${result.summaryMetrics.kyleLambda.toFixed(5)} bps/share with effective spread ${result.summaryMetrics.effectiveSpreadBps.toFixed(2)} bps.`,
        ],
        payload: result,
      });
      onNotify('success', `Completed experiment "${result.name}" on ${result.sampleCount} observations.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Experiment failed.');
    } finally {
      setRunning(false);
    }
  };

  const exportCsv = () => {
    if (!currentExp) return;
    downloadCsv(
      `exchangex-quant-${currentExp.id.toLowerCase()}.csv`,
      ['Test Index', 'Actual Return (bps)', 'Predicted Return (bps)', 'Baseline (bps)', 'OBI', 'OFI'],
      currentExp.predictions.map((p) => [p.index, p.actual, p.predicted, p.baseline, p.obi, p.ofi])
    );
  };

  const exportPdf = () => {
    if (!currentExp) return;
    exportPdfReport({
      filename: `exchangex-quant-${currentExp.id.toLowerCase()}.pdf`,
      title: `Quantitative Research Report — ${currentExp.name}`,
      datasetName: currentExp.datasetName,
      configItems: [
        { label: 'Model', value: currentExp.modelType },
        { label: 'Train / Test Split', value: `${currentExp.trainCount} / ${currentExp.testCount} (${Math.round(currentExp.trainRatio * 100)}% train)` },
        { label: 'Forecast Horizon', value: `+${currentExp.horizonTicks} ticks` },
      ],
      metrics: [
        { label: 'Directional Accuracy', value: `${currentExp.metrics.directionalAccuracy}%` },
        { label: 'Baseline Accuracy', value: `${currentExp.metrics.baselineAccuracy}%` },
        { label: 'MAE (bps)', value: String(currentExp.metrics.mae) },
        { label: 'RMSE (bps)', value: String(currentExp.metrics.rmse) },
        { label: 'R² (Out-of-Sample)', value: String(currentExp.metrics.rSquared) },
        { label: 'F1 Score', value: `${currentExp.metrics.f1Score}%` },
        { label: 'Avg Spread', value: `${currentExp.summaryMetrics.avgSpreadBps} bps` },
        { label: 'Kyle’s Lambda', value: `${currentExp.summaryMetrics.kyleLambda} bps/sh` },
      ],
      findings: [
        `Strict chronological train/test separation prevents look-ahead leakage across ${currentExp.sampleCount} reconstructed book snapshots.`,
        `Average order-book imbalance was ${(currentExp.summaryMetrics.avgObi * 100).toFixed(2)}% with realized volatility ${currentExp.summaryMetrics.realizedVolatilityPct.toFixed(3)}%.`,
      ],
      table: {
        title: 'Estimated Model Coefficients',
        headers: ['Feature', 'Weight', 'Std. Error'],
        rows: currentExp.coefficients.map((c) => [c.feature, c.weight.toFixed(4), c.stdError.toFixed(4)]),
      },
      secondaryTable: {
        title: 'Book-Walking Price Impact Curve',
        headers: ['Order Qty', 'Buy Impact (bps)', 'Sell Impact (bps)', 'Avg Slippage (bps)'],
        rows: currentExp.impactCurve.map((i) => [i.qty, i.buyImpactBps, i.sellImpactBps, i.avgSlippageBps]),
      },
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Quantitative Research Lab"
        description="Replay any dataset to compute microstructure statistics, price-impact curves, and out-of-sample predictive models with chronological train/test splits."
        actions={
          currentExp && (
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

      {/* Experiment Runner Bar */}
      <div className="ex-panel rounded-lg p-5">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4 items-end">
          <div className="xl:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">Dataset</label>
            <select
              value={selectedDsId}
              onChange={(e) => setSelectedDsId(e.target.value)}
              className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 text-xs text-slate-900 dark:text-white focus:border-orange-500 focus:outline-none"
            >
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.rowCount} rows)
                </option>
              ))}
            </select>
          </div>

          <div className="xl:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">Model Architecture</label>
            <select
              value={modelType}
              onChange={(e) => setModelType(e.target.value as QuantExperimentResult['modelType'])}
              className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 text-xs text-slate-900 dark:text-white focus:border-orange-500 focus:outline-none"
            >
              <option value="DUAL_SIGNAL_OLS">Multi-Factor OLS (OBI + OFI + Lag)</option>
              <option value="OBI_LINEAR">OBI Linear Regression</option>
              <option value="AR1_MIDPRICE">AR(1) Mid-Price Baseline</option>
              <option value="OFI_LOGISTIC">OFI + OBI Logistic Classifier</option>
            </select>
          </div>

          <div className="xl:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Train Split ({Math.round(trainRatio * 100)}%)</label>
            <input
              type="range"
              min={0.55}
              max={0.85}
              step={0.05}
              value={trainRatio}
              onChange={(e) => setTrainRatio(Number(e.target.value))}
              className="w-full accent-orange-500 h-9"
            />
          </div>

          <div className="xl:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Horizon (ticks)</label>
            <input
              type="number"
              min={1}
              max={20}
              value={horizonTicks}
              onChange={(e) => setHorizonTicks(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 font-mono text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="xl:col-span-2">
            <button
              type="button"
              disabled={running}
              onClick={handleRun}
              className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-60 rounded-md cursor-pointer"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {running ? 'Running...' : 'Run Experiment'}
            </button>
          </div>
        </div>
        <div className="mt-3">
          <input
            type="text"
            value={expName}
            onChange={(e) => setExpName(e.target.value)}
            placeholder="Optional experiment label (e.g., OBI Horizon-5 Equity Test)"
            className="w-full sm:w-96 h-8 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-200 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      {!currentExp ? (
        <EmptyState
          title="No quantitative experiments run yet"
          description="Select a dataset and model above to compute real microstructure features, price impact curves, and out-of-sample evaluation metrics."
          actionLabel="Run First Experiment"
          onAction={handleRun}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KpiCard
              label="Directional Accuracy"
              value={`${currentExp.metrics.directionalAccuracy.toFixed(1)}%`}
              sublabel={`Baseline ${currentExp.metrics.baselineAccuracy.toFixed(1)}%`}
              tone={currentExp.metrics.directionalAccuracy >= currentExp.metrics.baselineAccuracy ? 'positive' : 'negative'}
            />
            <KpiCard
              label="Test MAE / RMSE"
              value={`${currentExp.metrics.mae.toFixed(2)} / ${currentExp.metrics.rmse.toFixed(2)}`}
              sublabel={`bps · ${currentExp.testCount} held-out ticks`}
            />
            <KpiCard
              label="Out-of-Sample R²"
              value={currentExp.metrics.rSquared.toFixed(3)}
              sublabel={`F1 ${currentExp.metrics.f1Score.toFixed(1)}% · Prec ${currentExp.metrics.precision.toFixed(1)}%`}
            />
            <KpiCard
              label="Avg Spread / Eff. Spread"
              value={`${currentExp.summaryMetrics.avgSpreadBps.toFixed(1)} bps`}
              sublabel={`Effective ${currentExp.summaryMetrics.effectiveSpreadBps.toFixed(1)} bps`}
            />
            <KpiCard
              label="Kyle’s Lambda"
              value={currentExp.summaryMetrics.kyleLambda.toFixed(5)}
              sublabel="bps price impact / share"
            />
            <KpiCard
              label="Average OBI"
              value={`${(currentExp.summaryMetrics.avgObi * 100).toFixed(2)}%`}
              sublabel={`Avg OFI ${(currentExp.summaryMetrics.avgOfi * 100).toFixed(2)}%`}
            />
            <KpiCard
              label="Average Depth"
              value={currentExp.summaryMetrics.avgDepth.toLocaleString()}
              sublabel="Top book shares"
            />
            <KpiCard
              label="Realized Volatility"
              value={`${currentExp.summaryMetrics.realizedVolatilityPct.toFixed(2)}%`}
              sublabel={`VWAP dev ${currentExp.summaryMetrics.vwapDeviationBps.toFixed(1)} bps`}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-7 ex-panel rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                Out-of-Sample Actual vs Predicted Return (bps)
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Evaluated strictly on the held-out chronological test window ({currentExp.testCount} ticks)
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={currentExp.predictions} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="index" tick={{ fill: '#687285', fontSize: 10 }} />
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
                    <Line type="monotone" dataKey="actual" name="Actual (bps)" stroke="#94a3b8" strokeWidth={1.6} dot={false} />
                    <Line type="monotone" dataKey="predicted" name="Model Pred." stroke="#f97316" strokeWidth={1.8} dot={false} />
                    <Line type="monotone" dataKey="baseline" name="Baseline" stroke="#7c3aed" strokeWidth={1.3} dot={false} strokeDasharray="4 3" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-5 ex-panel rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                Book-Walking Price Impact Curve
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Simulated slippage (bps) sweeping the ending order book
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={currentExp.impactCurve} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="qty" tick={{ fill: '#687285', fontSize: 10 }} tickFormatter={(v) => `${v}sh`} />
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
                    <Area type="monotone" dataKey="buyImpactBps" name="Buy Impact (bps)" stroke="#10b981" fill="rgba(16,185,129,0.16)" strokeWidth={1.7} />
                    <Area type="monotone" dataKey="sellImpactBps" name="Sell Impact (bps)" stroke="#f43f5e" fill="rgba(244,63,94,0.16)" strokeWidth={1.7} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5 ex-panel rounded-lg p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Estimated Coefficients
              </h3>
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-white/8">
                  <tr>
                    <th className="py-2 text-left font-medium">Feature</th>
                    <th className="py-2 text-right font-medium">Weight</th>
                    <th className="py-2 text-right font-medium">Std. Err</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                  {currentExp.coefficients.map((c) => (
                    <tr key={c.feature}>
                      <td className="py-2 font-sans text-slate-300">{c.feature}</td>
                      <td className="py-2 text-right text-white">{c.weight.toFixed(4)}</td>
                      <td className="py-2 text-right text-slate-500">{c.stdError.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="xl:col-span-7 ex-panel rounded-lg p-5 overflow-x-auto">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Experiment Comparison History ({experiments.length})
              </h3>
              <table className="w-full text-xs">
                <thead className="text-slate-500 border-b border-white/8">
                  <tr>
                    <th className="py-2 px-2 text-left font-medium">Experiment</th>
                    <th className="py-2 px-2 text-left font-medium">Dataset</th>
                    <th className="py-2 px-2 text-right font-medium">Acc.</th>
                    <th className="py-2 px-2 text-right font-medium">Base</th>
                    <th className="py-2 px-2 text-right font-medium">RMSE</th>
                    <th className="py-2 px-2 text-right font-medium">R²</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                  {experiments.map((e) => (
                    <tr
                      key={e.id}
                      onClick={() => setActiveExpId(e.id)}
                      className={`cursor-pointer hover:bg-white/5 ${
                        e.id === currentExp.id ? 'bg-orange-500/10' : ''
                      }`}
                    >
                      <td className="py-2 px-2 font-sans text-slate-200">{e.name}</td>
                      <td className="py-2 px-2 font-sans text-slate-400 truncate max-w-[140px]">{e.datasetName}</td>
                      <td className="py-2 px-2 text-right text-emerald-400">{e.metrics.directionalAccuracy.toFixed(1)}%</td>
                      <td className="py-2 px-2 text-right text-slate-400">{e.metrics.baselineAccuracy.toFixed(1)}%</td>
                      <td className="py-2 px-2 text-right text-slate-200">{e.metrics.rmse.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{e.metrics.rSquared.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
