import { DatasetMetadata, RawOrderRow } from '../shared/types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateOrders(options: {
  prefix: string;
  count: number;
  startPrice: number;
  volatility: number;
  buyProb: number;
  marketRatio: number;
  spreadTicks: number;
  seed: number;
  participants: number;
  baseTimestamp: number;
}): RawOrderRow[] {
  const rng = mulberry32(options.seed);
  const rows: RawOrderRow[] = [];
  let fair = options.startPrice;
  let ts = options.baseTimestamp;

  // Seed initial resting ladder on both sides
  const ladderLevels = 12;
  let idx = 1;
  for (let i = 1; i <= ladderLevels; i++) {
    const qtyBid = Math.round(60 + rng() * 320);
    const qtyAsk = Math.round(60 + rng() * 320);
    const bidPx = Number((fair - (options.spreadTicks * 0.01) / 2 - i * 0.05).toFixed(2));
    const askPx = Number((fair + (options.spreadTicks * 0.01) / 2 + i * 0.05).toFixed(2));
    rows.push({
      orderId: `${options.prefix}-${String(idx++).padStart(5, '0')}`,
      timestamp: ts,
      orderType: 'LIMIT',
      side: 'BUY',
      price: bidPx,
      quantity: qtyBid,
      participantId: `MM-${String(1 + (i % 3)).padStart(2, '0')}`,
      status: 'NEW',
    });
    ts += 40;
    rows.push({
      orderId: `${options.prefix}-${String(idx++).padStart(5, '0')}`,
      timestamp: ts,
      orderType: 'LIMIT',
      side: 'SELL',
      price: askPx,
      quantity: qtyAsk,
      participantId: `MM-${String(1 + ((i + 1) % 3)).padStart(2, '0')}`,
      status: 'NEW',
    });
    ts += 40;
  }

  while (rows.length < options.count) {
    // Geometric random walk with mild mean reversion
    const shock = (rng() - 0.5) * 2 * options.volatility;
    const revert = (options.startPrice - fair) * 0.004;
    fair = Math.max(10, Number((fair + shock + revert).toFixed(2)));

    const side = rng() < options.buyProb ? 'BUY' : 'SELL';
    const isMarket = rng() < options.marketRatio;
    const qty = Math.max(10, Math.round(15 + Math.pow(rng(), 1.8) * 260));
    const participantIdx = 1 + Math.floor(rng() * options.participants);
    const participantId = participantIdx <= 3 ? `MM-0${participantIdx}` : `PT-${String(participantIdx).padStart(2, '0')}`;

    let price = fair;
    if (!isMarket) {
      // Mix of passive depth quotes and aggressive crossing limits
      const aggressive = rng() < 0.36;
      const offset = aggressive
        ? (rng() * 0.14)
        : -(0.02 + Math.pow(rng(), 1.35) * 0.65);
      price = side === 'BUY' ? fair + offset : fair - offset;
      price = Math.max(1, Number((Math.round(price * 20) / 20).toFixed(2)));
    }

    ts += Math.round(25 + rng() * 240);
    rows.push({
      orderId: `${options.prefix}-${String(idx++).padStart(5, '0')}`,
      timestamp: ts,
      orderType: isMarket ? 'MARKET' : 'LIMIT',
      side,
      price: isMarket ? 0 : price,
      quantity: qty,
      participantId,
      status: 'NEW',
    });
  }

  return rows;
}

export function buildSampleDatasets(): DatasetMetadata[] {
  const now = Date.now();
  const baseTs = now - 1000 * 60 * 12;

  const eqRows = generateOrders({
    prefix: 'EQ',
    count: 260,
    startPrice: 184.5,
    volatility: 0.18,
    buyProb: 0.52,
    marketRatio: 0.24,
    spreadTicks: 6,
    seed: 104729,
    participants: 10,
    baseTimestamp: baseTs,
  });

  const volRows = generateOrders({
    prefix: 'OP',
    count: 320,
    startPrice: 412.25,
    volatility: 0.58,
    buyProb: 0.47,
    marketRatio: 0.34,
    spreadTicks: 14,
    seed: 229937,
    participants: 14,
    baseTimestamp: baseTs - 1000 * 60 * 5,
  });

  const liqRows = generateOrders({
    prefix: 'LQ',
    count: 300,
    startPrice: 96.4,
    volatility: 0.09,
    buyProb: 0.51,
    marketRatio: 0.19,
    spreadTicks: 2,
    seed: 551123,
    participants: 12,
    baseTimestamp: baseTs - 1000 * 60 * 2,
  });

  const estimateCsvSize = (rows: RawOrderRow[]) =>
    rows.reduce((sum, r) => sum + 58 + r.orderId.length + r.participantId.length, 64);

  return [
    {
      id: 'ds-sample-equity-regular',
      name: 'EXX Equity — Regular Session',
      source: 'sample',
      symbol: 'EXX-USD',
      fileSizeBytes: estimateCsvSize(eqRows),
      rowCount: eqRows.length,
      columns: ['order_id', 'timestamp', 'order_type', 'side', 'price', 'quantity', 'participant_id', 'status'],
      uploadedAt: now - 1000 * 60 * 10,
      description: 'Balanced continuous-auction equity flow with resting liquidity ladders and 24% market orders.',
      warnings: [],
      rows: eqRows,
      history: [{ timestamp: now - 1000 * 60 * 10, action: 'Loaded built-in sample dataset' }],
    },
    {
      id: 'ds-sample-macro-open',
      name: 'NVQ Index — Volatile Macro Open',
      source: 'sample',
      symbol: 'NVQ-USD',
      fileSizeBytes: estimateCsvSize(volRows),
      rowCount: volRows.length,
      columns: ['order_id', 'timestamp', 'order_type', 'side', 'price', 'quantity', 'participant_id', 'status'],
      uploadedAt: now - 1000 * 60 * 6,
      description: 'High-volatility opening auction flow with wider spreads, sweeping market orders, and sell skew.',
      warnings: [],
      rows: volRows,
      history: [{ timestamp: now - 1000 * 60 * 6, action: 'Loaded built-in sample dataset' }],
    },
    {
      id: 'ds-sample-liquid-tight',
      name: 'QNT Core — Tight-Spread Liquid Book',
      source: 'sample',
      symbol: 'QNT-USD',
      fileSizeBytes: estimateCsvSize(liqRows),
      rowCount: liqRows.length,
      columns: ['order_id', 'timestamp', 'order_type', 'side', 'price', 'quantity', 'participant_id', 'status'],
      uploadedAt: now - 1000 * 60 * 3,
      description: 'Deep institutional book with tight 2-tick spreads ideal for market-making and micro-price analysis.',
      warnings: [],
      rows: liqRows,
      history: [{ timestamp: now - 1000 * 60 * 3, action: 'Loaded built-in sample dataset' }],
    },
  ];
}

export function rowsToCsvString(rows: RawOrderRow[]): string {
  const header = 'order_id,timestamp,order_type,side,price,quantity,participant_id,status';
  const lines = rows.map((r) =>
    [
      r.orderId,
      r.timestamp,
      r.orderType,
      r.side,
      r.price.toFixed(2),
      r.quantity,
      r.participantId,
      r.status,
    ].join(',')
  );
  return [header, ...lines].join('\n');
}
