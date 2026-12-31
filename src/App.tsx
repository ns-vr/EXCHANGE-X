import { LocalSocket } from './localServer';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppRoute,
  BenchmarkResult,
  DashboardSection,
  DatasetMetadata,
  EngineSnapshot,
  HistoricalReport,
  MarketMakingConfig,
  MarketMakingState,
  OrderSide,
  OrderType,
  QuantExperimentResult,
  ServerWsMessage,
  SimulationConfig,
  SimulationStatus,
  UserSession,
} from './shared/types';
import { buildSampleDatasets } from './engine/sampleDatasets';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { DashboardLayout } from './components/dashboard/DashboardLayout';
import { OverviewView } from './components/dashboard/OverviewView';
import { OrderBookView } from './components/dashboard/OrderBookView';
import { MatchingEngineView } from './components/dashboard/MatchingEngineView';
import { MarketSimulationView } from './components/dashboard/MarketSimulationView';
import { MarketMakingView } from './components/dashboard/MarketMakingView';
import { QuantResearchView } from './components/dashboard/QuantResearchView';
import { PerformanceLabView } from './components/dashboard/PerformanceLabView';
import { DatasetManagerView } from './components/dashboard/DatasetManagerView';
import { ReportsHistoryView } from './components/dashboard/ReportsHistoryView';
import { SettingsView } from './components/dashboard/SettingsView';
import { ToastItem, ToastStack } from './components/ui/Primitives';

const STORAGE_KEYS = {
  datasets: 'exchangex.datasets.v1',
  experiments: 'exchangex.experiments.v1',
  benchmarks: 'exchangex.benchmarks.v1',
  reports: 'exchangex.reports.v1',
  session: 'exchangex.demoSession.v1',
  theme: 'exchangex.theme.v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_SIM_STATUS: SimulationStatus = {
  state: 'IDLE',
  config: {
    name: 'Balanced Continuous Flow',
    scenario: 'BALANCED',
    participants: 10,
    initialPrice: 184.5,
    volatilityPct: 0.25,
    liquidityDepth: 12,
    buyBias: 0.5,
    arrivalRateMs: 420,
    durationSeconds: 120,
    marketOrderRatio: 0.22,
    maxOrderQty: 180,
    tickSize: 0.01,
    datasetId: 'ds-sample-equity-regular',
    seedWithDataset: true,
  },
  elapsedSeconds: 0,
  ordersGenerated: 0,
  tradesGenerated: 0,
  startedAt: null,
  runId: null,
};

