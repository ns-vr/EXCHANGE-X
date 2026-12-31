import { QuantExperimentResult, RawOrderRow } from '../shared/types';
import { MatchingEngine } from './matchingEngine';

interface TickFeature {
  index: number;
  mid: number;
  spread: number;
  spreadBps: number;
  vwap: number;
  obi: number;
  ofi: number;
  depth: number;
  prevReturnBps: number;
  futureReturnBps: number;
  tradeVolume: number;
  priceChangeBps: number;
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const A = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(A[pivotRow][col]) < 1e-12) {
      A[col][col] = 1e-6;
    } else if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
    }
    const diag = A[col][col];
    for (let c = col; c <= n; c++) A[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      for (let c = col; c <= n; c++) A[r][c] -= factor * A[col][c];
    }
  }
  return A.map((row) => row[n]);
}

function invertMatrix(matrix: number[][]): number[][] {
  const n = matrix.length;
  const I = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
  );
  const cols: number[][] = [];
  for (let c = 0; c < n; c++) {
    cols.push(solveLinearSystem(matrix, I.map((row) => row[c])));
  }
  return Array.from({ length: n }, (_, r) => cols.map((col) => col[r]));
}

function fitOLS(X: number[][], y: number[], ridge = 1e-4): { weights: number[]; stdErrors: number[] } {
  const n = X.length;
  const p = X[0].length;
  const xtx = Array.from({ length: p }, () => Array(p).fill(0));
  const xty = Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    for (let a = 0; a < p; a++) {
      xty[a] += X[i][a] * y[i];
      for (let b = 0; b < p; b++) {
        xtx[a][b] += X[i][a] * X[i][b];
      }
    }
  }
  for (let a = 1; a < p; a++) xtx[a][a] += ridge;

  const weights = solveLinearSystem(xtx, xty);
  const inv = invertMatrix(xtx);

  let rss = 0;
  for (let i = 0; i < n; i++) {
    let pred = 0;
    for (let a = 0; a < p; a++) pred += X[i][a] * weights[a];
    const err = y[i] - pred;
    rss += err * err;
  }
  const sigma2 = n > p ? rss / (n - p) : 0;
  const stdErrors = inv.map((row, i) => Math.sqrt(Math.max(0, sigma2 * row[i])));
  return { weights, stdErrors };
}

function sigmoid(z: number): number {
  const clamped = Math.max(-30, Math.min(30, z));
  return 1 / (1 + Math.exp(-clamped));
}

function fitLogistic(X: number[][], yBinary: number[]): { weights: number[]; stdErrors: number[] } {
  const n = X.length;
  const p = X[0].length;
  const w = Array(p).fill(0);
  const lr = 0.08;
  const iters = 260;

  for (let iter = 0; iter < iters; iter++) {
    const grad = Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      let z = 0;
      for (let a = 0; a < p; a++) z += X[i][a] * w[a];
      const err = sigmoid(z) - yBinary[i];
      for (let a = 0; a < p; a++) grad[a] += err * X[i][a];
    }
    for (let a = 0; a < p; a++) {
      const reg = a === 0 ? 0 : 0.002 * w[a];
      w[a] -= lr * (grad[a] / n + reg);
    }
  }

  // Approximate diagonal Fisher SE
  const diag = Array(p).fill(1e-4);
  for (let i = 0; i < n; i++) {
    let z = 0;
    for (let a = 0; a < p; a++) z += X[i][a] * w[a];
    const pr = sigmoid(z);
    const wt = Math.max(1e-4, pr * (1 - pr));
    for (let a = 0; a < p; a++) diag[a] += wt * X[i][a] * X[i][a];
  }
  const stdErrors = diag.map((d) => 1 / Math.sqrt(d));
  return { weights: w, stdErrors };
}

