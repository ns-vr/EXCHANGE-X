// Browser port of the former Express server: same routes, running client-side.
import { MatchingEngine } from './engine/matchingEngine';
import { buildSampleDatasets } from './engine/sampleDatasets';
import { runEngineBenchmark } from './engine/benchmarkRunner';
import type { MarketMakingConfig, MarketMakingState, RawOrderRow, SimulationConfig, SimulationStatus } from './shared/types';

interface Req { params: Record<string, string>; body: any }
interface Res { status(code: number): Res; json(data: unknown): void }
type Handler = (req: Req, res: Res) => void;
const routes: { method: string; path: string; handler: Handler }[] = [];
const add = (method: string) => (path: string, handler: Handler) => void routes.push({ method, path, handler });
const app = { get: add('GET'), post: add('POST'), delete: add('DELETE') };

export class LocalSocket {
  static OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_url: string) {
    sockets.add(this);
    setTimeout(() => {
      if (this.readyState !== 1) return;
      this.onopen?.();
      for (const [type, payload] of [['snapshot', engine.getSnapshot()], ['simulation', simStatus], ['market_making', mmState]] as const) {
        this.onmessage?.({ data: JSON.stringify({ type, payload }) });
      }
    }, 0);
  }
  send(data: string) {
    const { type } = JSON.parse(data);
    if (type === 'ping') this.onmessage?.({ data: JSON.stringify({ type: 'pong', payload: { ts: Date.now() } }) });
    if (type === 'request_snapshot') this.onmessage?.({ data: JSON.stringify({ type: 'snapshot', payload: engine.getSnapshot() }) });
  }
  close() { this.readyState = 3; sockets.delete(this); }
}
const sockets = new Set<LocalSocket>();

// Initialize authoritative exchange matching engine with sample dataset
const sampleDatasets = buildSampleDatasets();
const defaultDataset = sampleDatasets[0];
const engine = new MatchingEngine(defaultDataset.symbol, 0.01);
engine.replayDataset(defaultDataset.rows, defaultDataset.id, defaultDataset.name, defaultDataset.symbol);

// Simulation runtime state
const defaultSimConfig: SimulationConfig = {
  name: 'Regular Session Flow',
  scenario: 'BALANCED',
  participants: 10,
  initialPrice: engine.getMidPrice() ?? 184.5,
  volatilityPct: 0.25,
  liquidityDepth: 12,
  buyBias: 0.5,
  arrivalRateMs: 420,
  durationSeconds: 120,
  marketOrderRatio: 0.22,
  maxOrderQty: 180,
  tickSize: 0.01,
  datasetId: defaultDataset.id,
  seedWithDataset: true,
};

let simStatus: SimulationStatus = {
  state: 'IDLE',
  config: { ...defaultSimConfig },
  elapsedSeconds: 0,
  ordersGenerated: 0,
  tradesGenerated: 0,
  startedAt: null,
  runId: null,
};

let simTimer: ReturnType<typeof setInterval> | null = null;
let simTickCount = 0;
let simRefPrice = engine.getMidPrice() ?? 184.5;

// Automated Market-Making runtime state
const defaultMmConfig: MarketMakingConfig = {
  enabled: false,
  spreadBps: 14,
  quoteSize: 60,
  maxInventory: 600,
  skewFactor: 0.06,
  requoteThresholdBps: 4,
  participantId: 'MM-AUTO',
  orderBookLevels: 1,
};

let mmState: MarketMakingState = {
  config: { ...defaultMmConfig },
  realizedPnl: 0,
  unrealizedPnl: 0,
  totalPnl: 0,
  inventory: 0,
  avgEntryPrice: 0,
  cashBalance: 0,
  activeBidOrderId: null,
  activeAskOrderId: null,
  activeBidPrice: null,
  activeAskPrice: null,
  quotesPlaced: 0,
  quotesCancelled: 0,
  fillsCount: 0,
  fillRate: 0,
  spreadCaptured: 0,
  adverseSelection: 0,
  maxDrawdown: 0,
  peakPnl: 0,
  equityCurve: [],
};

