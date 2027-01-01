import { ReactNode, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  FileBarChart,
  FlaskConical,
  LayoutDashboard,
  Menu,
  Scale,
  Settings,
  X,
} from 'lucide-react';
import { DashboardSection, DatasetMetadata, UserSession } from '../../shared/types';

interface DashboardLayoutProps {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  session: UserSession;
  wsConnected: boolean;
  symbol: string;
  datasets: DatasetMetadata[];
  activeDatasetId: string | null;
  onSwitchDataset: (ds: DatasetMetadata) => Promise<void>;
  onGoHome: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: DashboardSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'orderbook', label: 'Order Book', icon: BookOpen },
  { id: 'matching', label: 'Matching Engine', icon: Cpu },
  { id: 'simulation', label: 'Market Simulation', icon: Activity },
  { id: 'market-making', label: 'Market Making', icon: Scale },
  { id: 'quant', label: 'Quantitative Research', icon: FlaskConical },
  { id: 'performance', label: 'Performance Lab', icon: BarChart3 },
  { id: 'datasets', label: 'Dataset Manager', icon: Database },
  { id: 'reports', label: 'Reports', icon: FileBarChart },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function DashboardLayout({
  activeSection,
  onSelectSection,
  session,
  wsConnected,
  symbol,
  datasets,
  activeDatasetId,
  onSwitchDataset,
  onGoHome,
  children,
}: DashboardLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeSection);

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="h-full flex flex-col bg-white dark:bg-[#0B0E14] border-r border-slate-200 dark:border-white/8">
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/8 shrink-0">
        {(!collapsed || isMobile) && (
          <button
            type="button"
            onClick={onGoHome}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-white font-[var(--font-display)] whitespace-nowrap cursor-pointer"
          >
            EXCHANGE-X
          </button>
        )}
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer mx-auto"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeSection;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setMobileOpen(false);
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-orange-500/14 text-orange-500 dark:text-orange-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-slate-100'
              } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {(!collapsed || isMobile) && (
                <span className="truncate whitespace-nowrap">{item.label}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-white/8 shrink-0">
        {!collapsed || isMobile ? (
          <div className="px-2 py-1.5">
            <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
              {session.displayName}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {session.role} · Demo
            </div>
          </div>
        ) : (
          <div className="text-center text-[11px] font-mono text-slate-500">
            {session.displayName.slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F6F9] dark:bg-[#07080C] text-slate-900 dark:text-[#F1F4F9] ex-ambient-violet">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block sticky top-0 h-screen shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/65" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 px-4 lg:px-8 flex items-center justify-between gap-4 bg-white/90 dark:bg-[#07080C]/92 border-b border-slate-200 dark:border-white/8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 text-slate-500 hover:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-400 hidden sm:inline">{symbol}</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {activeNav?.label ?? 'Overview'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <label htmlFor="global-dataset-select" className="text-[11px] text-slate-500 whitespace-nowrap">
                Dataset
              </label>
              <select
                id="global-dataset-select"
                value={activeDatasetId || ''}
                onChange={(e) => {
                  const ds = datasets.find((d) => d.id === e.target.value);
                  if (ds) void onSwitchDataset(ds);
                }}
                className="h-8 max-w-[230px] px-2.5 rounded-md bg-slate-100 dark:bg-[#0F131D] border border-slate-200 dark:border-white/12 text-xs text-slate-900 dark:text-slate-100 focus:border-orange-500 focus:outline-none truncate"
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div
              className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap"
              title={wsConnected ? 'Live stream connected' : 'Reconnecting to live stream'}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{wsConnected ? 'Live' : 'Syncing'}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1600px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