export function runQuantExperiment(params: {
  name: string;
  datasetId: string;
  datasetName: string;
  rows: RawOrderRow[];
  modelType: QuantExperimentResult['modelType'];
  trainRatio: number;
  horizonTicks: number;
}): QuantExperimentResult {
  const sorted = [...params.rows].sort((a, b) => a.timestamp - b.timestamp);
  const engine = new MatchingEngine('RESEARCH', 0.01);
  const rawSamples: Array<{
    mid: number;
    spread: number;
    spreadBps: number;
    vwap: number;
    obi: number;
    ofi: number;
    depth: number;
    tradeVolume: number;
    effectiveSpreadBps: number;
  }> = [];

  for (const row of sorted) {
    const res = engine.submitOrder({
      orderId: row.orderId,
      timestamp: row.timestamp,
      side: row.side,
      type: row.orderType,
      price: row.price,
      quantity: row.quantity,
      participantId: row.participantId,
    });
    const m = engine.getMetrics();
    if (m.midPrice !== null && m.midPrice > 0) {
      const tradeVol = res.trades.reduce((sum, t) => sum + t.quantity, 0);
      const effSpread =
        res.trades.length > 0
          ? (2 * Math.abs(res.trades[0].price - m.midPrice) / m.midPrice) * 10000
          : m.spreadBps ?? 0;
      rawSamples.push({
        mid: m.midPrice,
        spread: m.spread ?? 0,
        spreadBps: m.spreadBps ?? 0,
        vwap: m.vwap ?? m.midPrice,
        obi: m.orderBookImbalance,
        ofi: m.orderFlowImbalance,
        depth: m.bidDepthTotal + m.askDepthTotal,
        tradeVolume: tradeVol,
        effectiveSpreadBps: effSpread,
      });
    }
  }

  const h = Math.max(1, Math.min(20, Math.floor(params.horizonTicks)));
  const features: TickFeature[] = [];
  for (let i = 1; i < rawSamples.length - h; i++) {
    const cur = rawSamples[i];
    const prev = rawSamples[i - 1];
    const fut = rawSamples[i + h];
    const prevRet = ((cur.mid - prev.mid) / prev.mid) * 10000;
    const futRet = ((fut.mid - cur.mid) / cur.mid) * 10000;
    features.push({
      index: i,
      mid: cur.mid,
      spread: cur.spread,
      spreadBps: cur.spreadBps,
      vwap: cur.vwap,
      obi: cur.obi,
      ofi: cur.ofi,
      depth: cur.depth,
      prevReturnBps: prevRet,
      futureReturnBps: futRet,
      tradeVolume: cur.tradeVolume,
      priceChangeBps: Math.abs(prevRet),
    });
  }

  if (features.length < 16) {
    throw new Error('Selected dataset has too few valid mid-price observations for train/test modeling. Need at least 25 orders with two-sided quotes.');
  }

  const trainRatio = Math.max(0.5, Math.min(0.85, params.trainRatio));
  const splitIdx = Math.max(10, Math.min(features.length - 5, Math.floor(features.length * trainRatio)));
  const train = features.slice(0, splitIdx);
  const test = features.slice(splitIdx);

  let featureNames: string[];
  let buildRow: (f: TickFeature) => number[];
  if (params.modelType === 'AR1_MIDPRICE') {
    featureNames = ['Intercept', 'Lagged Return (bps)'];
    buildRow = (f) => [1, f.prevReturnBps];
  } else if (params.modelType === 'OBI_LINEAR') {
    featureNames = ['Intercept', 'Order Book Imbalance (OBI)'];
    buildRow = (f) => [1, f.obi];
  } else if (params.modelType === 'OFI_LOGISTIC') {
    featureNames = ['Intercept', 'Order Flow Imbalance (OFI)', 'OBI'];
    buildRow = (f) => [1, f.ofi, f.obi];
  } else {
    featureNames = ['Intercept', 'OBI', 'OFI', 'Lagged Return (bps)', 'Spread (bps)'];
    buildRow = (f) => [1, f.obi, f.ofi, f.prevReturnBps, f.spreadBps];
  }

  const XTrain = train.map(buildRow);
  const yTrain = train.map((f) => f.futureReturnBps);
  const XTest = test.map(buildRow);
  const yTest = test.map((f) => f.futureReturnBps);

  const isLogistic = params.modelType === 'OFI_LOGISTIC';
  const fit = isLogistic
    ? fitLogistic(XTrain, yTrain.map((v) => (v >= 0 ? 1 : 0)))
    : fitOLS(XTrain, yTrain);

  const testMean = yTest.reduce((s, v) => s + v, 0) / yTest.length;
  const trainMean = yTrain.reduce((s, v) => s + v, 0) / yTrain.length;
  const upBaseline = yTrain.filter((v) => v >= 0).length / yTrain.length >= 0.5 ? 1 : 0;

  let absErrSum = 0;
  let sqErrSum = 0;
  let totSqSum = 0;
  let dirCorrect = 0;
  let baseCorrect = 0;
  let tp = 0;
  let fp = 0;
  let fn = 0;

  const predictions: QuantExperimentResult['predictions'] = [];
  for (let i = 0; i < test.length; i++) {
    let rawScore = 0;
    for (let a = 0; a < fit.weights.length; a++) rawScore += XTest[i][a] * fit.weights[a];
    const actual = yTest[i];
    const predicted = isLogistic ? (sigmoid(rawScore) - 0.5) * 16 : rawScore;
    const baseline = isLogistic ? (upBaseline === 1 ? 1 : -1) : trainMean;

    const err = actual - predicted;
    absErrSum += Math.abs(err);
    sqErrSum += err * err;
    totSqSum += Math.pow(actual - testMean, 2);

    const actualUp = actual >= 0 ? 1 : 0;
    const predUp = isLogistic ? (sigmoid(rawScore) >= 0.5 ? 1 : 0) : (predicted >= 0 ? 1 : 0);
    if (predUp === actualUp) dirCorrect++;
    if (upBaseline === actualUp) baseCorrect++;
    if (predUp === 1 && actualUp === 1) tp++;
    if (predUp === 1 && actualUp === 0) fp++;
    if (predUp === 0 && actualUp === 1) fn++;

    predictions.push({
      index: i + 1,
      actual: Number(actual.toFixed(3)),
      predicted: Number(predicted.toFixed(3)),
      baseline: Number(baseline.toFixed(3)),
      obi: Number(test[i].obi.toFixed(3)),
      ofi: Number(test[i].ofi.toFixed(3)),
    });
  }

  const mae = absErrSum / test.length;
  const rmse = Math.sqrt(sqErrSum / test.length);
  const rSquared = totSqSum > 1e-8 ? 1 - sqErrSum / totSqSum : 0;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  // Market microstructure summary metrics
  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const avgSpread = avg(rawSamples.map((s) => s.spread));
  const avgSpreadBps = avg(rawSamples.map((s) => s.spreadBps));
  const avgObi = avg(rawSamples.map((s) => s.obi));
  const avgOfi = avg(rawSamples.map((s) => s.ofi));
  const avgDepth = avg(rawSamples.map((s) => s.depth));
  const avgEffSpread = avg(rawSamples.map((s) => s.effectiveSpreadBps));
  const lastSample = rawSamples[rawSamples.length - 1];
  const vwapDevBps = lastSample && lastSample.vwap > 0 ? ((lastSample.mid - lastSample.vwap) / lastSample.vwap) * 10000 : 0;

  // Kyle's lambda (regression of |Δmid| bps on signed trade volume)
  let num = 0;
  let den = 0;
  for (const f of features) {
    if (f.tradeVolume > 0) {
      num += f.tradeVolume * f.priceChangeBps;
      den += f.tradeVolume * f.tradeVolume;
    }
  }
  const kyleLambda = den > 0 ? num / den : 0;

  // Realized volatility (%)
  const rets = features.map((f) => f.prevReturnBps / 100); // % per tick
  const meanRet = avg(rets);
  const varRet = avg(rets.map((r) => (r - meanRet) ** 2));
  const realizedVolPct = Math.sqrt(varRet) * Math.sqrt(features.length);

  // Actual simulated book-walking price impact curve from final snapshot
  const snap = engine.getSnapshot(24);
  const midRef = snap.metrics.midPrice ?? 100;
  const qtyBuckets = [50, 150, 300, 600, 1000, 1500, 2200];
  const impactCurve = qtyBuckets.map((qty) => {
    const walk = (levels: typeof snap.asks, isBuy: boolean) => {
      let rem = qty;
      let cost = 0;
      let filled = 0;
      for (const lvl of levels) {
        const take = Math.min(rem, lvl.totalQuantity);
        cost += take * lvl.price;
        filled += take;
        rem -= take;
        if (rem <= 0) break;
      }
      if (filled === 0) return 0;
      if (rem > 0 && levels.length > 0) {
        const edge = levels[levels.length - 1].price * (isBuy ? 1.003 : 0.997);
        cost += rem * edge;
        filled += rem;
      }
      const avgPx = cost / filled;
      return Math.max(0, ((isBuy ? avgPx - midRef : midRef - avgPx) / midRef) * 10000);
    };
    const buyImp = walk(snap.asks, true);
    const sellImp = walk(snap.bids, false);
    return {
      qty,
      buyImpactBps: Number(buyImp.toFixed(2)),
      sellImpactBps: Number(sellImp.toFixed(2)),
      avgSlippageBps: Number(((buyImp + sellImp) / 2).toFixed(2)),
    };
  });

  return {
    id: `QNT-${Date.now().toString(36).toUpperCase()}`,
    timestamp: Date.now(),
    name: params.name.trim() || `${params.modelType} (${params.datasetName})`,
    datasetId: params.datasetId,
    datasetName: params.datasetName,
    modelType: params.modelType,
    trainRatio,
    horizonTicks: h,
    sampleCount: features.length,
    trainCount: train.length,
    testCount: test.length,
    metrics: {
      mae: Number(mae.toFixed(4)),
      rmse: Number(rmse.toFixed(4)),
      rSquared: Number(rSquared.toFixed(4)),
      directionalAccuracy: Number(((dirCorrect / test.length) * 100).toFixed(2)),
      baselineAccuracy: Number(((baseCorrect / test.length) * 100).toFixed(2)),
      precision: Number((precision * 100).toFixed(2)),
      recall: Number((recall * 100).toFixed(2)),
      f1Score: Number((f1 * 100).toFixed(2)),
    },
    coefficients: featureNames.map((feature, i) => ({
      feature,
      weight: Number(fit.weights[i].toFixed(4)),
      stdError: Number(fit.stdErrors[i].toFixed(4)),
    })),
    predictions: predictions.slice(-80),
    summaryMetrics: {
      avgSpread: Number(avgSpread.toFixed(4)),
      avgSpreadBps: Number(avgSpreadBps.toFixed(2)),
      vwapDeviationBps: Number(vwapDevBps.toFixed(2)),
      avgObi: Number(avgObi.toFixed(4)),
      avgOfi: Number(avgOfi.toFixed(4)),
      avgDepth: Math.round(avgDepth),
      kyleLambda: Number(kyleLambda.toFixed(5)),
      effectiveSpreadBps: Number(avgEffSpread.toFixed(2)),
      realizedVolatilityPct: Number(realizedVolPct.toFixed(3)),
    },
    impactCurve,
  };
}
