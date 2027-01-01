import { ArrowRight, BarChart3, Cpu, Database, Layers, LineChart, ShieldCheck } from 'lucide-react';
import { EngineSnapshot } from '../shared/types';
import { MarketScene3D } from './MarketScene3D';

interface LandingPageProps {
  snapshot: EngineSnapshot | null;
  onLaunchPlatform: () => void;
  onExploreFeatures: () => void;
}

export function LandingPage({ snapshot, onLaunchPlatform, onExploreFeatures }: LandingPageProps) {
  const m = snapshot?.metrics;
  const tickerItems = [
    {
      label: snapshot?.symbol || 'EXX-USD',
      value: m?.midPrice ? `$${m.midPrice.toFixed(2)}` : '$184.50',
      detail: m?.spreadBps !== null && m?.spreadBps !== undefined ? `Spread ${m.spreadBps.toFixed(1)} bps` : 'Live book',
    },
    {
      label: 'Orders Processed',
      value: m ? m.totalOrdersProcessed.toLocaleString() : '0',
      detail: 'FIFO queue',
    },
    {
      label: 'Executed Trades',
      value: m ? m.executedTrades.toLocaleString() : '0',
      detail: m?.tradingVolume ? `${m.tradingVolume.toLocaleString()} shares` : 'Continuous auction',
    },
    {
      label: 'Median Latency',
      value: m && m.medianLatencyUs > 0 ? `${m.medianLatencyUs.toFixed(1)} µs` : '—',
      detail: 'Engine match time',
    },
    {
      label: 'Book Imbalance',
      value: m ? `${m.orderBookImbalance >= 0 ? '+' : ''}${(m.orderBookImbalance * 100).toFixed(1)}%` : '0.0%',
      detail: m && m.orderBookImbalance >= 0 ? 'Bid tilt' : 'Ask tilt',
    },
  ];

  const capabilities = [
    {
      num: '01',
      title: 'Deterministic FIFO Matching Engine',
      desc: 'Continuous double-auction limit order book enforcing strict price-time priority, partial fills across price levels, duplicate ID rejection, and instant cancellations.',
      span: 'lg:col-span-2',
      icon: Layers,
    },
    {
      num: '02',
      title: 'Automated Market Making',
      desc: 'Dynamic spread quoting with inventory skewing, adverse-selection tracking, and mark-to-market P&L linked directly to live order flow.',
      span: 'lg:col-span-1',
      icon: BarChart3,
    },
    {
      num: '03',
      title: 'Microstructure Research Lab',
      desc: 'Compute OBI, OFI, VWAP deviation, Kyle’s lambda price impact curves, and train/test predictive baselines with real out-of-sample metrics.',
      span: 'lg:col-span-1',
      icon: LineChart,
    },
    {
      num: '04',
      title: 'Custom Datasets & Benchmarking',
      desc: 'Import, map, validate, and combine multi-venue CSV order streams. Run real latency and throughput benchmarks across configurable book depths.',
      span: 'lg:col-span-2',
      icon: Database,
    },
  ];

  return (
    <div className="min-h-screen bg-[#07080C] text-[#F1F4F9] flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-16 px-6 lg:px-12 flex items-center justify-between gap-8 bg-[#07080C]/92 border-b border-white/8">
        <a
          href="#top"
          className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-[var(--font-display)]"
        >
          EXCHANGE-X
        </a>

        <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-300">
          <a href="#capabilities" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#architecture" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Architecture
          </a>
          <a href="#research" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Research
          </a>
          <a href="#datasets" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Datasets
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onLaunchPlatform}
            className="px-4 py-2 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Launch Platform
          </button>
        </div>
      </header>

      {/* Hero with Full-Bleed 3D Financial Market Scene */}
      <section id="top" className="relative min-h-[86vh] flex flex-col justify-between overflow-hidden border-b border-white/8">
        <div className="absolute inset-0 z-0">
          <MarketScene3D />
          {/* Measured scrim for WCAG AA legibility over 3D scene */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(6,7,12,0.52) 0%, rgba(6,7,12,0.28) 42%, rgba(6,7,12,0.88) 100%)',
            }}
          />
        </div>

        <div className="relative z-10 max-w-4xl mx-auto px-6 pt-20 pb-12 text-center">
          <p className="text-xs font-medium tracking-wider text-orange-400 mb-5">
            Electronic Exchange Matching Simulator · Institutional Research Terminal
          </p>
          <h1
            className="font-bold tracking-tight text-white leading-[1.06] mx-auto max-w-3xl"
            style={{ fontSize: 'clamp(2.45rem, 4.8vw, 4.25rem)', textWrap: 'balance' }}
          >
            Where Markets Meet Mathematics.
          </h1>
          <p className="mt-6 text-base md:text-lg text-slate-300 leading-relaxed max-w-2xl mx-auto">
            A high-performance exchange simulation and quantitative research environment built to
            explore market mechanics, execution strategies and financial microstructure.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={onLaunchPlatform}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Launch Platform
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onExploreFeatures}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-slate-200 bg-[#0D1017]/90 hover:bg-[#171C28] border border-white/15 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Explore Features
            </button>
          </div>
        </div>

        {/* Bottom Market Statistics Strip fed by real engine state */}
        <div className="relative z-10 w-full border-t border-white/10 bg-[#07080C]/92">
          <div className="max-w-7xl mx-auto px-6 lg:px-12 py-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
            {tickerItems.map((item) => (
              <div key={item.label} className="min-w-0">
                <div className="text-[11px] font-medium text-slate-400 truncate">{item.label}</div>
                <div className="mt-0.5 font-mono text-base font-semibold text-white tabular-nums">
                  {item.value}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{item.detail}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Bento Grid */}
      <section id="capabilities" className="max-w-7xl mx-auto w-full px-6 lg:px-12 py-20 lg:py-24">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-orange-400 mb-2">Core Capabilities</p>
          <h2 className="text-3xl lg:text-4xl font-semibold tracking-tight text-white" style={{ textWrap: 'balance' }}>
            Every subsystem of a modern electronic trading venue, wired end to end.
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {capabilities.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.num}
                className={`${cap.span} ex-panel rounded-lg p-7 flex flex-col justify-between transition-colors hover:border-white/16`}
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span className="font-mono text-xs text-orange-400 tabular-nums">{cap.num}.</span>
                    <Icon className="w-5 h-5 text-slate-400" />
                  </div>
                  <h3 className="text-xl font-semibold text-white mb-3">{cap.title}</h3>
                  <p className="text-sm text-slate-400 leading-relaxed max-w-xl">{cap.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Architecture & Quantitative Rigor Section */}
      <section id="architecture" className="border-t border-white/8 bg-[#0A0C12] ex-ambient-violet">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-violet-400 mb-2">Engineering Architecture</p>
            <h2 className="text-3xl font-semibold tracking-tight text-white mb-4">
              In-browser matching with live execution updates.
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed mb-6">
              Orders submitted manually, replayed from CSV datasets, or generated by automated market
              participants flow directly through a single deterministic matching engine. A C++20
              reference engine with identical FIFO price-time semantics is included for native
              deployment experiments.
            </p>
            <button
              type="button"
              onClick={onLaunchPlatform}
              className="inline-flex items-center gap-2 text-sm font-semibold text-orange-400 hover:text-orange-300 transition-colors cursor-pointer"
            >
              Open the Trading Terminal
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div id="research" className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="ex-panel rounded-lg p-6">
              <Cpu className="w-5 h-5 text-orange-400 mb-4" />
              <h3 className="text-base font-semibold text-white mb-2">Measured Performance Lab</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Benchmark actual matching-engine throughput, median/p95/p99 latency histograms, and
                heap allocation in the browser runtime.
              </p>
            </div>
            <div id="datasets" className="ex-panel rounded-lg p-6">
              <ShieldCheck className="w-5 h-5 text-violet-400 mb-4" />
              <h3 className="text-base font-semibold text-white mb-2">Validated CSV Workflows</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Upload multi-venue CSV order streams, map arbitrary column names, merge compatible
                datasets, and export reproducible CSV and PDF reports from every module.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="mt-auto border-t border-white/8 bg-[#07080C]">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 py-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-slate-300">EXCHANGE-X</span>
            <span aria-hidden="true">·</span>
            <span>Quantitative Exchange &amp; Microstructure Simulator</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#capabilities" className="hover:text-slate-300 transition-colors">
              Capabilities
            </a>
            <a href="#architecture" className="hover:text-slate-300 transition-colors">
              Architecture
            </a>
            <button
              type="button"
              onClick={onLaunchPlatform}
              className="hover:text-orange-400 transition-colors cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
