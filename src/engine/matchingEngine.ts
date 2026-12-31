import {
  EngineEvent,
  EngineSnapshot,
  MarketMetrics,
  OrderRecord,
  OrderSide,
  OrderType,
  PriceLevel,
  PriceSeriesPoint,
  RawOrderRow,
  TradeRecord,
} from '../shared/types';

export interface SubmitOrderInput {
  orderId?: string;
  side: OrderSide;
  type: OrderType;
  price?: number;
  quantity: number;
  participantId?: string;
  timestamp?: number;
}

export interface SubmitOrderResult {
  order: OrderRecord;
  trades: TradeRecord[];
  events: EngineEvent[];
  latencyUs: number;
}

function nowMicros(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now() * 1000;
  }
  return Date.now() * 1000;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

function roundPrice(p: number, tickSize = 0.01): number {
  return Math.round(p / tickSize) * tickSize;
}

function formatTimeLabel(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/**
 * Deterministic Price-Time-Priority (FIFO) Limit Order Book Matching Engine.
 * Maintains price levels as sorted arrays with FIFO queues per price level and
 * an O(1) lookup index by orderId for cancellations and consistency checks.
 */
export class MatchingEngine {
  public symbol: string;
  public tickSize: number;
  public activeDatasetId: string | null = null;
  public activeDatasetName = 'Default Liquidity Seed';

  private bids: Map<number, OrderRecord[]> = new Map();
  private asks: Map<number, OrderRecord[]> = new Map();
  private bidPrices: number[] = []; // sorted DESC
  private askPrices: number[] = []; // sorted ASC
  private orderIndex: Map<string, OrderRecord> = new Map();
  private seenOrderIds: Set<string> = new Set();

  private trades: TradeRecord[] = [];
  private recentOrders: OrderRecord[] = [];
  private events: EngineEvent[] = [];
  private priceSeries: PriceSeriesPoint[] = [];
  private latenciesUs: number[] = [];

  private sequence = 0;
  private tradeSequence = 0;
  private eventSequence = 0;
  private totalOrdersProcessed = 0;
  private cancelledOrders = 0;
  private rejectedOrders = 0;
  private tradingVolume = 0;
  private tradingNotional = 0;
  private lastPrice: number | null = null;
  private rollingBuyFlow = 0;
  private rollingSellFlow = 0;
  private seriesBucketVolume = 0;
  private seriesBucketBuy = 0;
  private seriesBucketSell = 0;

  private readonly maxHistory = 600;
  private readonly maxEvents = 180;
  private readonly maxSeriesPoints = 140;
  private readonly maxLatencies = 5000;

  constructor(symbol = 'EXX-USD', tickSize = 0.01) {
    this.symbol = symbol;
    this.tickSize = tickSize;
  }

  public reset(options?: { symbol?: string; activeDatasetId?: string | null; activeDatasetName?: string }): void {
    this.bids.clear();
    this.asks.clear();
    this.bidPrices = [];
    this.askPrices = [];
    this.orderIndex.clear();
    this.seenOrderIds.clear();
    this.trades = [];
    this.recentOrders = [];
    this.events = [];
    this.priceSeries = [];
    this.latenciesUs = [];
    this.sequence = 0;
    this.tradeSequence = 0;
    this.eventSequence = 0;
    this.totalOrdersProcessed = 0;
    this.cancelledOrders = 0;
    this.rejectedOrders = 0;
    this.tradingVolume = 0;
    this.tradingNotional = 0;
    this.lastPrice = null;
    this.rollingBuyFlow = 0;
    this.rollingSellFlow = 0;
    this.seriesBucketVolume = 0;
    this.seriesBucketBuy = 0;
    this.seriesBucketSell = 0;
    if (options?.symbol) this.symbol = options.symbol;
    if (options?.activeDatasetId !== undefined) this.activeDatasetId = options.activeDatasetId;
    if (options?.activeDatasetName) this.activeDatasetName = options.activeDatasetName;

    this.pushEvent({
      type: 'BOOK_RESET',
      summary: `Order book reset for ${this.symbol} (${this.activeDatasetName})`,
      timestamp: Date.now(),
    });
  }

  private pushEvent(input: Omit<EngineEvent, 'eventId'>): EngineEvent {
    const evt: EngineEvent = {
      ...input,
      eventId: `EVT-${String(++this.eventSequence).padStart(6, '0')}`,
    };
    this.events.unshift(evt);
    if (this.events.length > this.maxEvents) {
      this.events.length = this.maxEvents;
    }
    return evt;
  }

  private insertPriceSorted(arr: number[], price: number, desc: boolean): void {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const cmp = desc ? arr[mid] > price : arr[mid] < price;
      if (cmp) lo = mid + 1;
      else hi = mid;
    }
    if (arr[lo] !== price) {
      arr.splice(lo, 0, price);
    }
  }

  private removePriceSorted(arr: number[], price: number): void {
    const idx = arr.indexOf(price);
    if (idx !== -1) arr.splice(idx, 1);
  }

  private addRestingOrder(order: OrderRecord): void {
    const book = order.side === 'BUY' ? this.bids : this.asks;
    const prices = order.side === 'BUY' ? this.bidPrices : this.askPrices;
    let queue = book.get(order.price);
    if (!queue) {
      queue = [];
      book.set(order.price, queue);
      this.insertPriceSorted(prices, order.price, order.side === 'BUY');
    }
    queue.push(order); // FIFO tail append
  }

  public submitOrder(input: SubmitOrderInput): SubmitOrderResult {
    const startUs = nowMicros();
    const seq = ++this.sequence;
    const timestamp = input.timestamp && Number.isFinite(input.timestamp) ? input.timestamp : Date.now();
    const orderId = (input.orderId && input.orderId.trim()) || `ORD-${String(seq).padStart(6, '0')}`;
    const participantId = (input.participantId && input.participantId.trim()) || 'DESK-01';
    const qty = Math.floor(Number(input.quantity));
    const type: OrderType = input.type === 'MARKET' ? 'MARKET' : 'LIMIT';
    const side: OrderSide = input.side === 'SELL' ? 'SELL' : 'BUY';
    const normalizedPrice = type === 'LIMIT' ? Number(roundPrice(Number(input.price), this.tickSize).toFixed(4)) : 0;

    const generatedTrades: TradeRecord[] = [];
    const generatedEvents: EngineEvent[] = [];

    const reject = (reason: string): SubmitOrderResult => {
      const order: OrderRecord = {
        orderId,
        timestamp,
        side,
        type,
        price: normalizedPrice,
        quantity: Number.isFinite(qty) ? qty : 0,
        remainingQuantity: 0,
        filledQuantity: 0,
        participantId,
        status: 'REJECTED',
        sequence: seq,
        rejectionReason: reason,
      };
      this.totalOrdersProcessed++;
      this.rejectedOrders++;
      this.recentOrders.unshift(order);
      if (this.recentOrders.length > this.maxHistory) this.recentOrders.length = this.maxHistory;
      const evt = this.pushEvent({
        type: 'ORDER_REJECTED',
        timestamp,
        orderId,
        side,
        price: normalizedPrice,
        quantity: order.quantity,
        summary: `Rejected ${side} ${type} ${orderId}: ${reason}`,
      });
      generatedEvents.push(evt);
      return { order, trades: [], events: generatedEvents, latencyUs: Math.max(0.2, nowMicros() - startUs) };
    };

    if (this.seenOrderIds.has(orderId)) {
      return reject(`Duplicate order ID (${orderId})`);
    }
    if (!Number.isFinite(qty) || qty <= 0 || qty > 10_000_000) {
      return reject('Quantity must be a positive integer between 1 and 10,000,000');
    }
    if (type === 'LIMIT' && (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0)) {
      return reject('Limit order price must be greater than 0');
    }

    this.seenOrderIds.add(orderId);
    this.totalOrdersProcessed++;

    const order: OrderRecord = {
      orderId,
      timestamp,
      side,
      type,
      price: normalizedPrice,
      quantity: qty,
      remainingQuantity: qty,
      filledQuantity: 0,
      participantId,
      status: 'NEW',
      sequence: seq,
    };

    // Update exponentially weighted order flow sign
    const flowDecay = 0.94;
    this.rollingBuyFlow = this.rollingBuyFlow * flowDecay + (side === 'BUY' ? qty : 0);
    this.rollingSellFlow = this.rollingSellFlow * flowDecay + (side === 'SELL' ? qty : 0);

    // Match against opposing book using strict price-time priority (FIFO)
    const oppBook = side === 'BUY' ? this.asks : this.bids;
    const oppPrices = side === 'BUY' ? this.askPrices : this.bidPrices;

    while (order.remainingQuantity > 0 && oppPrices.length > 0) {
      const bestOppPrice = oppPrices[0];
      const crosses =
        type === 'MARKET' ||
        (side === 'BUY' ? order.price >= bestOppPrice : order.price <= bestOppPrice);

      if (!crosses) break;

      const levelQueue = oppBook.get(bestOppPrice);
      if (!levelQueue || levelQueue.length === 0) {
        oppBook.delete(bestOppPrice);
        oppPrices.shift();
        continue;
      }

      const resting = levelQueue[0]; // FIFO head
      const fillQty = Math.min(order.remainingQuantity, resting.remainingQuantity);
      const execPrice = resting.price; // Resting maker price (standard continuous double auction)

      order.remainingQuantity -= fillQty;
      order.filledQuantity += fillQty;
      resting.remainingQuantity -= fillQty;
      resting.filledQuantity += fillQty;

      order.status = order.remainingQuantity === 0 ? 'FILLED' : 'PARTIALLY_FILLED';
      resting.status = resting.remainingQuantity === 0 ? 'FILLED' : 'PARTIALLY_FILLED';

      const latencyUs = Math.max(0.4, nowMicros() - startUs);
      const trade: TradeRecord = {
        tradeId: `TRD-${String(++this.tradeSequence).padStart(6, '0')}`,
        timestamp,
        price: execPrice,
        quantity: fillQty,
        buyOrderId: side === 'BUY' ? order.orderId : resting.orderId,
        sellOrderId: side === 'SELL' ? order.orderId : resting.orderId,
        buyerParticipantId: side === 'BUY' ? order.participantId : resting.participantId,
        sellerParticipantId: side === 'SELL' ? order.participantId : resting.participantId,
        aggressorSide: side,
        latencyUs: Number(latencyUs.toFixed(2)),
        sequence: this.tradeSequence,
      };

      this.trades.unshift(trade);
      if (this.trades.length > this.maxHistory) this.trades.length = this.maxHistory;
      generatedTrades.push(trade);

      this.tradingVolume += fillQty;
      this.tradingNotional += fillQty * execPrice;
      this.lastPrice = execPrice;
      this.seriesBucketVolume += fillQty;
      if (side === 'BUY') this.seriesBucketBuy += fillQty;
      else this.seriesBucketSell += fillQty;

      if (resting.remainingQuantity === 0) {
        levelQueue.shift();
        this.orderIndex.delete(resting.orderId);
        if (levelQueue.length === 0) {
          oppBook.delete(bestOppPrice);
          oppPrices.shift();
        }
      }

      const evt = this.pushEvent({
        type: order.remainingQuantity === 0 ? 'ORDER_MATCHED' : 'PARTIAL_FILL',
        timestamp,
        orderId: order.orderId,
        tradeId: trade.tradeId,
        price: execPrice,
        quantity: fillQty,
        side,
        latencyUs: trade.latencyUs,
        summary: `Matched ${fillQty} @ $${execPrice.toFixed(2)} (${order.orderId} ↔ ${resting.orderId})`,
      });
      generatedEvents.push(evt);
    }

    // Handle residual quantity
    if (order.remainingQuantity > 0) {
      if (type === 'LIMIT') {
        this.addRestingOrder(order);
        this.orderIndex.set(order.orderId, order);
        if (generatedTrades.length === 0) {
          generatedEvents.push(
            this.pushEvent({
              type: 'ORDER_ACCEPTED',
              timestamp,
              orderId: order.orderId,
              side,
              price: order.price,
              quantity: order.remainingQuantity,
              summary: `Resting ${side} LIMIT ${order.remainingQuantity} @ $${order.price.toFixed(2)}`,
            })
          );
        }
      } else {
        // Unfilled market remainder is cancelled (IOC semantics when book exhausted)
        order.status = order.filledQuantity > 0 ? 'PARTIALLY_FILLED' : 'CANCELLED';
        if (order.filledQuantity === 0) {
          this.cancelledOrders++;
          generatedEvents.push(
            this.pushEvent({
              type: 'ORDER_CANCELLED',
              timestamp,
              orderId: order.orderId,
              side,
              quantity: order.remainingQuantity,
              summary: `Market order ${order.orderId} cancelled (insufficient liquidity)`,
            })
          );
        }
      }
    } else {
      generatedEvents.push(
        this.pushEvent({
          type: 'ORDER_FILLED',
          timestamp,
          orderId: order.orderId,
          side,
          price: generatedTrades[generatedTrades.length - 1]?.price ?? normalizedPrice,
          quantity: order.quantity,
          summary: `Filled ${side} ${order.orderId} (${order.quantity} total)`,
        })
      );
    }

    const totalLatencyUs = Number(Math.max(0.4, nowMicros() - startUs).toFixed(2));
    this.latenciesUs.push(totalLatencyUs);
    if (this.latenciesUs.length > this.maxLatencies) {
      this.latenciesUs.shift();
    }

    this.recentOrders.unshift(order);
    if (this.recentOrders.length > this.maxHistory) this.recentOrders.length = this.maxHistory;

    if (generatedTrades.length > 0 || this.sequence % 3 === 0) {
      this.recordSeriesPoint(timestamp);
    }

    return {
      order,
      trades: generatedTrades,
      events: generatedEvents,
      latencyUs: totalLatencyUs,
    };
  }

  public cancelOrder(orderId: string): { success: boolean; order?: OrderRecord; event?: EngineEvent } {
    const order = this.orderIndex.get(orderId);
    if (!order) {
      return { success: false };
    }
    const book = order.side === 'BUY' ? this.bids : this.asks;
    const prices = order.side === 'BUY' ? this.bidPrices : this.askPrices;
    const queue = book.get(order.price);
    if (queue) {
      const idx = queue.findIndex((o) => o.orderId === orderId);
      if (idx !== -1) {
        queue.splice(idx, 1);
      }
      if (queue.length === 0) {
        book.delete(order.price);
        this.removePriceSorted(prices, order.price);
      }
    }
    this.orderIndex.delete(orderId);
    order.status = order.filledQuantity > 0 ? 'PARTIALLY_FILLED' : 'CANCELLED';
    this.cancelledOrders++;
    const event = this.pushEvent({
      type: 'ORDER_CANCELLED',
      timestamp: Date.now(),
      orderId,
      side: order.side,
      price: order.price,
      quantity: order.remainingQuantity,
      summary: `Cancelled ${order.side} ${orderId} (${order.remainingQuantity} remaining @ $${order.price.toFixed(2)})`,
    });
    return { success: true, order: { ...order }, event };
  }

  public replayDataset(rows: RawOrderRow[], datasetId: string, datasetName: string, symbol = 'EXX-USD'): EngineSnapshot {
    this.reset({ symbol, activeDatasetId: datasetId, activeDatasetName: datasetName });
    const sorted = [...rows].sort((a, b) => a.timestamp - b.timestamp);
    for (const row of sorted) {
      this.submitOrder({
        orderId: row.orderId,
        timestamp: row.timestamp,
        side: row.side,
        type: row.orderType,
        price: row.price,
        quantity: row.quantity,
        participantId: row.participantId,
      });
    }
    if (this.priceSeries.length === 0) {
      this.recordSeriesPoint(Date.now());
    }
    return this.getSnapshot();
  }

  public getOrder(orderId: string): OrderRecord | undefined {
    return this.orderIndex.get(orderId);
  }

  public getBestBid(): number | null {
    return this.bidPrices.length > 0 ? this.bidPrices[0] : null;
  }

  public getBestAsk(): number | null {
    return this.askPrices.length > 0 ? this.askPrices[0] : null;
  }

  public getMidPrice(): number | null {
    const bid = this.getBestBid();
    const ask = this.getBestAsk();
    if (bid !== null && ask !== null) return (bid + ask) / 2;
    return this.lastPrice ?? bid ?? ask;
  }

  private recordSeriesPoint(timestamp: number): void {
    const bestBid = this.getBestBid();
    const bestAsk = this.getBestAsk();
    const mid = this.getMidPrice();
    const price = this.lastPrice ?? mid ?? 0;
    if (price <= 0) return;

    const spread = bestBid !== null && bestAsk !== null ? Number((bestAsk - bestBid).toFixed(4)) : 0;
    const vwap = this.tradingVolume > 0 ? Number((this.tradingNotional / this.tradingVolume).toFixed(4)) : null;
    const metrics = this.computeBookDepthTotals(10);
    const denom = metrics.bidDepth + metrics.askDepth;
    const imbalance = denom > 0 ? Number(((metrics.bidDepth - metrics.askDepth) / denom).toFixed(4)) : 0;
    const flowDenom = this.rollingBuyFlow + this.rollingSellFlow;
    const orderFlow = flowDenom > 0 ? Number(((this.rollingBuyFlow - this.rollingSellFlow) / flowDenom).toFixed(4)) : 0;

    this.priceSeries.push({
      index: this.priceSeries.length + 1,
      timestamp,
      label: formatTimeLabel(timestamp),
      price: Number(price.toFixed(4)),
      midPrice: mid !== null ? Number(mid.toFixed(4)) : null,
      vwap,
      spread,
      volume: this.seriesBucketVolume,
      buyVolume: this.seriesBucketBuy,
      sellVolume: this.seriesBucketSell,
      imbalance,
      orderFlow,
    });
    this.seriesBucketVolume = 0;
    this.seriesBucketBuy = 0;
    this.seriesBucketSell = 0;

    if (this.priceSeries.length > this.maxSeriesPoints) {
      this.priceSeries.shift();
    }
  }

  private computeBookDepthTotals(levels = 12): { bidDepth: number; askDepth: number } {
    let bidDepth = 0;
    for (let i = 0; i < Math.min(levels, this.bidPrices.length); i++) {
      const q = this.bids.get(this.bidPrices[i]);
      if (q) for (const o of q) bidDepth += o.remainingQuantity;
    }
    let askDepth = 0;
    for (let i = 0; i < Math.min(levels, this.askPrices.length); i++) {
      const q = this.asks.get(this.askPrices[i]);
      if (q) for (const o of q) askDepth += o.remainingQuantity;
    }
    return { bidDepth, askDepth };
  }

  private buildLevels(book: Map<number, OrderRecord[]>, prices: number[], maxLevels = 24): PriceLevel[] {
    let cumulative = 0;
    const result: PriceLevel[] = [];
    for (let i = 0; i < Math.min(maxLevels, prices.length); i++) {
      const price = prices[i];
      const queue = book.get(price) ?? [];
      let totalQty = 0;
      for (const o of queue) totalQty += o.remainingQuantity;
      cumulative += totalQty;
      result.push({
        price,
        totalQuantity: totalQty,
        orderCount: queue.length,
        cumulativeQuantity: cumulative,
        orders: queue.slice(0, 20).map((o) => ({
          orderId: o.orderId,
          participantId: o.participantId,
          remainingQuantity: o.remainingQuantity,
          originalQuantity: o.quantity,
          timestamp: o.timestamp,
          sequence: o.sequence,
        })),
      });
    }
    return result;
  }

  public getMetrics(): MarketMetrics {
    const bestBid = this.getBestBid();
    const bestAsk = this.getBestAsk();
    const midPrice = this.getMidPrice();
    const spread = bestBid !== null && bestAsk !== null ? Number((bestAsk - bestBid).toFixed(4)) : null;
    const spreadBps = spread !== null && midPrice && midPrice > 0 ? Number(((spread / midPrice) * 10000).toFixed(2)) : null;
    const vwap = this.tradingVolume > 0 ? Number((this.tradingNotional / this.tradingVolume).toFixed(4)) : midPrice;
    const { bidDepth, askDepth } = this.computeBookDepthTotals(15);
    const depthDenom = bidDepth + askDepth;
    const obi = depthDenom > 0 ? Number(((bidDepth - askDepth) / depthDenom).toFixed(4)) : 0;
    const flowDenom = this.rollingBuyFlow + this.rollingSellFlow;
    const ofi = flowDenom > 0 ? Number(((this.rollingBuyFlow - this.rollingSellFlow) / flowDenom).toFixed(4)) : 0;

    const sortedLat = [...this.latenciesUs].sort((a, b) => a - b);
    const avgLat = sortedLat.length > 0 ? sortedLat.reduce((acc, v) => acc + v, 0) / sortedLat.length : 0;

    return {
      totalOrdersProcessed: this.totalOrdersProcessed,
      executedTrades: this.tradeSequence,
      pendingOrders: this.orderIndex.size,
      cancelledOrders: this.cancelledOrders,
      rejectedOrders: this.rejectedOrders,
      avgExecutionLatencyUs: Number(avgLat.toFixed(2)),
      medianLatencyUs: Number(percentile(sortedLat, 50).toFixed(2)),
      p95LatencyUs: Number(percentile(sortedLat, 95).toFixed(2)),
      p99LatencyUs: Number(percentile(sortedLat, 99).toFixed(2)),
      bestBid,
      bestAsk,
      midPrice: midPrice !== null ? Number(midPrice.toFixed(4)) : null,
      spread,
      spreadBps,
      lastPrice: this.lastPrice !== null ? Number(this.lastPrice.toFixed(4)) : null,
      vwap: vwap !== null ? Number(vwap.toFixed(4)) : null,
      tradingVolume: this.tradingVolume,
      tradingNotional: Number(this.tradingNotional.toFixed(2)),
      orderBookImbalance: obi,
      orderFlowImbalance: ofi,
      bidDepthTotal: bidDepth,
      askDepthTotal: askDepth,
      activeBidLevels: this.bidPrices.length,
      activeAskLevels: this.askPrices.length,
    };
  }

  public getSnapshot(depthLevels = 24): EngineSnapshot {
    const openOrders = Array.from(this.orderIndex.values())
      .sort((a, b) => b.sequence - a.sequence)
      .slice(0, 150);

    return {
      symbol: this.symbol,
      activeDatasetId: this.activeDatasetId,
      activeDatasetName: this.activeDatasetName,
      timestamp: Date.now(),
      bids: this.buildLevels(this.bids, this.bidPrices, depthLevels),
      asks: this.buildLevels(this.asks, this.askPrices, depthLevels),
      openOrders,
      recentOrders: this.recentOrders.slice(0, 150),
      trades: this.trades.slice(0, 200),
      events: this.events.slice(0, 120),
      metrics: this.getMetrics(),
      priceSeries: [...this.priceSeries],
    };
  }

  public getAllTrades(): TradeRecord[] {
    return [...this.trades];
  }

  public getAllOpenOrders(): OrderRecord[] {
    return Array.from(this.orderIndex.values());
  }

  public getAllRecentOrders(): OrderRecord[] {
    return [...this.recentOrders];
  }

  public getPriceSeries(): PriceSeriesPoint[] {
    return [...this.priceSeries];
  }
}
