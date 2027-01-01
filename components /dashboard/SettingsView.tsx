import { useState } from 'react';
import { LogOut, Moon, RotateCcw, Sun, Terminal } from 'lucide-react';
import { UserSession } from '../../shared/types';
import { ConfirmDialog, SectionHeader } from '../ui/Primitives';

interface SettingsViewProps {
  session: UserSession;
  theme: 'dark' | 'light';
  onToggleTheme: (next: 'dark' | 'light') => void;
  onResetEngine: () => Promise<void>;
  onSignOut: () => void;
}

export function SettingsView({
  session,
  theme,
  onToggleTheme,
  onResetEngine,
  onSignOut,
}: SettingsViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="space-y-6 max-w-4xl">
      <SectionHeader
        title="Settings"
        description="Configure terminal appearance, manage your demo session, reset the live order book, and review the C++20 reference matching engine."
      />

      <div className="ex-panel rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Interface Theme</h3>
          <p className="text-xs text-slate-500 mt-1">
            Dark obsidian mode is primary for institutional terminals; switch to light mode anytime.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#090C12] border border-slate-200 dark:border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => onToggleTheme('dark')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
              theme === 'dark' ? 'bg-[#1A2030] text-white' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            Dark
          </button>
          <button
            type="button"
            onClick={() => onToggleTheme('light')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
              theme === 'light' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Light
          </button>
        </div>
      </div>

      <div className="ex-panel rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Active Demo Session</h3>
            <p className="text-xs text-slate-500 mt-1">
              Signed in as {session.displayName} ({session.email}) · {session.role}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/14 border border-white/12 rounded-md cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      <div className="ex-panel rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Reset Matching Engine</h3>
          <p className="text-xs text-slate-500 mt-1">
            Stops active simulations, flattens market-making quotes, and reloads the default sample order book.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmReset(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Order Book
        </button>
      </div>

      <div className="ex-panel rounded-lg p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Terminal className="w-4 h-4 text-orange-400" />
          C++20 Reference Engine Integration
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          This site runs a deterministic TypeScript FIFO matching engine in your browser. A matching C++20 implementation is included in{' '}
          <code className="font-mono text-slate-200">/cpp/matching_engine.cpp</code>.
        </p>
        <pre className="p-3.5 rounded-md bg-[#080B11] border border-white/8 font-mono text-[11px] text-slate-300 overflow-x-auto">
{`g++ -O3 -std=c++20 -Wall -Wextra cpp/matching_engine.cpp -o exchangex_engine
./exchangex_engine`}
        </pre>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset Matching Engine"
        message="This will clear all live trades, open orders, and running simulations and reload the default equity sample dataset."
        confirmLabel="Reset Engine"
        onCancel={() => setConfirmReset(false)}
        onConfirm={async () => {
          setConfirmReset(false);
          await onResetEngine();
        }}
      />
    </div>
  );
}