const DEFAULT_MM_STATE: MarketMakingState = {
  config: {
    enabled: false,
    spreadBps: 14,
    quoteSize: 60,
    maxInventory: 600,
    skewFactor: 0.06,
    requoteThresholdBps: 4,
    participantId: 'MM-AUTO',
    orderBookLevels: 1,
  },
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

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = readJson<'dark' | 'light'>(STORAGE_KEYS.theme, 'dark');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [session, setSession] = useState<UserSession | null>(() =>
    readJson<UserSession | null>(STORAGE_KEYS.session, null)
  );
  const [route, setRoute] = useState<AppRoute>('landing');
  const [activeSection, setActiveSection] = useState<DashboardSection>('overview');

  const [datasets, setDatasets] = useState<DatasetMetadata[]>(() => {
    const saved = readJson<DatasetMetadata[]>(STORAGE_KEYS.datasets, []);
    return saved.length > 0 ? saved : buildSampleDatasets();
  });
  const [experiments, setExperiments] = useState<QuantExperimentResult[]>(() =>
    readJson<QuantExperimentResult[]>(STORAGE_KEYS.experiments, [])
  );
  const [benchmarks, setBenchmarks] = useState<BenchmarkResult[]>(() =>
    readJson<BenchmarkResult[]>(STORAGE_KEYS.benchmarks, [])
  );
  const [reports, setReports] = useState<HistoricalReport[]>(() =>
    readJson<HistoricalReport[]>(STORAGE_KEYS.reports, [])
  );

  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [simStatus, setSimStatus] = useState<SimulationStatus>(DEFAULT_SIM_STATUS);
  const [mmState, setMmState] = useState<MarketMakingState>(DEFAULT_MM_STATE);
  const [wsConnected, setWsConnected] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const wsRef = useRef<LocalSocket | null>(null);

  const notify = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Sync Tailwind v4 dark/light class on <html>
  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') {
      html.classList.add('dark');
      html.classList.remove('light');
    } else {
      html.classList.add('light');
      html.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(theme));
    } catch {
      // ignore quota errors
    }
  }, [theme]);

  // Persist user libraries cleanly
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.datasets, JSON.stringify(datasets));
    } catch {
      // ignore quota errors
    }
  }, [datasets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.experiments, JSON.stringify(experiments.slice(0, 20)));
    } catch {
      // ignore quota errors
    }
  }, [experiments]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.benchmarks, JSON.stringify(benchmarks.slice(0, 25)));
    } catch {
      // ignore quota errors
    }
  }, [benchmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.reports, JSON.stringify(reports.slice(0, 50)));
    } catch {
      // ignore quota errors
    }
  }, [reports]);

  // Initial REST snapshot + resilient WebSocket live stream
  useEffect(() => {
    let active = true;
    let reconnectTimer: number | null = null;

    fetch('/api/engine/snapshot')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setSnapshot(data);
      })
      .catch(() => {});

    fetch('/api/simulation/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setSimStatus(data);
      })
      .catch(() => {});

    fetch('/api/market-making/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setMmState(data);
      })
      .catch(() => {});

    const connectWs = () => {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new LocalSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (active) setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as ServerWsMessage;
          if (msg.type === 'snapshot') {
            setSnapshot(msg.payload as EngineSnapshot);
          } else if (msg.type === 'simulation') {
            setSimStatus(msg.payload as SimulationStatus);
          } else if (msg.type === 'market_making') {
            setMmState(msg.payload as MarketMakingState);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connectWs, 1800);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connectWs();

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Backend action wrappers
  const handleSubmitOrder = async (order: {
    orderId?: string;
    side: OrderSide;
    type: OrderType;
    price?: number;
    quantity: number;
    participantId: string;
  }) => {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(order),
    });
    const data = await res.json();
    if (!res.ok) {
      notify('error', data?.error || 'Order submission failed.');
      return;
    }
    if (data.order?.status === 'REJECTED') {
      notify('error', data.order.rejectionReason || 'Order rejected.');
    } else if (data.trades?.length > 0) {
      const totalFill = data.trades.reduce((s: number, t: { quantity: number }) => s + t.quantity, 0);
      notify('success', `Executed ${totalFill} sh across ${data.trades.length} fill(s) (${data.latencyUs} µs).`);
    } else {
      notify('info', `Accepted ${data.order.side} ${data.order.orderId} into FIFO book.`);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { method: 'DELETE' });
    if (!res.ok) {
      notify('error', `Could not cancel order ${orderId}.`);
      return;
    }
    notify('info', `Cancelled order ${orderId}.`);
  };

  const handleActivateDataset = async (ds: DatasetMetadata) => {
    const res = await fetch('/api/engine/replay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rows: ds.rows,
        datasetId: ds.id,
        datasetName: ds.name,
        symbol: ds.symbol,
      }),
    });
    if (!res.ok) {
      notify('error', `Failed to load dataset "${ds.name}".`);
      return;
    }
    const snap = (await res.json()) as EngineSnapshot;
    setSnapshot(snap);
    notify('success', `Loaded "${ds.name}" (${ds.rowCount} orders replayed into matching engine).`);
  };

  const handleResetEngine = async () => {
    const res = await fetch('/api/engine/reset', { method: 'POST' });
    if (!res.ok) {
      notify('error', 'Failed to reset engine.');
      return;
    }
    setSnapshot(await res.json());
    notify('info', 'Matching engine reset to default sample dataset.');
  };

  const handleSimControl = async (
    action: 'start' | 'pause' | 'resume' | 'reset',
    config?: Partial<SimulationConfig>
  ) => {
    const res = await fetch('/api/simulation/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, config }),
    });
    if (!res.ok) {
      notify('error', 'Simulation control request failed.');
      return;
    }
    setSimStatus(await res.json());
    if (action === 'start') notify('success', 'Live market simulation started.');
    if (action === 'pause') notify('info', 'Simulation paused.');
    if (action === 'resume') notify('info', 'Simulation resumed.');
    if (action === 'reset') notify('info', 'Simulation reset.');
  };

  const handleUpdateMmConfig = async (cfg: Partial<MarketMakingConfig>) => {
    const res = await fetch('/api/market-making/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cfg),
    });
    if (res.ok) {
      setMmState(await res.json());
      if (cfg.enabled !== undefined) {
        notify('info', cfg.enabled ? 'Automated market-making enabled.' : 'Automated market-making paused.');
      } else {
        notify('success', 'Market-making parameters updated.');
      }
    }
  };

  const handleMmStep = async () => {
    const res = await fetch('/api/market-making/step', { method: 'POST' });
    if (res.ok) {
      setMmState(await res.json());
      notify('info', 'Executed single market-making quote cycle.');
    }
  };

  const handleMmReset = async () => {
    const res = await fetch('/api/market-making/reset', { method: 'POST' });
    if (res.ok) {
      setMmState(await res.json());
      notify('info', 'Market-making strategy reset.');
    }
  };

  const handleAddReport = (report: HistoricalReport) => {
    setReports((prev) => [report, ...prev].slice(0, 50));
  };

  const handleLaunchFromLanding = () => {
    if (session) setRoute('dashboard');
    else setRoute('login');
  };

  const handleLoginSuccess = (newSession: UserSession, remember: boolean) => {
    setSession(newSession);
    if (remember) {
      try {
        localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(newSession));
      } catch {
        // ignore
      }
    } else {
      localStorage.removeItem(STORAGE_KEYS.session);
    }
    setRoute('dashboard');
    notify('success', `Welcome back, ${newSession.displayName}.`);
  };

  const handleSignOut = () => {
    setSession(null);
    localStorage.removeItem(STORAGE_KEYS.session);
    setRoute('landing');
    notify('info', 'Signed out of demo session.');
  };

  return (
    <>
      {route === 'landing' && (
        <LandingPage
          snapshot={snapshot}
          onLaunchPlatform={handleLaunchFromLanding}
          onExploreFeatures={() => {
            document.getElementById('capabilities')?.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      )}

      {route === 'login' && (
        <LoginPage onSuccess={handleLoginSuccess} onBack={() => setRoute('landing')} />
      )}

      {route === 'dashboard' && session && (
        <DashboardLayout
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          session={session}
          wsConnected={wsConnected}
          symbol={snapshot?.symbol || 'EXX-USD'}
          datasets={datasets}
          activeDatasetId={snapshot?.activeDatasetId ?? datasets[0]?.id ?? null}
          onSwitchDataset={handleActivateDataset}
          onGoHome={() => setRoute('landing')}
        >
          {!snapshot ? (
            <div className="ex-panel rounded-lg p-10 text-center text-sm text-slate-400">
              Connecting to live EXCHANGE-X matching engine...
            </div>
          ) : activeSection === 'overview' ? (
            <OverviewView
              snapshot={snapshot}
              onQuickNavigate={(sec) => setActiveSection(sec)}
            />
          ) : activeSection === 'orderbook' ? (
            <OrderBookView
              snapshot={snapshot}
              onSubmitOrder={handleSubmitOrder}
              onCancelOrder={handleCancelOrder}
            />
          ) : activeSection === 'matching' ? (
            <MatchingEngineView
              snapshot={snapshot}
              wsConnected={wsConnected}
              onSubmitOrder={handleSubmitOrder}
              onResetEngine={handleResetEngine}
            />
          ) : activeSection === 'simulation' ? (
            <MarketSimulationView
              snapshot={snapshot}
              simStatus={simStatus}
              datasets={datasets}
              activeDatasetId={snapshot.activeDatasetId}
              onControl={handleSimControl}
              onAddReport={handleAddReport}
              onNotify={notify}
            />
          ) : activeSection === 'market-making' ? (
            <MarketMakingView
              snapshot={snapshot}
              mmState={mmState}
              onUpdateConfig={handleUpdateMmConfig}
              onStep={handleMmStep}
              onReset={handleMmReset}
              onAddReport={handleAddReport}
            />
          ) : activeSection === 'quant' ? (
            <QuantResearchView
              datasets={datasets}
              activeDatasetId={snapshot.activeDatasetId}
              experiments={experiments}
              onSaveExperiment={(exp) => setExperiments((prev) => [exp, ...prev].slice(0, 20))}
              onAddReport={handleAddReport}
              onNotify={notify}
            />
          ) : activeSection === 'performance' ? (
            <PerformanceLabView
              benchmarks={benchmarks}
              activeDatasetName={snapshot.activeDatasetName}
              onSaveBenchmark={(b) => setBenchmarks((prev) => [b, ...prev].slice(0, 25))}
              onAddReport={handleAddReport}
              onNotify={notify}
            />
          ) : activeSection === 'datasets' ? (
            <DatasetManagerView
              datasets={datasets}
              activeDatasetId={snapshot.activeDatasetId}
              onActivateDataset={handleActivateDataset}
              onAddDataset={(ds) => setDatasets((prev) => [ds, ...prev])}
              onRenameDataset={(id, name) =>
                setDatasets((prev) =>
                  prev.map((d) =>
                    d.id === id
                      ? {
                          ...d,
                          name,
                          history: [{ timestamp: Date.now(), action: `Renamed to "${name}"` }, ...d.history],
                        }
                      : d
                  )
                )
              }
              onDeleteDataset={(id) => setDatasets((prev) => prev.filter((d) => d.id !== id))}
              onRestoreSamples={() => {
                const samples = buildSampleDatasets();
                setDatasets((prev) => {
                  const existingIds = new Set(prev.map((p) => p.id));
                  const missing = samples.filter((s) => !existingIds.has(s.id));
                  return missing.length > 0 ? [...missing, ...prev] : prev;
                });
                notify('success', 'Built-in sample datasets restored.');
              }}
              onAddReport={handleAddReport}
              onNotify={notify}
            />
          ) : activeSection === 'reports' ? (
            <ReportsHistoryView
              reports={reports}
              onDeleteReport={(id) => setReports((prev) => prev.filter((r) => r.id !== id))}
            />
          ) : (
            <SettingsView
              session={session}
              theme={theme}
              onToggleTheme={setTheme}
              onResetEngine={handleResetEngine}
              onSignOut={handleSignOut}
            />
          )}
        </DashboardLayout>
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
