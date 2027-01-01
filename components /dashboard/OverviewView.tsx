import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ComposedChart,
  ReferenceLine,
} from 'recharts';
import { ArrowUpDown, Download, FileText, Search } from 'lucide-react';
import { EngineSnapshot } from '../../shared/types';
import { KpiCard, SectionHeader } from '../ui/Primitives';
import { downloadCsv, exportPdfReport } from '../../utils/exporters';

interface OverviewViewProps {
  snapshot: EngineSnapshot;
  onQuickNavigate: (section: 'orderbook' | 'simulation' | 'datasets' | 'quant') => void;
}

export function OverviewView({ snapshot, onQuickNavigate }: OverviewViewProps) {
  const m = snapshot.metrics;
  const [search, setSearch] = useState('');
  const [sortAsc, setSortAsc] = useState(false);

  const depthData = useMemo(() => {
    const bidsRev = [...snapshot.bids].reverse();
    const asks = snapshot.asks;
    const points: Array<{ price: number; bidDepth: number | null; askDepth: number | null }> = [];
    for (const b of bidsRev) {
      points.push({ price: b.price, bidDepth: b.cumulativeQuantity, askDepth: null });
    }
    for (const a of asks) {
      points.push({ price: a.price, bidDepth: null, askDepth: a.cumulativeQuantity });
    }
    return points;
  }, [snapshot.bids, snapshot.asks]);

  const filteredTrades = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = snapshot.trades.filter((t) => {
      if (!q) return true;
      return (
        t.tradeId.toLowerCase().includes(q) ||
        t.buyOrderId.toLowerCase().includes(q) ||
        t.sellOrderId.toLowerCase().includes(q) ||
        t.buyerParticipantId.toLowerCase().includes(q) ||
        t.sellerParticipantId.toLowerCase().includes(q)
      );
    });
    return sortAsc ? [...base].sort((a, b) => a.price - b.price) : [...base].sort((a, b) => b.sequence - a.sequence);
  }, [snapshot.trades, search, sortAsc]);

  const handleExportCsv = () => {
    downloadCsv(
      `exchangex-overview-trades-${snapshot.symbol.toLowerCase()}.csv`,
      ['Trade ID', 'Timestamp', 'Price', 'Quantity', 'Aggressor', 'Buy Order', 'Sell Order', 'Buyer', 'Seller', 'Latency (us)'],
      snapshot.trades.map((t) => [
        t.tradeId,
        new Date(t.timestamp).toISOString(),
        t.price.toFixed(4),
        t.quantity,
        t.aggressorSide,
        t.buyOrderId,
        t.sellOrderId,
        t.buyerParticipantId,
        t.sellerParticipantId,
        t.latencyUs,
      ])
    );
  };

  const handleExportPdf = () => {
    exportPdfReport({
      filename: `exchangex-overview-${snapshot.symbol.toLowerCase()}.pdf`,
      title: `Market Overview Report — ${snapshot.symbol}`,
      subtitle: 'Live snapshot of matching engine execution metrics, book liquidity, and recent trades.',
      datasetName: snapshot.activeDatasetName,
      metrics: [
        { label: 'Total Orders Processed', value: m.totalOrdersProcessed.toLocaleString() },
        { label: 'Executed Trades', value: m.executedTrades.toLocaleString() },
        { label: 'Pending Orders', value: m.pendingOrders.toLocaleString() },
        { label: 'Avg Execution Latency', value: `${m.avgExecutionLatencyUs.toFixed(2)} µs` },
        { label: 'Mid Price', value: m.midPrice ? `$${m.midPrice.toFixed(2)}` : '—' },
        { label: 'Bid-Ask Spread', value: m.spread !== null ? `$${m.spread.toFixed(2)} (${m.spreadBps?.toFixed(1) ?? 0} bps)` : '—' },
        { label: 'Trading Volume', value: m.tradingVolume.toLocaleString() },
        { label: 'Order-Book Imbalance', value: `${(m.orderBookImbalance * 100).toFixed(2)}%` },
      ],
      findings: [
        `VWAP stands at ${m.vwap ? `$${m.vwap.toFixed(2)}` : 'N/A'} across ${m.executedTrades} matched fills totaling $${m.tradingNotional.toLocaleString()} notional.`,
        `Resting liquidity holds ${m.bidDepthTotal.toLocaleString()} bid shares across ${m.activeBidLevels} levels and ${m.askDepthTotal.toLocaleString()} ask shares across ${m.activeAskLevels} levels.`,
        `Current p95 execution latency is ${m.p95LatencyUs.toFixed(2)} µs with p99 at ${m.p99LatencyUs.toFixed(2)} µs.`,
      ],
      table: {
        title: 'Recent Executed Trades',
        headers: ['Trade ID', 'Side', 'Price ($)', 'Qty', 'Buyer', 'Seller', 'Latency (µs)'],
        rows: snapshot.trades.slice(0, 30).map((t) => [
          t.tradeId,
          t.aggressorSide,
          t.price.toFixed(2),
          t.quantity,
          t.buyerParticipantId,
          t.sellerParticipantId,
          t.latencyUs.toFixed(1),
        ]),
      },
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Market Overview"
        description={`Live matching state for ${snapshot.symbol} driven by dataset "${snapshot.activeDatasetName}". All metrics update directly from engine events.`}
        actions={
          <>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 border border-slate-200 dark:border-white/10 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              Export PDF
            </button>
          </>
        }
      />

      {/* Primary 8 KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          label="Total Orders Processed"
          value={m.totalOrdersProcessed.toLocaleString()}
          sublabel={`${m.cancelledOrders} cancelled · ${m.rejectedOrders} rejected`}
          tooltip="Cumulative orders validated and processed by the FIFO matching engine."
        />
        <KpiCard
          label="Executed Trades"
          value={m.executedTrades.toLocaleString()}
          sublabel={`Notional $${(m.tradingNotional / 1000).toFixed(1)}k`}
          tooltip="Total matched fill records generated across price levels."
        />
        <KpiCard
          label="Pending Orders"
          value={m.pendingOrders.toLocaleString()}
          sublabel={`${m.activeBidLevels} bid / ${m.activeAskLevels} ask levels`}
          tooltip="Active resting limit orders currently waiting in the order book."
        />
        <KpiCard
          label="Avg Execution Latency"
          value={`${m.avgExecutionLatencyUs.toFixed(1)} µs`}
          sublabel={`p95 ${m.p95LatencyUs.toFixed(1)} µs · p99 ${m.p99LatencyUs.toFixed(1)} µs`}
          tooltip="Measured wall-clock microseconds spent matching each incoming order."
          tone="accent"
        />
        <KpiCard
          label="Market Price (Mid)"
          value={m.midPrice !== null ? `$${m.midPrice.toFixed(2)}` : '—'}
          sublabel={`Last ${m.lastPrice ? `$${m.lastPrice.toFixed(2)}` : '—'} · VWAP ${m.vwap ? `$${m.vwap.toFixed(2)}` : '—'}`}
          tooltip="Average of best bid and best ask prices."
        />
        <KpiCard
          label="Bid-Ask Spread"
          value={m.spread !== null ? `$${m.spread.toFixed(2)}` : '—'}
          sublabel={m.spreadBps !== null ? `${m.spreadBps.toFixed(1)} bps` : 'No two-sided quote'}
          tooltip="Difference between lowest ask price and highest bid price."
        />
        <KpiCard
          label="Trading Volume"
          value={m.tradingVolume.toLocaleString()}
          sublabel="Matched shares"
          tooltip="Cumulative executed quantity across all matched trades."
        />
        <KpiCard
          label="Order-Book Imbalance"
          value={`${m.orderBookImbalance >= 0 ? '+' : ''}${(m.orderBookImbalance * 100).toFixed(1)}%`}
          sublabel={m.orderBookImbalance >= 0 ? 'Bid-side tilt' : 'Ask-side tilt'}
          tone={m.orderBookImbalance > 0.05 ? 'positive' : m.orderBookImbalance < -0.05 ? 'negative' : 'neutral'}
          tooltip="(Bid Depth - Ask Depth) / (Bid Depth + Ask Depth). Positive indicates stronger buy pressure."
        />
      </div>

      {/* Price & Depth Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 ex-panel rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Price Trajectory &amp; VWAP
              </h3>
              <p className="text-xs text-slate-500">Execution price, mid-price, and cumulative VWAP</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-orange-500 inline-block" /> Price
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-violet-400 inline-block" /> VWAP
              </span>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={snapshot.priceSeries} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="label" tick={{ fill: '#687285', fontSize: 10 }} minTickGap={28} />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: '#687285', fontSize: 10 }}
                  tickFormatter={(v) => `$${Number(v).toFixed(2)}`}
                  width={62}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D1017',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 6,
                    fontSize: 11,
                    color: '#F1F4F9',
                  }}
                />
                <Line type="monotone" dataKey="price" name="Trade Price" stroke="#f97316" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="vwap" name="VWAP" stroke="#a78bfa" strokeWidth={1.6} dot={false} strokeDasharray="4 2" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 ex-panel rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Cumulative Order-Book Depth
              </h3>
              <p className="text-xs text-slate-500">Resting bid and ask liquidity by price level</p>
            </div>
            <button
              type="button"
              onClick={() => onQuickNavigate('orderbook')}
              className="text-[11px] font-medium text-orange-400 hover:text-orange-300 cursor-pointer"
            >
              Open Book
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={depthData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="price" tick={{ fill: '#687285', fontSize: 10 }} tickFormatter={(v) => `$${Number(v).toFixed(2)}`} minTickGap={22} />
                <YAxis tick={{ fill: '#687285', fontSize: 10 }} width={48} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D1017',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 6,
                    fontSize: 11,
                    color: '#F1F4F9',
                  }}
                />
                <Area type="stepAfter" dataKey="bidDepth" name="Bid Depth" stroke="#10b981" fill="rgba(16,185,129,0.22)" strokeWidth={1.8} connectNulls={false} />
                <Area type="stepBefore" dataKey="askDepth" name="Ask Depth" stroke="#f43f5e" fill="rgba(244,63,94,0.22)" strokeWidth={1.8} connectNulls={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Market Activity & Order Flow Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 ex-panel rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            Market Activity (Buy vs Sell Volume)
          </h3>
          <p className="text-xs text-slate-500 mb-4">Executed quantity grouped by aggressor side</p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={snapshot.priceSeries.slice(-40)} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="label" tick={{ fill: '#687285', fontSize: 10 }} minTickGap={24} />
                <YAxis tick={{ fill: '#687285', fontSize: 10 }} width={44} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D1017',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 6,
                    fontSize: 11,
                    color: '#F1F4F9',
                  }}
                />
                <Bar dataKey="buyVolume" name="Buy Volume" stackId="a" fill="#10b981" />
                <Bar dataKey="sellVolume" name="Sell Volume" stackId="a" fill="#f43f5e" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-6 ex-panel rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            Order-Flow &amp; Book Imbalance
          </h3>
          <p className="text-xs text-slate-500 mb-4">Normalized directional pressure (-1.0 to +1.0)</p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={snapshot.priceSeries.slice(-45)} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="label" tick={{ fill: '#687285', fontSize: 10 }} minTickGap={24} />
                <YAxis domain={[-1, 1]} tick={{ fill: '#687285', fontSize: 10 }} width={40} />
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
                <Area type="monotone" dataKey="imbalance" name="OBI" stroke="#7c3aed" fill="rgba(124,58,237,0.18)" strokeWidth={1.6} />
                <Line type="monotone" dataKey="orderFlow" name="OFI" stroke="#f97316" strokeWidth={1.7} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Executions Table + Market Statistics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 ex-panel rounded-lg p-5 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent Executions
            </h3>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter ID or participant..."
                  className="h-8 pl-8 pr-3 text-xs rounded-md bg-slate-100 dark:bg-[#090C12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-200 placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setSortAsc((s) => !s)}
                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 rounded-md cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                {sortAsc ? 'Price Asc' : 'Latest'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-[#0D1017] text-slate-500 border-b border-slate-200 dark:border-white/8">
                <tr>
                  <th className="py-2 px-2 text-left font-medium">Trade ID</th>
                  <th className="py-2 px-2 text-left font-medium">Side</th>
                  <th className="py-2 px-2 text-right font-medium">Price</th>
                  <th className="py-2 px-2 text-right font-medium">Qty</th>
                  <th className="py-2 px-2 text-left font-medium">Buyer</th>
                  <th className="py-2 px-2 text-left font-medium">Seller</th>
                  <th className="py-2 px-2 text-right font-medium">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/6 font-mono tabular-nums">
                {filteredTrades.slice(0, 40).map((t) => (
                  <tr key={t.tradeId} className="hover:bg-slate-50 dark:hover:bg-white/4">
                    <td className="py-2 px-2 text-slate-700 dark:text-slate-300">{t.tradeId}</td>
                    <td className={`py-2 px-2 font-sans font-medium ${t.aggressorSide === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {t.aggressorSide === 'BUY' ? 'Buy Agg.' : 'Sell Agg.'}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-900 dark:text-white">${t.price.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300">{t.quantity.toLocaleString()}</td>
                    <td className="py-2 px-2 text-slate-500 font-sans">{t.buyerParticipantId}</td>
                    <td className="py-2 px-2 text-slate-500 font-sans">{t.sellerParticipantId}</td>
                    <td className="py-2 px-2 text-right text-slate-500">{t.latencyUs.toFixed(1)} µs</td>
                  </tr>
                ))}
                {filteredTrades.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500 font-sans">
                      No executed trades match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-4 ex-panel rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
              Market Statistics
            </h3>
            <dl className="divide-y divide-slate-200/70 dark:divide-white/8 text-xs">
              {[
                ['Active Dataset', snapshot.activeDatasetName],
                ['Best Bid', m.bestBid !== null ? `$${m.bestBid.toFixed(2)}` : '—'],
                ['Best Ask', m.bestAsk !== null ? `$${m.bestAsk.toFixed(2)}` : '—'],
                ['VWAP', m.vwap !== null ? `$${m.vwap.toFixed(2)}` : '—'],
                ['Total Bid Depth', `${m.bidDepthTotal.toLocaleString()} sh`],
                ['Total Ask Depth', `${m.askDepthTotal.toLocaleString()} sh`],
                ['Order Flow Imbalance', `${(m.orderFlowImbalance * 100).toFixed(1)}%`],
                ['Median / p99 Latency', `${m.medianLatencyUs.toFixed(1)} / ${m.p99LatencyUs.toFixed(1)} µs`],
              ].map(([k, v]) => (
                <div key={k} className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                  <dd className="font-mono text-slate-900 dark:text-white tabular-nums truncate max-w-[190px] text-right">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-white/8 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onQuickNavigate('simulation')}
              className="py-2 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 rounded-md cursor-pointer"
            >
              Run Simulation
            </button>
            <button
              type="button"
              onClick={() => onQuickNavigate('datasets')}
              className="py-2 px-3 text-xs font-medium text-orange-400 bg-orange-500/12 hover:bg-orange-500/20 rounded-md cursor-pointer"
            >
              Switch Dataset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
