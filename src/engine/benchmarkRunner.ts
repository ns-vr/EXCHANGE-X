import { BenchmarkResult } from '../shared/types';
import { MatchingEngine } from './matchingEngine';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

function readMemoryMb(): number | null {
  try {
    if (typeof process !== 'undefined' && typeof process.memoryUsage === 'function') {
      return Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2));
    }
    const perf = performance as unknown as { memory?: { usedJSHeapSize: number } };
    if (perf?.memory?.usedJSHeapSize) {
      return Number((perf.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2));
    }
  } catch {
    return null;
  }
  return null;
}

export function runEngineBenchmark(params: {
  label?: string;
  orderCount: number;
  bookDepthTarget: number;
  limitRatio: number;
  datasetName?: string;
  environment: 'browser' | 'server';
}): BenchmarkResult {
  const orderCount = Math.max(500, Math.min(50_000, Math.floor(params.orderCount)));
  const bookDepthTarget = Math.max(10, Math.min(5_000, Math.floor(params.bookDepthTarget)));
  const limitRatio = Math.max(0.2, Math.min(0.98, params.limitRatio));

  const engine = new MatchingEngine('BENCH', 0.01);
  const memBefore = readMemoryMb();

  // Pre-seed order book to target resting depth
  let seedPrice = 100.0;
  let seq = 0;
  for (let i = 1; i <= bookDepthTarget; i++) {
    const step = (i % 40) * 0.01 + 0.01;
    engine.submitOrder({
      orderId: `SEED-B-${++seq}`,
      side: 'BUY',
      type: 'LIMIT',
      price: Number((seedPrice - step).toFixed(2)),
      quantity: 50 + (i % 200),
      participantId: 'MM-SEED',
    });
    engine.submitOrder({
      orderId: `SEED-S-${++seq}`,
      side: 'SELL',
      type: 'LIMIT',
      price: Number((seedPrice + step).toFixed(2)),
      quantity: 50 + (i % 200),
      participantId: 'MM-SEED',
    });
  }

  // Deterministic pseudo-random workload generated before timing
  let rngState = 0x5f3759df;
  const rand = () => {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return ((rngState >>> 0) % 100000) / 100000;
  };

  const workload = Array.from({ length: orderCount }, (_, idx) => {
    const side: 'BUY' | 'SELL' = rand() < 0.5 ? 'BUY' : 'SELL';
    const isLimit = rand() < limitRatio;
    const drift = (rand() - 0.5) * 0.6;
    seedPrice = Math.max(10, seedPrice + drift * 0.05);
    const price = Number((seedPrice + (side === 'BUY' ? -0.15 : 0.15) + drift * 0.4).toFixed(2));
    const quantity = 10 + Math.floor(rand() * 190);
    return {
      orderId: `BM-${idx + 1}`,
      side,
      type: (isLimit ? 'LIMIT' : 'MARKET') as 'LIMIT' | 'MARKET',
      price,
      quantity,
      participantId: `BM-PT-${(idx % 20) + 1}`,
    };
  });

  const latencies: number[] = new Array(orderCount);
  const batches = 8;
  const batchSize = Math.max(1, Math.floor(orderCount / batches));
  const throughputCurve: BenchmarkResult['throughputCurve'] = [];

  const totalStart = performance.now();
  let batchStart = totalStart;
  let tradesExecuted = 0;

  for (let i = 0; i < orderCount; i++) {
    const t0 = performance.now();
    const res = engine.submitOrder(workload[i]);
    const t1 = performance.now();
    latencies[i] = (t1 - t0) * 1000;
    tradesExecuted += res.trades.length;

    if ((i + 1) % batchSize === 0 || i === orderCount - 1) {
      const now = performance.now();
      const elapsedSec = Math.max(1e-6, (now - batchStart) / 1000);
      const countInBatch = (i % batchSize) + 1;
      const slice = latencies.slice(Math.max(0, i - countInBatch + 1), i + 1).sort((a, b) => a - b);
      throughputCurve.push({
        batch: throughputCurve.length + 1,
        ops: Math.round(countInBatch / elapsedSec),
        bookSize: engine.getMetrics().pendingOrders,
        p95Us: Number(percentile(slice, 95).toFixed(2)),
      });
      batchStart = now;
    }
  }

  const totalDurationMs = Math.max(0.01, performance.now() - totalStart);
  const memAfter = readMemoryMb();
  const sorted = [...latencies].sort((a, b) => a - b);
  const meanLatencyUs = sorted.reduce((acc, v) => acc + v, 0) / sorted.length;

  // Build latency histogram dynamically around real distribution
  const maxForBuckets = Math.max(10, percentile(sorted, 99) * 1.15);
  const bucketCount = 8;
  const bucketStep = maxForBuckets / bucketCount;
  const histogram = Array.from({ length: bucketCount }, (_, i) => {
    const lo = i * bucketStep;
    const hi = (i + 1) * bucketStep;
    return {
      bucket: i === bucketCount - 1 ? `${lo.toFixed(0)}+ µs` : `${lo.toFixed(0)}–${hi.toFixed(0)} µs`,
      count: 0,
    };
  });
  for (const l of latencies) {
    const idx = Math.min(bucketCount - 1, Math.floor(l / bucketStep));
    histogram[idx].count++;
  }

  return {
    id: `BM-${Date.now().toString(36).toUpperCase()}`,
    timestamp: Date.now(),
    label: params.label?.trim() || `${orderCount.toLocaleString()} orders · Depth ${bookDepthTarget}`,
    orderCount,
    bookDepthTarget,
    limitRatio,
    datasetName: params.datasetName || 'Synthetic FIFO Workload',
    ordersPerSecond: Math.round(orderCount / (totalDurationMs / 1000)),
    totalDurationMs: Number(totalDurationMs.toFixed(2)),
    medianLatencyUs: Number(percentile(sorted, 50).toFixed(2)),
    meanLatencyUs: Number(meanLatencyUs.toFixed(2)),
    p95LatencyUs: Number(percentile(sorted, 95).toFixed(2)),
    p99LatencyUs: Number(percentile(sorted, 99).toFixed(2)),
    minLatencyUs: Number(sorted[0].toFixed(2)),
    maxLatencyUs: Number(sorted[sorted.length - 1].toFixed(2)),
    tradesExecuted,
    memoryBeforeMb: memBefore,
    memoryAfterMb: memAfter,
    memoryDeltaMb: memBefore !== null && memAfter !== null ? Number((memAfter - memBefore).toFixed(2)) : null,
    environment: params.environment,
    latencyHistogram: histogram,
    throughputCurve,
  };
}