let mmStep = 0;

function resetMarketMaker(keepConfig = true): void {
  if (mmState.activeBidOrderId) engine.cancelOrder(mmState.activeBidOrderId);
  if (mmState.activeAskOrderId) engine.cancelOrder(mmState.activeAskOrderId);
  mmStep = 0;
  mmState = {
    config: keepConfig ? { ...mmState.config } : { ...defaultMmConfig },
    realizedPnl: 0,
    unrealizedPnl: 0,
    totalPnl: 0,
    inventory: 0,
    avgEntryPrice: 0,
    cashBalance: 0,
    activeBidOrderId: null,
    activeAskOrderId: null,
    activeBidPrice: null,
    activeAskPrice: null,
    quotesPlaced: 0,
    quotesCancelled: 0,
    fillsCount: 0,
    fillRate: 0,
    spreadCaptured: 0,
    adverseSelection: 0,
    maxDrawdown: 0,
    peakPnl: 0,
    equityCurve: [],
  };
}

function recordMmFill(side: 'BUY' | 'SELL', price: number, qty: number, midAtFill: number): void {
  mmState.fillsCount++;
  const halfSpreadCaptured = side === 'BUY' ? Math.max(0, midAtFill - price) * qty : Math.max(0, price - midAtFill) * qty;
  mmState.spreadCaptured = Number((mmState.spreadCaptured + halfSpreadCaptured).toFixed(2));
  const adverseCost = side === 'BUY' ? Math.max(0, price - midAtFill) * qty : Math.max(0, midAtFill - price) * qty;
  mmState.adverseSelection = Number((mmState.adverseSelection + adverseCost).toFixed(2));

  if (side === 'BUY') {
    if (mmState.inventory >= 0) {
      const totalCost = mmState.avgEntryPrice * mmState.inventory + price * qty;
      mmState.inventory += qty;
      mmState.avgEntryPrice = mmState.inventory > 0 ? totalCost / mmState.inventory : 0;
    } else {
      const closing = Math.min(Math.abs(mmState.inventory), qty);
      mmState.realizedPnl += (mmState.avgEntryPrice - price) * closing;
      mmState.inventory += qty;
      if (mmState.inventory > 0) mmState.avgEntryPrice = price;
      else if (mmState.inventory === 0) mmState.avgEntryPrice = 0;
    }
    mmState.cashBalance -= price * qty;
  } else {
    if (mmState.inventory <= 0) {
      const totalCost = mmState.avgEntryPrice * Math.abs(mmState.inventory) + price * qty;
      mmState.inventory -= qty;
      mmState.avgEntryPrice = Math.abs(mmState.inventory) > 0 ? totalCost / Math.abs(mmState.inventory) : 0;
    } else {
      const closing = Math.min(mmState.inventory, qty);
      mmState.realizedPnl += (price - mmState.avgEntryPrice) * closing;
      mmState.inventory -= qty;
      if (mmState.inventory < 0) mmState.avgEntryPrice = price;
      else if (mmState.inventory === 0) mmState.avgEntryPrice = 0;
    }
    mmState.cashBalance += price * qty;
  }
}

