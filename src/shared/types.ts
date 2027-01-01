export type OrderSide = 'BUY' | 'SELL';
export type OrderType = 'LIMIT' | 'MARKET';
export type OrderStatus =
  | 'NEW'
  | 'PARTIALLY_FILLED'
  | 'FILLED'
  | 'CANCELLED'
  | 'REJECTED';

export interface OrderRecord {
  orderId: string;
  timestamp: number;
  side: OrderSide;
  type: OrderType;
  price: number;
  quantity: number;
  remainingQuantity: number;
  filledQuantity: number;
  participantId: string;
  status: OrderStatus;
  sequence: number;
  rejectionReason?: string;
}

export interface TradeRecord {
  tradeId: string;
  timestamp: number;
  price: number;
  quantity: number;
  buyOrderId: string;
  sellOrderId: string;
  buyerParticipantId: string;
  sellerParticipantId: string;
  aggressorSide: OrderSide;
  latencyUs: number;
  sequence: number;
}

export interface PriceLevel {
  price: number;
  totalQuantity: number;
  orderCount: number;
  cumulativeQuantity: number;
  orders: Array<{
    orderId: string;
    participantId: string;
    remainingQuantity: number;
    originalQuantity: number;
    timestamp: number;
    sequence: number;
  }>;
}

export interface EngineEvent {
  eventId: string;
  timestamp: number;
  type: 'ORDER_ACCEPTED' | 'ORDER_MATCHED' | 'PARTIAL_FILL' | 'ORDER_FILLED' | 'ORDER_CANCELLED' | 'ORDER_REJECTED' | 'BOOK_RESET';
  summary: string;
  orderId?: string;
  tradeId?: string;
  price?: number;
  quantity?: number;
  side?: OrderSide;
  latencyUs?: number;
}

export interface MarketMetrics {
  totalOrdersProcessed: number;
  executedTrades: number;
  pendingOrders: number;
  cancelledOrders: number;
  rejectedOrders: number;
  avgExecutionLatencyUs: number;
  medianLatencyUs: number;
  p95LatencyUs: number;
  p99LatencyUs: number;
  bestBid: number | null;
  bestAsk: number | null;
  midPrice: number | null;
  spread: number | null;
  spreadBps: number | null;
  lastPrice: number | null;
  vwap: number | null;
  tradingVolume: number;
  tradingNotional: number;
  orderBookImbalance: number; // -1 to +1
  orderFlowImbalance: number; // -1 to +1
  bidDepthTotal: number;
  askDepthTotal: number;
  activeBidLevels: number;
  activeAskLevels: number;
}

export interface PriceSeriesPoint {
  index: number;
  timestamp: number;
  label: string;
  price: number;
  midPrice: number | null;
  vwap: number | null;
  spread: number;
  volume: number;
  buyVolume: number;
  sellVolume: number;
  imbalance: number;
  orderFlow: number;
}

export interface EngineSnapshot {
  symbol: string;
  activeDatasetId: string | null;
  activeDatasetName: string;
  timestamp: number;
  bids: PriceLevel[];
  asks: PriceLevel[];
  openOrders: OrderRecord[];
  recentOrders: OrderRecord[];
  trades: TradeRecord[];
  events: EngineEvent[];
  metrics: MarketMetrics;
  priceSeries: PriceSeriesPoint[];
}

export interface RawOrderRow {
  orderId: string;
  timestamp: number;
  orderType: OrderType;
  side: OrderSide;
  price: number;
  quantity: number;
  participantId: string;
  status: OrderStatus;
}

export interface DatasetColumnMapping {
  orderId?: string;
  timestamp?: string;
  orderType?: string;
  side?: string;
  price?: string;
  quantity?: string;
  participantId?: string;
  status?: string;
}

export interface DatasetMetadata {
  id: string;
  name: string;
  source: 'sample' | 'upload' | 'combined' | 'simulation';
  symbol: string;
  fileSizeBytes: number;
  rowCount: number;
  columns: string[];
  uploadedAt: number;
  description?: string;
  columnMapping?: DatasetColumnMapping;
  warnings: string[];
  rows: RawOrderRow[];
  history: Array<{ timestamp: number; action: string }>;
}

export interface SimulationConfig {
  name: string;
  scenario: 'BALANCED' | 'BULL_TREND' | 'BEAR_TREND' | 'VOLATILE_OPEN' | 'LOW_LIQUIDITY' | 'MEAN_REVERTING' | 'CUSTOM';
  participants: number;
  initialPrice: number;
  volatilityPct: number;
  liquidityDepth: number; // orders per side seeded initially
  buyBias: number; // 0.1 to 0.9
  arrivalRateMs: number; // ms between generated orders
  durationSeconds: number;
  marketOrderRatio: number; // 0.0 to 0.5
  maxOrderQty: number;
  tickSize: number;
  datasetId: string | null;
  seedWithDataset: boolean;
}

