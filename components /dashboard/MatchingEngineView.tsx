import { useMemo, useState } from 'react';
import { ArrowRight, Download, FileText, RotateCcw, Search, Zap } from 'lucide-react';
import { EngineSnapshot, OrderSide, OrderType } from '../../shared/types';
import { SectionHeader } from '../ui/Primitives';
import { downloadCsv, exportPdfReport } from '../../utils/exporters';

interface MatchingEngineViewProps {
  snapshot: EngineSnapshot;
  wsConnected: boolean;
  onSubmitOrder: (order: {
    orderId?: string;
    side: OrderSide;
    type: OrderType;
    price?: number;
    quantity: number;
    participantId: string;
  }) => Promise<void>;
  onResetEngine: () => Promise<void>;
}

export function MatchingEngineView({
  snapshot,
  wsConnected,
  onSubmitOrder,
  onResetEngine,
}: MatchingEngineViewProps) {
  const [filterType, setFilterType] = useState<'ALL' | 'TRADES' | 'RESTING' | 'REJECTS'>('ALL');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const lastTrade = snapshot.trades[0] ?? null;
  const lastOrder = snapshot.recentOrders[0] ?? null;

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.events.filter((e) => {
      if (filterType === 'TRADES' && e.type !== 'ORDER_MATCHED' && e.type !== 'PARTIAL_FILL' && e.type !== 'ORDER_FILLED') {
        return false;
      }
      if (filterType === 'RESTING' && e.type !== 'ORDER_ACCEPTED') return false;
      if (filterType === 'REJECTS' && e.type !== 'ORDER_REJECTED' && e.type !== 'ORDER_CANCELLED') return false;
      if (!q) return true;
      return e.summary.toLowerCase().includes(q) || (e.orderId?.toLowerCase().includes(q) ?? false);
    });
  }, [snapshot.events, filterType, search]);

  const fireTestOrder = async (mode: 'SWEEP_BUY' | 'CROSS_SELL' | 'DUPLICATE_REJECT' | 'REST_BID') => {
    setBusy(true);
    try {
      const m = snapshot.metrics;
      if (mode === 'SWEEP_BUY') {
        await onSubmitOrder({
          side: 'BUY',
          type: 'MARKET',
          quantity: 220,
          participantId: 'TEST-SWEEP',
        });
      } else if (mode === 'CROSS_SELL') {
        const px = Math.max(0.05, Number(((m.bestBid ?? m.midPrice ?? 184) - 0.1).toFixed(2)));
        await onSubmitOrder({
          side: 'SELL',
          type: 'LIMIT',
          price: px,
          quantity: 140,
          participantId: 'TEST-CROSS',
        });
      } else if (mode === 'DUPLICATE_REJECT') {
        const existingId = lastOrder?.orderId || 'ORD-000001';
        await onSubmitOrder({
          orderId: existingId,
          side: 'BUY',
          type: 'LIMIT',
          price: m.bestBid ?? 180,
          quantity: 50,
          participantId: 'TEST-DUP',
        });
      } else {
        const px = Math.max(0.05, Number(((m.bestBid ?? m.midPrice ?? 184) - 0.25).toFixed(2)));
        await onSubmitOrder({
          side: 'BUY',
          type: 'LIMIT',
          price: px,
          quantity: 180,
          participantId: 'TEST-MAKER',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `exchangex-matching-events-${snapshot.symbol.toLowerCase()}.csv`,
      ['Event ID', 'Timestamp', 'Type', 'Order ID', 'Trade ID', 'Side', 'Price', 'Quantity', 'Latency (us)', 'Summary'],
      snapshot.events.map((e) => [
        e.eventId,
        new Date(e.timestamp).toISOString(),
        e.type,
        e.orderId || '',
        e.tradeId || '',
        e.side || '',
        e.price ?? '',
        e.quantity ?? '',
        e.latencyUs ?? '',
        e.summary,
      ])
    );
  };

  const handleExportPdf = () => {
    const m = snapshot.metrics;
    exportPdfReport({
      filename: `exchangex-matching-engine-${snapshot.symbol.toLowerCase()}.pdf`,
      title: 'Matching Engine Execution Report',
      subtitle: 'Deterministic price-time priority (FIFO) audit log and latency profile.',
      datasetName: snapshot.activeDatasetName,
      metrics: [
        { label: 'Orders Processed', value: m.totalOrdersProcessed.toLocaleString() },
        { label: 'Matched Trades', value: m.executedTrades.toLocaleString() },
        { label: 'Cancelled Orders', value: m.cancelledOrders.toLocaleString() },
        { label: 'Rejected Orders', value: m.rejectedOrders.toLocaleString() },
        { label: 'Median Latency', value: `${m.medianLatencyUs.toFixed(2)} µs` },
        { label: 'p99 Latency', value: `${m.p99LatencyUs.toFixed(2)} µs` },
      ],
      findings: [
        'All fills executed at the resting maker price under strict continuous double-auction price-time priority.',
        'Duplicate order IDs and invalid quantities are automatically rejected prior to book mutation.',
        'A C++20 reference implementation with identical FIFO semantics is bundled under /cpp/matching_engine.cpp.',
      ],
      table: {
        title: 'Engine Event Stream',
        headers: ['Event ID', 'Type', 'Summary'],
        rows: snapshot.events.slice(0, 35).map((e) => [e.eventId, e.type, e.summary]),
      },
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Matching Engine"
        description="Inspect live price-time-priority matching, partial fills across levels, validation rules, and real-time execution events."
        actions={
          <>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={onResetEngine}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Book
            </button>
          </>
        }
      />

      {/* Visual Matching Pipeline */}
      <div className="ex-panel rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Active Matching Pipeline
          </h3>
          <span className="text-xs text-slate-400">
            Live stream: {wsConnected ? 'Connected' : 'Reconnecting'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-11 gap-3 items-stretch">
          <div className="lg:col-span-3 p-4 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/8">
            <div className="text-[11px] font-medium text-slate-500 mb-2">1. Incoming Order</div>
            {lastOrder ? (
              <div className="font-mono text-xs space-y-1 tabular-nums">
                <div className="text-slate-900 dark:text-white font-semibold">{lastOrder.orderId}</div>
                <div className={lastOrder.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}>
                  {lastOrder.side} {lastOrder.type} · {lastOrder.quantity} sh
                </div>
                <div className="text-slate-400">
                  {lastOrder.type === 'LIMIT' ? `@ $${lastOrder.price.toFixed(2)}` : 'At Market'} · {lastOrder.participantId}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500">Awaiting order flow</div>
            )}
          </div>

          <div className="hidden lg:flex items-center justify-center text-slate-600">
            <ArrowRight className="w-5 h-5" />
          </div>

          <div className="lg:col-span-3 p-4 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/8">
            <div className="text-[11px] font-medium text-slate-500 mb-2">2. Top-of-Book Cross Check</div>
            <div className="font-mono text-xs space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-400">Best Bid</span>
                <span className="text-emerald-400">
                  {snapshot.metrics.bestBid ? `$${snapshot.metrics.bestBid.toFixed(2)}` : 'Empty'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Best Ask</span>
                <span className="text-rose-400">
                  {snapshot.metrics.bestAsk ? `$${snapshot.metrics.bestAsk.toFixed(2)}` : 'Empty'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Queue Rule</span>
                <span className="text-violet-400">FIFO Priority</span>
              </div>
            </div>
          </div>

          <div className="hidden lg:flex items-center justify-center text-slate-600">
            <ArrowRight className="w-5 h-5" />
          </div>

          <div className="lg:col-span-3 p-4 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/8">
            <div className="text-[11px] font-medium text-slate-500 mb-2">3. Latest Execution</div>
            {lastTrade ? (
              <div className="font-mono text-xs space-y-1 tabular-nums">
                <div className="text-orange-400 font-semibold">{lastTrade.tradeId}</div>
                <div className="text-slate-900 dark:text-white">
                  {lastTrade.quantity} sh @ ${lastTrade.price.toFixed(2)}
                </div>
                <div className="text-slate-400">
                  {lastTrade.buyOrderId} ↔ {lastTrade.sellOrderId}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500">No trade yet</div>
            )}
          </div>
        </div>

        {/* Interactive Engine Probes */}
        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-white/8 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 mr-2 inline-flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-orange-400" />
            Trigger engine test:
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => fireTestOrder('SWEEP_BUY')}
            className="px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/12 hover:bg-emerald-500/20 rounded-md cursor-pointer"
          >
            Sweep Market Buy (220)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => fireTestOrder('CROSS_SELL')}
            className="px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-500/12 hover:bg-rose-500/20 rounded-md cursor-pointer"
          >
            Cross Limit Sell (140)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => fireTestOrder('REST_BID')}
            className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/14 rounded-md cursor-pointer"
          >
            Post Passive Bid (180)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => fireTestOrder('DUPLICATE_REJECT')}
            className="px-3 py-1.5 text-xs font-medium text-amber-300 bg-amber-500/12 hover:bg-amber-500/20 rounded-md cursor-pointer"
          >
            Test Duplicate ID Guard
          </button>
        </div>
      </div>

      {/* Real-Time Execution Feed */}
      <div className="ex-panel rounded-lg p-5 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#090C12]">
            {([
              ['ALL', 'All Events'],
              ['TRADES', 'Executions'],
              ['RESTING', 'Accepted'],
              ['REJECTS', 'Cancels & Rejects'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterType(key)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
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
              placeholder="Search event log..."
              className="h-8 pl-8 pr-3 text-xs rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-200 focus:border-orange-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#0D1017] text-slate-500 border-b border-slate-200 dark:border-white/8">
              <tr>
                <th className="py-2 px-2 text-left font-medium">Event ID</th>
                <th className="py-2 px-2 text-left font-medium">Time</th>
                <th className="py-2 px-2 text-left font-medium">Event</th>
                <th className="py-2 px-2 text-left font-medium">Summary</th>
                <th className="py-2 px-2 text-right font-medium">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50 dark:divide-white/5 font-mono tabular-nums">
              {filteredEvents.slice(0, 80).map((evt) => {
                const tone =
                  evt.type === 'ORDER_MATCHED' || evt.type === 'ORDER_FILLED'
                    ? 'text-emerald-400'
                    : evt.type === 'PARTIAL_FILL'
                    ? 'text-orange-400'
                    : evt.type === 'ORDER_REJECTED'
                    ? 'text-rose-400'
                    : evt.type === 'ORDER_CANCELLED'
                    ? 'text-amber-400'
                    : 'text-slate-400';
                return (
                  <tr key={evt.eventId} className="hover:bg-slate-50 dark:hover:bg-white/4">
                    <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{evt.eventId}</td>
                    <td className="py-2 px-2 text-slate-500 whitespace-nowrap">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </td>
                    <td className={`py-2 px-2 font-sans font-medium whitespace-nowrap ${tone}`}>
                      {evt.type.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2 px-2 font-sans text-slate-700 dark:text-slate-200">
                      {evt.summary}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-500 whitespace-nowrap">
                      {evt.latencyUs ? `${evt.latencyUs.toFixed(1)} µs` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
