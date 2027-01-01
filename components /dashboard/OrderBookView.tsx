import { FormEvent, Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileText, Trash2 } from 'lucide-react';
import { EngineSnapshot, OrderSide, OrderType, PriceLevel } from '../../shared/types';
import { SectionHeader } from '../ui/Primitives';
import { downloadCsv, exportPdfReport } from '../../utils/exporters';

interface OrderBookViewProps {
  snapshot: EngineSnapshot;
  onSubmitOrder: (order: {
    orderId?: string;
    side: OrderSide;
    type: OrderType;
    price?: number;
    quantity: number;
    participantId: string;
  }) => Promise<void>;
  onCancelOrder: (orderId: string) => Promise<void>;
}

export function OrderBookView({ snapshot, onSubmitOrder, onCancelOrder }: OrderBookViewProps) {
  const [side, setSide] = useState<OrderSide>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('LIMIT');
  const [price, setPrice] = useState<string>(() =>
    (snapshot.metrics.bestBid ?? snapshot.metrics.midPrice ?? 184.5).toFixed(2)
  );
  const [quantity, setQuantity] = useState<string>('100');
  const [participantId, setParticipantId] = useState<string>('DESK-01');
  const [customId, setCustomId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [expandedPrice, setExpandedPrice] = useState<string | null>(null);

  const maxBidCum = snapshot.bids.length > 0 ? snapshot.bids[snapshot.bids.length - 1].cumulativeQuantity : 1;
  const maxAskCum = snapshot.asks.length > 0 ? snapshot.asks[snapshot.asks.length - 1].cumulativeQuantity : 1;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) return;
    setSubmitting(true);
    try {
      await onSubmitOrder({
        orderId: customId.trim() || undefined,
        side,
        type: orderType,
        price: orderType === 'LIMIT' ? Number(price) : undefined,
        quantity: Math.round(qty),
        participantId: participantId.trim() || 'DESK-01',
      });
      setCustomId('');
    } finally {
      setSubmitting(false);
    }
  };

  const exportBookCsv = () => {
    const rows: Array<Array<string | number>> = [];
    snapshot.bids.forEach((lvl) => {
      lvl.orders.forEach((o, idx) => {
        rows.push(['BID', lvl.price.toFixed(2), idx + 1, o.orderId, o.participantId, o.remainingQuantity, o.originalQuantity, new Date(o.timestamp).toISOString()]);
      });
    });
    snapshot.asks.forEach((lvl) => {
      lvl.orders.forEach((o, idx) => {
        rows.push(['ASK', lvl.price.toFixed(2), idx + 1, o.orderId, o.participantId, o.remainingQuantity, o.originalQuantity, new Date(o.timestamp).toISOString()]);
      });
    });
    downloadCsv(
      `exchangex-orderbook-${snapshot.symbol.toLowerCase()}.csv`,
      ['Side', 'Price', 'FIFO Rank', 'Order ID', 'Participant', 'Remaining Qty', 'Original Qty', 'Timestamp'],
      rows
    );
  };

  const exportBookPdf = () => {
    const m = snapshot.metrics;
    exportPdfReport({
      filename: `exchangex-orderbook-${snapshot.symbol.toLowerCase()}.pdf`,
      title: `Order Book Snapshot — ${snapshot.symbol}`,
      datasetName: snapshot.activeDatasetName,
      metrics: [
        { label: 'Best Bid', value: m.bestBid ? `$${m.bestBid.toFixed(2)}` : '—' },
        { label: 'Best Ask', value: m.bestAsk ? `$${m.bestAsk.toFixed(2)}` : '—' },
        { label: 'Spread', value: m.spread !== null ? `$${m.spread.toFixed(2)} (${m.spreadBps?.toFixed(1) ?? 0} bps)` : '—' },
        { label: 'Open Orders', value: m.pendingOrders.toLocaleString() },
        { label: 'Total Bid Depth', value: m.bidDepthTotal.toLocaleString() },
        { label: 'Total Ask Depth', value: m.askDepthTotal.toLocaleString() },
      ],
      findings: [
        `Active book maintains ${snapshot.bids.length} displayed bid price levels and ${snapshot.asks.length} displayed ask price levels.`,
        `Order-book imbalance is ${(m.orderBookImbalance * 100).toFixed(2)}%, calculated across top resting levels.`,
      ],
      table: {
        title: 'Bid Price Levels (Price-Time Priority)',
        headers: ['Price ($)', 'Total Qty', 'Orders', 'Cumulative'],
        rows: snapshot.bids.map((b) => [b.price.toFixed(2), b.totalQuantity, b.orderCount, b.cumulativeQuantity]),
      },
      secondaryTable: {
        title: 'Ask Price Levels (Price-Time Priority)',
        headers: ['Price ($)', 'Total Qty', 'Orders', 'Cumulative'],
        rows: snapshot.asks.map((a) => [a.price.toFixed(2), a.totalQuantity, a.orderCount, a.cumulativeQuantity]),
      },
    });
  };

  const renderBookSide = (levels: PriceLevel[], sideLabel: 'BID' | 'ASK', maxCum: number) => {
    const isBid = sideLabel === 'BID';
    return (
      <div className="ex-panel rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/8 flex items-center justify-between">
          <span className={`text-xs font-semibold ${isBid ? 'text-emerald-400' : 'text-rose-400'}`}>
            {isBid ? 'Bids (Buy Orders)' : 'Asks (Sell Orders)'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
            {levels.reduce((s, l) => s + l.totalQuantity, 0).toLocaleString()} total qty
          </span>
        </div>
        <div className="overflow-x-auto max-h-[430px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#0D1017] text-slate-500 border-b border-slate-200 dark:border-white/8 z-10">
              <tr>
                <th className="py-2 px-3 text-left font-medium w-8" />
                <th className="py-2 px-2 text-left font-medium">Price</th>
                <th className="py-2 px-2 text-right font-medium">Qty</th>
                <th className="py-2 px-2 text-right font-medium">Orders</th>
                <th className="py-2 px-3 text-right font-medium">Cum. Depth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50 dark:divide-white/5 font-mono tabular-nums">
              {levels.map((lvl) => {
                const rowKey = `${sideLabel}-${lvl.price}`;
                const expanded = expandedPrice === rowKey;
                const fillPct = Math.min(100, (lvl.cumulativeQuantity / Math.max(1, maxCum)) * 100);
                return (
                  <Fragment key={rowKey}>
                    <tr
                      onClick={() => setExpandedPrice(expanded ? null : rowKey)}
                      className="relative cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5"
                      style={{
                        backgroundImage: isBid
                          ? `linear-gradient(to left, rgba(16,185,129,0.16) ${fillPct}%, transparent ${fillPct}%)`
                          : `linear-gradient(to right, rgba(244,63,94,0.16) ${fillPct}%, transparent ${fillPct}%)`,
                      }}
                    >
                      <td className="py-2 px-3 text-slate-400">
                        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      </td>
                      <td
                        className={`py-2 px-2 font-semibold ${isBid ? 'text-emerald-400' : 'text-rose-400'}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOrderType('LIMIT');
                          setPrice(lvl.price.toFixed(2));
                        }}
                      >
                        ${lvl.price.toFixed(2)}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-900 dark:text-white">
                        {lvl.totalQuantity.toLocaleString()}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-500">{lvl.orderCount}</td>
                      <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-300">
                        {lvl.cumulativeQuantity.toLocaleString()}
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-slate-50/80 dark:bg-[#080B11]">
                        <td colSpan={5} className="px-4 py-2.5">
                          <div className="text-[11px] font-sans text-slate-500 mb-1.5">
                            FIFO queue at ${lvl.price.toFixed(2)} (head executes first)
                          </div>
                          <div className="space-y-1">
                            {lvl.orders.map((o, idx) => (
                              <div
                                key={o.orderId}
                                className="flex items-center justify-between gap-2 text-[11px] py-1 border-b border-white/5 last:border-0"
                              >
                                <span className="text-slate-500">#{idx + 1}</span>
                                <span className="text-slate-200">{o.orderId}</span>
                                <span className="text-slate-400 font-sans">{o.participantId}</span>
                                <span className="text-slate-300">
                                  {o.remainingQuantity}/{o.originalQuantity}
                                </span>
                                <span className="text-slate-500">
                                  {new Date(o.timestamp).toLocaleTimeString()}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onCancelOrder(o.orderId);
                                  }}
                                  aria-label={`Cancel order ${o.orderId}`}
                                  className="text-rose-400 hover:text-rose-300 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {levels.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500 font-sans">
                    No resting {isBid ? 'bid' : 'ask'} orders.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Live Order Book"
        description="Two-sided continuous double auction book with FIFO price-time queues. Click any price level to inspect individual resting orders or cancel them."
        actions={
          <>
            <button
              type="button"
              onClick={exportBookCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/6 hover:bg-slate-200 dark:hover:bg-white/12 border border-slate-200 dark:border-white/10 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
            <button
              type="button"
              onClick={exportBookPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Export PDF
            </button>
          </>
        }
      />

      {/* Order Entry + Two-Sided Book */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-3 ex-panel rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">Order Entry</h3>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#080B11]">
              <button
                type="button"
                onClick={() => {
                  setSide('BUY');
                  if (snapshot.metrics.bestBid) setPrice(snapshot.metrics.bestBid.toFixed(2));
                }}
                className={`py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  side === 'BUY' ? 'bg-emerald-600 text-white' : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                Buy
              </button>
              <button
                type="button"
                onClick={() => {
                  setSide('SELL');
                  if (snapshot.metrics.bestAsk) setPrice(snapshot.metrics.bestAsk.toFixed(2));
                }}
                className={`py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  side === 'SELL' ? 'bg-rose-600 text-white' : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                Sell
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#080B11]">
              {(['LIMIT', 'MARKET'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOrderType(t)}
                  className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    orderType === t
                      ? 'bg-white dark:bg-[#1A2030] text-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-200'
                  }`}
                >
                  {t === 'LIMIT' ? 'Limit' : 'Market'}
                </button>
              ))}
            </div>

            {orderType === 'LIMIT' && (
              <div>
                <label className="block text-xs text-slate-500 mb-1">Limit Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 font-mono text-sm text-slate-900 dark:text-white tabular-nums focus:border-orange-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-500 mb-1">Quantity (shares)</label>
              <input
                type="number"
                step="1"
                min="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 font-mono text-sm text-slate-900 dark:text-white tabular-nums focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Participant ID</label>
              <input
                type="text"
                value={participantId}
                onChange={(e) => setParticipantId(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 text-xs text-slate-900 dark:text-white focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Order ID (optional)</label>
              <input
                type="text"
                value={customId}
                onChange={(e) => setCustomId(e.target.value)}
                placeholder="Auto-assigned"
                className="w-full h-9 px-3 rounded-md bg-slate-50 dark:bg-[#090C12] border border-slate-200 dark:border-white/12 font-mono text-xs text-slate-900 dark:text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="pt-1 text-[11px] text-slate-500 space-y-1 font-mono tabular-nums">
              <div className="flex justify-between">
                <span>Best Bid</span>
                <span className="text-emerald-400">
                  {snapshot.metrics.bestBid ? `$${snapshot.metrics.bestBid.toFixed(2)}` : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Best Ask</span>
                <span className="text-rose-400">
                  {snapshot.metrics.bestAsk ? `$${snapshot.metrics.bestAsk.toFixed(2)}` : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Est. Notional</span>
                <span className="text-slate-300">
                  $
                  {(
                    (orderType === 'LIMIT' ? Number(price) || 0 : snapshot.metrics.midPrice || 0) *
                    (Number(quantity) || 0)
                  ).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`w-full h-10 text-xs font-semibold text-white rounded-md transition-colors cursor-pointer disabled:opacity-60 ${
                side === 'BUY' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {submitting ? 'Submitting...' : `Submit ${side === 'BUY' ? 'Buy' : 'Sell'} ${orderType === 'LIMIT' ? 'Limit' : 'Market'} Order`}
            </button>
          </form>
        </div>

        <div className="xl:col-span-9 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {renderBookSide(snapshot.bids, 'BID', maxBidCum)}
          {renderBookSide(snapshot.asks, 'ASK', maxAskCum)}
        </div>
      </div>

      {/* Open Resting Orders Table */}
      <div className="ex-panel rounded-lg p-5 overflow-hidden">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Open Resting Orders ({snapshot.openOrders.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Click Cancel to remove an active order from its FIFO queue
          </span>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-[#0D1017] text-slate-500 border-b border-slate-200 dark:border-white/8">
              <tr>
                <th className="py-2 px-2 text-left font-medium">Order ID</th>
                <th className="py-2 px-2 text-left font-medium">Time</th>
                <th className="py-2 px-2 text-left font-medium">Side</th>
                <th className="py-2 px-2 text-right font-medium">Price</th>
                <th className="py-2 px-2 text-right font-medium">Remaining / Orig</th>
                <th className="py-2 px-2 text-left font-medium">Participant</th>
                <th className="py-2 px-2 text-left font-medium">Status</th>
                <th className="py-2 px-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50 dark:divide-white/5 font-mono tabular-nums">
              {snapshot.openOrders.slice(0, 60).map((o) => (
                <tr key={o.orderId} className="hover:bg-slate-50 dark:hover:bg-white/4">
                  <td className="py-2 px-2 text-slate-800 dark:text-slate-200">{o.orderId}</td>
                  <td className="py-2 px-2 text-slate-500">{new Date(o.timestamp).toLocaleTimeString()}</td>
                  <td className={`py-2 px-2 font-sans font-medium ${o.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {o.side === 'BUY' ? 'Buy' : 'Sell'}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-white">${o.price.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right text-slate-600 dark:text-slate-300">
                    {o.remainingQuantity} / {o.quantity}
                  </td>
                  <td className="py-2 px-2 text-slate-500 font-sans">{o.participantId}</td>
                  <td className="py-2 px-2 text-slate-400 font-sans">
                    {o.status === 'PARTIALLY_FILLED' ? 'Partial Fill' : 'Resting'}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => onCancelOrder(o.orderId)}
                      className="text-xs font-sans font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