export interface SimulationStatus {
  state: 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED';
  config: SimulationConfig;
  elapsedSeconds: number;
  ordersGenerated: number;
  tradesGenerated: number;
  startedAt: number | null;
  runId: string | null;
}

export interface MarketMakingConfig {
  enabled: boolean;
  spreadBps: number;
  quoteSize: number;
  maxInventory: number;
  skewFactor: number; // inventory skew per unit in bps
  requoteThresholdBps: number;
  participantId: string;
  orderBookLevels: number;
}

export interface MarketMakingPoint {
  step: number;
  label: string;
  realizedPnl: number;
  unrealizedPnl: number;
  totalPnl: number;
  inventory: number;
  midPrice: number;
  spreadCaptured: number;
}

export interface MarketMakingState {
  config: MarketMakingConfig;
  realizedPnl: number;
  unrealizedPnl: number;
  totalPnl: number;
  inventory: number;
  avgEntryPrice: number;
  cashBalance: number;
  activeBidOrderId: string | null;
  activeAskOrderId: string | null;
  activeBidPrice: number | null;
  activeAskPrice: number | null;
  quotesPlaced: number;
  quotesCancelled: number;
  fillsCount: number;
  fillRate: number;
  spreadCaptured: number;
  adverseSelection: number;
  maxDrawdown: number;
  peakPnl: number;
  equityCurve: MarketMakingPoint[];
}

export interface QuantExperimentResult {
  id: string;
  timestamp: number;
  name: string;
  datasetId: string;
  datasetName: string;
  modelType: 'AR1_MIDPRICE' | 'OBI_LINEAR' | 'OFI_LOGISTIC' | 'DUAL_SIGNAL_OLS';
  trainRatio: number;
  horizonTicks: number;
  sampleCount: number;
  trainCount: number;
  testCount: number;
  metrics: {
    mae: number;
    rmse: number;
    rSquared: number;
    directionalAccuracy: number;
    baselineAccuracy: number;
    precision: number;
    recall: number;
    f1Score: number;
  };
  coefficients: Array<{ feature: string; weight: number; stdError: number }>;
  predictions: Array<{
    index: number;
    actual: number;
    predicted: number;
    baseline: number;
    obi: number;
    ofi: number;
  }>;
  summaryMetrics: {
    avgSpread: number;
    avgSpreadBps: number;
    vwapDeviationBps: number;
    avgObi: number;
    avgOfi: number;
    avgDepth: number;
    kyleLambda: number; // price impact slope
    effectiveSpreadBps: number;
    realizedVolatilityPct: number;
  };
  impactCurve: Array<{ qty: number; buyImpactBps: number; sellImpactBps: number; avgSlippageBps: number }>;
}

export interface BenchmarkResult {
  id: string;
  timestamp: number;
  label: string;
  orderCount: number;
  bookDepthTarget: number;
  limitRatio: number;
  datasetName: string;
  ordersPerSecond: number;
  totalDurationMs: number;
  medianLatencyUs: number;
  meanLatencyUs: number;
  p95LatencyUs: number;
  p99LatencyUs: number;
  minLatencyUs: number;
  maxLatencyUs: number;
  tradesExecuted: number;
  memoryBeforeMb: number | null;
  memoryAfterMb: number | null;
  memoryDeltaMb: number | null;
  environment: 'browser' | 'server';
  latencyHistogram: Array<{ bucket: string; count: number }>;
  throughputCurve: Array<{ batch: number; ops: number; bookSize: number; p95Us: number }>;
}

export interface HistoricalReport {
  id: string;
  timestamp: number;
  type: 'SIMULATION' | 'QUANT_RESEARCH' | 'BENCHMARK' | 'MARKET_MAKING' | 'DATASET_REPLAY';
  title: string;
  datasetId: string | null;
  datasetName: string;
  configSummary: string;
  keyMetrics: Record<string, string | number>;
  findings: string[];
  payload?: unknown;
}

export type AppRoute = 'landing' | 'login' | 'dashboard';

export type DashboardSection =
  | 'overview'
  | 'orderbook'
  | 'matching'
  | 'simulation'
  | 'market-making'
  | 'quant'
  | 'performance'
  | 'datasets'
  | 'reports'
  | 'settings';

export interface UserSession {
  email: string;
  displayName: string;
  role: string;
  mode: 'DEMO';
  signedInAt: number;
}

export interface ServerWsMessage {
  type:
    | 'snapshot'
    | 'event'
    | 'trade'
    | 'simulation'
    | 'market_making'
    | 'dataset_activated'
    | 'error';
  payload: unknown;
}