function updateMmMarkToMarket(): void {
  const mid = engine.getMidPrice() ?? mmState.avgEntryPrice ?? simRefPrice;
  if (mmState.inventory > 0) {
    mmState.unrealizedPnl = (mid - mmState.avgEntryPrice) * mmState.inventory;
  } else if (mmState.inventory < 0) {
    mmState.unrealizedPnl = (mmState.avgEntryPrice - mid) * Math.abs(mmState.inventory);
  } else {
    mmState.unrealizedPnl = 0;
  }
  mmState.realizedPnl = Number(mmState.realizedPnl.toFixed(2));
  mmState.unrealizedPnl = Number(mmState.unrealizedPnl.toFixed(2));
  mmState.totalPnl = Number((mmState.realizedPnl + mmState.unrealizedPnl).toFixed(2));
  mmState.peakPnl = Math.max(mmState.peakPnl, mmState.totalPnl);
  mmState.maxDrawdown = Number(Math.max(mmState.maxDrawdown, mmState.peakPnl - mmState.totalPnl).toFixed(2));
  mmState.fillRate = mmState.quotesPlaced > 0 ? Number(((mmState.fillsCount / mmState.quotesPlaced) * 100).toFixed(1)) : 0;

  mmStep++;
  const now = new Date();
  const label = `${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  mmState.equityCurve.push({
    step: mmStep,
    label,
    realizedPnl: mmState.realizedPnl,
    unrealizedPnl: mmState.unrealizedPnl,
    totalPnl: mmState.totalPnl,
    inventory: mmState.inventory,
    midPrice: Number(mid.toFixed(2)),
    spreadCaptured: mmState.spreadCaptured,
  });
  if (mmState.equityCurve.length > 90) mmState.equityCurve.shift();
}

function stepMarketMaker(): void {
  if (!mmState.config.enabled) return;
  const cfg = mmState.config;
  const mid = engine.getMidPrice() ?? simRefPrice;
  if (!mid || mid <= 0) return;

  const halfSpread = (mid * cfg.spreadBps) / 20000;
  const skewShift = (mmState.inventory * cfg.skewFactor * mid) / 10000;
  const targetBid = Number(Math.max(0.01, mid - halfSpread - skewShift).toFixed(2));
  const targetAsk = Number(Math.max(targetBid + 0.01, mid + halfSpread - skewShift).toFixed(2));
  const requoteThresh = (mid * cfg.requoteThresholdBps) / 10000;

  const bidAlive = mmState.activeBidOrderId ? engine.getOrder(mmState.activeBidOrderId) : undefined;
  const askAlive = mmState.activeAskOrderId ? engine.getOrder(mmState.activeAskOrderId) : undefined;

  if (!bidAlive || (mmState.activeBidPrice !== null && Math.abs(targetBid - mmState.activeBidPrice) >= requoteThresh)) {
    if (bidAlive && mmState.activeBidOrderId) {
      engine.cancelOrder(mmState.activeBidOrderId);
      mmState.quotesCancelled++;
    }
    if (mmState.inventory < cfg.maxInventory) {
      const qty = Math.min(cfg.quoteSize, cfg.maxInventory - mmState.inventory);
      const res = engine.submitOrder({
        side: 'BUY',
        type: 'LIMIT',
        price: targetBid,
        quantity: Math.max(1, qty),
        participantId: cfg.participantId,
      });
      mmState.quotesPlaced++;
      for (const tr of res.trades) recordMmFill('BUY', tr.price, tr.quantity, mid);
      mmState.activeBidOrderId = res.order.remainingQuantity > 0 ? res.order.orderId : null;
      mmState.activeBidPrice = targetBid;
    } else {
      mmState.activeBidOrderId = null;
      mmState.activeBidPrice = null;
    }
  }

  if (!askAlive || (mmState.activeAskPrice !== null && Math.abs(targetAsk - mmState.activeAskPrice) >= requoteThresh)) {
    if (askAlive && mmState.activeAskOrderId) {
      engine.cancelOrder(mmState.activeAskOrderId);
      mmState.quotesCancelled++;
    }
    if (mmState.inventory > -cfg.maxInventory) {
      const qty = Math.min(cfg.quoteSize, cfg.maxInventory + mmState.inventory);
      const res = engine.submitOrder({
        side: 'SELL',
        type: 'LIMIT',
        price: targetAsk,
        quantity: Math.max(1, qty),
        participantId: cfg.participantId,
      });
      mmState.quotesPlaced++;
      for (const tr of res.trades) recordMmFill('SELL', tr.price, tr.quantity, mid);
      mmState.activeAskOrderId = res.order.remainingQuantity > 0 ? res.order.orderId : null;
      mmState.activeAskPrice = targetAsk;
    } else {
      mmState.activeAskOrderId = null;
      mmState.activeAskPrice = null;
    }
  }

  updateMmMarkToMarket();
}

function handleTradesForMm(trades: ReturnType<MatchingEngine['submitOrder']>['trades'], midBefore: number): void {
  if (!mmState.config.enabled) return;
  const pid = mmState.config.participantId;
  for (const t of trades) {
    if (t.buyerParticipantId === pid && t.aggressorSide !== 'BUY') {
      recordMmFill('BUY', t.price, t.quantity, midBefore);
    }
    if (t.sellerParticipantId === pid && t.aggressorSide !== 'SELL') {
      recordMmFill('SELL', t.price, t.quantity, midBefore);
    }
  }
}

  const broadcast = (message: { type: string; payload: unknown }) => {
    const serialized = JSON.stringify(message);
    sockets.forEach((client) => client.onmessage?.({ data: serialized }));
  };

  const broadcastState = () => {
    broadcast({ type: 'snapshot', payload: engine.getSnapshot() });
    broadcast({ type: 'simulation', payload: simStatus });
    broadcast({ type: 'market_making', payload: mmState });
  };

  function stopSimTimer(): void {
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
    }
  }

  function runSimulationTick(): void {
    if (simStatus.state !== 'RUNNING') return;
    const cfg = simStatus.config;
    const elapsed = simStatus.startedAt ? (Date.now() - simStatus.startedAt) / 1000 : 0;
    simStatus.elapsedSeconds = Math.min(cfg.durationSeconds, Number(elapsed.toFixed(1)));

    if (elapsed >= cfg.durationSeconds) {
      stopSimTimer();
      simStatus.state = 'COMPLETED';
      broadcastState();
      return;
    }

    simTickCount++;
    const midBefore = engine.getMidPrice() ?? simRefPrice;

    // Scenario drift adjustments
    let drift = 0;
    let volMult = 1;
    let buyBias = cfg.buyBias;
    if (cfg.scenario === 'BULL_TREND') {
      drift = 0.0007;
      buyBias = Math.max(buyBias, 0.61);
    } else if (cfg.scenario === 'BEAR_TREND') {
      drift = -0.0007;
      buyBias = Math.min(buyBias, 0.39);
    } else if (cfg.scenario === 'VOLATILE_OPEN') {
      volMult = 2.4;
    } else if (cfg.scenario === 'LOW_LIQUIDITY') {
      volMult = 1.6;
    } else if (cfg.scenario === 'MEAN_REVERTING') {
      drift = (cfg.initialPrice - simRefPrice) * 0.0025;
    }

    const shock = (Math.random() - 0.5) * 2 * (cfg.volatilityPct / 100) * volMult;
    simRefPrice = Math.max(5, Number((simRefPrice * (1 + drift + shock)).toFixed(2)));

    const side = Math.random() < buyBias ? 'BUY' : 'SELL';
    const isMarket = Math.random() < cfg.marketOrderRatio;
    const qty = Math.max(5, Math.round(10 + Math.random() * cfg.maxOrderQty));
    const pIdx = 1 + Math.floor(Math.random() * Math.max(2, cfg.participants));
    const participantId = `SIM-PT${String(pIdx).padStart(2, '0')}`;

    const spreadOffset = (cfg.scenario === 'LOW_LIQUIDITY' ? 0.32 : 0.12) * Math.random();
    const crossing = Math.random() < 0.38;
    const price = isMarket
      ? 0
      : Number(
          Math.max(
            0.05,
            crossing
              ? simRefPrice + (side === 'BUY' ? spreadOffset : -spreadOffset)
              : simRefPrice + (side === 'BUY' ? -spreadOffset * 2.5 : spreadOffset * 2.5)
          ).toFixed(2)
        );

    const res = engine.submitOrder({
      side,
      type: isMarket ? 'MARKET' : 'LIMIT',
      price,
      quantity: qty,
      participantId,
    });

    simStatus.ordersGenerated++;
    simStatus.tradesGenerated += res.trades.length;
    handleTradesForMm(res.trades, midBefore);

    if (mmState.config.enabled && simTickCount % 2 === 0) {
      stepMarketMaker();
    } else if (mmState.config.enabled && res.trades.length > 0) {
      updateMmMarkToMarket();
    }

    broadcastState();
  }

  // REST API Endpoints
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', symbol: engine.symbol, clients: sockets.size });
  });

  app.get('/api/engine/snapshot', (_req, res) => {
    res.json(engine.getSnapshot());
  });

  app.post('/api/orders', (req, res) => {
    const { orderId, side, type, price, quantity, participantId } = req.body ?? {};
    const midBefore = engine.getMidPrice() ?? simRefPrice;
    if (side !== 'BUY' && side !== 'SELL') {
      res.status(400).json({ error: 'Order side must be BUY or SELL.' });
      return;
    }
    if (type !== 'LIMIT' && type !== 'MARKET') {
      res.status(400).json({ error: 'Order type must be LIMIT or MARKET.' });
      return;
    }
    const numQty = Number(quantity);
    if (!Number.isFinite(numQty) || numQty <= 0) {
      res.status(400).json({ error: 'Order quantity must be a positive number.' });
      return;
    }
    const numPrice = type === 'LIMIT' ? Number(price) : 0;
    if (type === 'LIMIT' && (!Number.isFinite(numPrice) || numPrice <= 0)) {
      res.status(400).json({ error: 'Limit order price must be greater than 0.' });
      return;
    }

    const result = engine.submitOrder({
      orderId: typeof orderId === 'string' && orderId.trim() ? orderId.trim() : undefined,
      side,
      type,
      price: numPrice,
      quantity: numQty,
      participantId: typeof participantId === 'string' && participantId.trim() ? participantId.trim() : 'DESK-01',
    });

    handleTradesForMm(result.trades, midBefore);
    if (mmState.config.enabled) {
      stepMarketMaker();
    }
    broadcastState();
    res.json(result);
  });

  app.delete('/api/orders/:orderId', (req, res) => {
    const orderId = req.params.orderId;
    const result = engine.cancelOrder(orderId);
    if (!result.success) {
      res.status(404).json({ error: `Open order ${orderId} not found.` });
      return;
    }
    broadcastState();
    res.json(result);
  });

  app.post('/api/engine/replay', (req, res) => {
    const { rows, datasetId, datasetName, symbol } = req.body ?? {};
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Dataset rows array is required and cannot be empty.' });
      return;
    }
    stopSimTimer();
    simStatus.state = 'IDLE';
    simStatus.elapsedSeconds = 0;
    simStatus.ordersGenerated = 0;
    simStatus.tradesGenerated = 0;

    const cleanRows: RawOrderRow[] = rows
      .filter((r: Partial<RawOrderRow>) => (r.side === 'BUY' || r.side === 'SELL') && Number(r.quantity) > 0)
      .slice(0, 5000)
      .map((r: Partial<RawOrderRow>, i: number) => ({
        orderId: String(r.orderId || `IMP-${i + 1}`),
        timestamp: Number(r.timestamp) || Date.now() - (rows.length - i) * 50,
        orderType: r.orderType === 'MARKET' ? 'MARKET' : 'LIMIT',
        side: r.side === 'SELL' ? 'SELL' : 'BUY',
        price: Number(r.price) || 0,
        quantity: Math.max(1, Math.round(Number(r.quantity))),
        participantId: String(r.participantId || 'PT-01'),
        status: 'NEW',
      }));

    resetMarketMaker(true);
    const snapshot = engine.replayDataset(
      cleanRows,
      String(datasetId || 'custom'),
      String(datasetName || 'Uploaded Dataset'),
      String(symbol || 'EXX-USD')
    );
    simRefPrice = engine.getMidPrice() ?? 100;
    broadcast({ type: 'dataset_activated', payload: { datasetId, datasetName, symbol: engine.symbol } });
    broadcastState();
    res.json(snapshot);
  });

  app.post('/api/engine/reset', (_req, res) => {
    stopSimTimer();
    simStatus.state = 'IDLE';
    simStatus.elapsedSeconds = 0;
    simStatus.ordersGenerated = 0;
    simStatus.tradesGenerated = 0;
    resetMarketMaker(false);
    engine.replayDataset(defaultDataset.rows, defaultDataset.id, defaultDataset.name, defaultDataset.symbol);
    simRefPrice = engine.getMidPrice() ?? 184.5;
    broadcastState();
    res.json(engine.getSnapshot());
  });

  // Simulation endpoints
  app.get('/api/simulation/status', (_req, res) => {
    res.json(simStatus);
  });

  app.post('/api/simulation/control', (req, res) => {
    const { action, config } = req.body ?? {};
    if (action === 'start') {
      stopSimTimer();
      const nextCfg: SimulationConfig = {
        ...simStatus.config,
        ...(config || {}),
      };
      nextCfg.arrivalRateMs = Math.max(100, Math.min(2500, Number(nextCfg.arrivalRateMs) || 420));
      nextCfg.durationSeconds = Math.max(10, Math.min(600, Number(nextCfg.durationSeconds) || 120));
      nextCfg.volatilityPct = Math.max(0.05, Math.min(5, Number(nextCfg.volatilityPct) || 0.25));
      nextCfg.buyBias = Math.max(0.1, Math.min(0.9, Number(nextCfg.buyBias) || 0.5));
      nextCfg.marketOrderRatio = Math.max(0, Math.min(0.6, Number(nextCfg.marketOrderRatio) || 0.22));
      nextCfg.participants = Math.max(2, Math.min(50, Number(nextCfg.participants) || 10));

      if (!nextCfg.seedWithDataset && simStatus.state === 'IDLE') {
        engine.reset({ symbol: engine.symbol, activeDatasetId: engine.activeDatasetId, activeDatasetName: nextCfg.name });
        const mid = nextCfg.initialPrice || 100;
        for (let i = 1; i <= nextCfg.liquidityDepth; i++) {
          engine.submitOrder({
            side: 'BUY',
            type: 'LIMIT',
            price: Number((mid - i * 0.08).toFixed(2)),
            quantity: 80 + i * 15,
            participantId: `SIM-MM${(i % 3) + 1}`,
          });
          engine.submitOrder({
            side: 'SELL',
            type: 'LIMIT',
            price: Number((mid + i * 0.08).toFixed(2)),
            quantity: 80 + i * 15,
            participantId: `SIM-MM${(i % 3) + 1}`,
          });
        }
      }

      simRefPrice = engine.getMidPrice() ?? nextCfg.initialPrice ?? 184.5;
      simTickCount = 0;
      simStatus = {
        state: 'RUNNING',
        config: nextCfg,
        elapsedSeconds: 0,
        ordersGenerated: 0,
        tradesGenerated: 0,
        startedAt: Date.now(),
        runId: `SIM-${Date.now().toString(36).toUpperCase()}`,
      };
      simTimer = setInterval(runSimulationTick, nextCfg.arrivalRateMs);
      broadcastState();
      res.json(simStatus);
      return;
    }

    if (action === 'pause') {
      stopSimTimer();
      if (simStatus.state === 'RUNNING') simStatus.state = 'PAUSED';
      broadcastState();
      res.json(simStatus);
      return;
    }

    if (action === 'resume') {
      if (simStatus.state === 'PAUSED') {
        simStatus.state = 'RUNNING';
        simStatus.startedAt = Date.now() - simStatus.elapsedSeconds * 1000;
        simTimer = setInterval(runSimulationTick, simStatus.config.arrivalRateMs);
      }
      broadcastState();
      res.json(simStatus);
      return;
    }

    if (action === 'reset') {
      stopSimTimer();
      simStatus = {
        state: 'IDLE',
        config: { ...simStatus.config, ...(config || {}) },
        elapsedSeconds: 0,
        ordersGenerated: 0,
        tradesGenerated: 0,
        startedAt: null,
        runId: null,
      };
      broadcastState();
      res.json(simStatus);
      return;
    }

    res.status(400).json({ error: 'Unknown simulation action.' });
  });

  // Market-Making endpoints
  app.get('/api/market-making/status', (_req, res) => {
    res.json(mmState);
  });

  app.post('/api/market-making/config', (req, res) => {
    const incoming = req.body ?? {};
    mmState.config = {
      ...mmState.config,
      ...incoming,
      spreadBps: Math.max(2, Math.min(200, Number(incoming.spreadBps ?? mmState.config.spreadBps))),
      quoteSize: Math.max(5, Math.min(2000, Number(incoming.quoteSize ?? mmState.config.quoteSize))),
      maxInventory: Math.max(50, Math.min(20000, Number(incoming.maxInventory ?? mmState.config.maxInventory))),
      skewFactor: Math.max(0, Math.min(2, Number(incoming.skewFactor ?? mmState.config.skewFactor))),
      requoteThresholdBps: Math.max(1, Math.min(100, Number(incoming.requoteThresholdBps ?? mmState.config.requoteThresholdBps))),
    };
    if (mmState.config.enabled) {
      stepMarketMaker();
    } else {
      if (mmState.activeBidOrderId) engine.cancelOrder(mmState.activeBidOrderId);
      if (mmState.activeAskOrderId) engine.cancelOrder(mmState.activeAskOrderId);
      mmState.activeBidOrderId = null;
      mmState.activeAskOrderId = null;
    }
    broadcastState();
    res.json(mmState);
  });

  app.post('/api/market-making/step', (_req, res) => {
    const wasEnabled = mmState.config.enabled;
    mmState.config.enabled = true;
    stepMarketMaker();
    mmState.config.enabled = wasEnabled;
    broadcastState();
    res.json(mmState);
  });

  app.post('/api/market-making/reset', (_req, res) => {
    resetMarketMaker(true);
    broadcastState();
    res.json(mmState);
  });

  // In-browser Performance Benchmark endpoint (measures engine speed on this device)
  app.post('/api/benchmark', (req, res) => {
    const { orderCount, bookDepthTarget, limitRatio, label, datasetName } = req.body ?? {};
    const result = runEngineBenchmark({
      label: typeof label === 'string' ? label : undefined,
      orderCount: Number(orderCount) || 5000,
      bookDepthTarget: Number(bookDepthTarget) || 300,
      limitRatio: Number(limitRatio) || 0.78,
      datasetName: typeof datasetName === 'string' ? datasetName : 'Browser FIFO Workload',
      environment: 'browser',
    });
    res.json(result);
  });


async function handleApi(url: URL, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const parts = url.pathname.split('/');
  for (const route of routes) {
    const pattern = route.path.split('/');
    if (route.method !== method || pattern.length !== parts.length) continue;
    const params: Record<string, string> = {};
    if (!pattern.every((p, i) => (p.startsWith(':') ? ((params[p.slice(1)] = decodeURIComponent(parts[i])), true) : p === parts[i]))) continue;

    await new Promise((r) => setTimeout(r, 0)); // let loading states paint
    let status = 200;
    let body = '';
    const res: Res = {
      status(code) { status = code; return res; },
      json(data) { body = JSON.stringify(data); },
    };
    try {
      route.handler({ params, body: init.body ? JSON.parse(String(init.body)) : {} }, res);
    } catch (err) {
      console.error(err);
      status = 500;
      body = JSON.stringify({ error: 'Something went wrong while processing the request.' });
    }
    return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
  }
  return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404 });
}

export function installLocalApi() {
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    return url.origin === window.location.origin && url.pathname.startsWith('/api/')
      ? handleApi(url, init)
      : realFetch(input, init);
  };
}
