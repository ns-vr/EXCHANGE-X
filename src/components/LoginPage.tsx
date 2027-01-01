import { FormEvent, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { UserSession } from '../shared/types';

interface LoginPageProps {
  onSuccess: (session: UserSession, remember: boolean) => void;
  onBack: () => void;
}

export function LoginPage({ onSuccess, onBack }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const completeDemoSignIn = (targetEmail: string, displayName: string, role: string) => {
    setLoading(true);
    setError(null);
    window.setTimeout(() => {
      onSuccess(
        {
          email: targetEmail,
          displayName,
          role,
          mode: 'DEMO',
          signedInAt: Date.now(),
        },
        rememberMe
      );
      setLoading(false);
    }, 280);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address to continue in prototype demo mode.');
      return;
    }
    if (password.length < 4) {
      setError('Enter any password of at least 4 characters (demo prototype validation).');
      return;
    }
    const namePart = trimmedEmail.split('@')[0].replace(/[._-]+/g, ' ');
    const formattedName = namePart
      .split(' ')
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(' ');
    completeDemoSignIn(trimmedEmail, formattedName || 'Quant Researcher', 'Quantitative Researcher');
  };

  const handleForgotSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setError('Enter your email address above first to simulate a reset link.');
      return;
    }
    setError(null);
    setResetSent(true);
  };

  return (
    <div className="min-h-screen bg-[#07080C] ex-ambient-violet text-[#F1F4F9] flex flex-col">
      <header className="h-16 px-6 lg:px-12 flex items-center justify-between border-b border-white/8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Homepage
        </button>
        <span className="text-base font-bold tracking-tight text-white font-[var(--font-display)]">
          EXCHANGE-X
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md ex-panel rounded-xl p-8">
          <div className="mb-7">
            <p className="text-xs font-medium text-orange-400 mb-2">
              Prototype Demo Authentication
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              Sign in to the terminal
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Access the matching engine, order book, simulation controls, and research workspace.
            </p>
          </div>

          <div className="mb-6 flex items-start gap-2.5 p-3.5 rounded-lg bg-violet-500/10 border border-violet-500/20 text-xs text-slate-300 leading-relaxed">
            <ShieldAlert className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
            <span>
              <strong>Demo mode notice:</strong> This prototype uses local demo sign-in so you can
              explore the simulator immediately. No external credentials are stored or transmitted.
            </span>
          </div>

          {!forgotOpen ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="ex-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email address
                </label>
                <input
                  id="ex-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="researcher@exchange-x.local"
                  autoComplete="email"
                  className="w-full h-10 px-3 rounded-md bg-[#090C12] border border-white/12 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="ex-password" className="text-xs font-medium text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotOpen(true);
                      setResetSent(false);
                      setError(null);
                    }}
                    className="text-xs text-slate-400 hover:text-orange-400 transition-colors cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="ex-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter demo password"
                    autoComplete="current-password"
                    className="w-full h-10 pl-3 pr-10 rounded-md bg-[#090C12] border border-white/12 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-white/20 bg-[#090C12] accent-orange-500"
                />
                Remember session on this device
              </label>

              {error && (
                <div className="p-3 rounded-md bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
              >
                {loading ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-white/10" />
                </div>
                <div className="relative flex justify-center">
                  <span className="px-3 bg-[#0D1017] text-[11px] text-slate-500">or instant access</span>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  completeDemoSignIn(
                    'demo.quant@exchange-x.local',
                    'Alex Rivera',
                    'Demo Quant Analyst'
                  )
                }
                className="w-full h-10 text-sm font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-white/12 rounded-md transition-colors cursor-pointer"
              >
                Continue with Demo Access
              </button>
            </form>
          ) : (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <KeyRound className="w-4 h-4 text-orange-400" />
                Reset demo password
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Enter your email address below. In prototype demo mode, no real email is sent — you
                can return to sign in immediately or use Demo Access.
              </p>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="researcher@exchange-x.local"
                className="w-full h-10 px-3 rounded-md bg-[#090C12] border border-white/12 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
              />
              {error && (
                <div className="p-3 rounded-md bg-rose-500/12 border border-rose-500/30 text-xs text-rose-300">
                  {error}
                </div>
              )}
              {resetSent && (
                <div className="p-3 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-300">
                  Simulated reset instructions recorded for {email}. Return to sign in with any 4+
                  character demo password.
                </div>
              )}
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  className="flex-1 h-10 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-md transition-colors cursor-pointer"
                >
                  Send Reset Instructions
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgotOpen(false);
                    setError(null);
                  }}
                  className="h-10 px-4 text-xs font-medium text-slate-300 bg-white/5 hover:bg-white/10 border border-white/12 rounded-md transition-colors cursor-pointer"
                >
                  Back
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
