import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { apiFetch, saveSession, UserSession } from '../lib/api';

interface AdminLoginModalProps {
  onClose: () => void;
  onAuthenticated: (session: UserSession) => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({ onClose, onAuthenticated }) => {
  const [step, setStep] = useState<'credentials' | 'mfa'>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pendingSession, setPendingSession] = useState<UserSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const res = await apiFetch<UserSession & { message?: string }>('/api/auth/login', {
      method: 'POST',
      body: { email: email.trim(), password, deviceCode: 'LPT-ADM-01' },
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.data?.message || 'Invalid credentials.');
      return;
    }

    if (res.data.user.role !== 'ADMIN') {
      setError('Access denied: only ADMIN accounts can unlock the SOA & PostgREST console.');
      return;
    }

    setPendingSession(res.data);
    setStep('mfa');
  }

  async function handleMfaSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingSession) return;
    setBusy(true);
    setError(null);

    const res = await apiFetch<{ mfaVerified: boolean; token: string; message?: string }>(
      '/api/auth/mfa/verify',
      {
        method: 'POST',
        token: pendingSession.token,
        body: { code: mfaCode.trim() },
      }
    );
    setBusy(false);

    if (!res.ok) {
      setError(res.data?.message || 'Invalid 6-digit MFA code.');
      return;
    }

    const verifiedSession: UserSession = {
      ...pendingSession,
      token: res.data.token,
      user: { ...pendingSession.user, mfaVerified: true },
    };
    saveSession('admin', verifiedSession);
    onAuthenticated(verifiedSession);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded border-t-4 border-[#1089ff] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#1089ff]" />
            <h3 className="font-display text-lg font-bold text-black uppercase">
              {step === 'credentials' ? 'Admin Sign-In' : 'Verify Admin 6-Digit MFA'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-black"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          {step === 'credentials' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
              <p className="text-slate-600">
                Sign in with an authorized SwiftBox Administrator account to unlock{' '}
                <strong>SOA &amp; PostgREST SQL</strong>.
              </p>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Admin Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@swiftbox.co.id"
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="font-mono text-[10px] text-slate-400">
                  Demo: admin@swiftbox.co.id / swiftbox123
                </span>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded bg-[#1089ff] px-5 py-2.5 text-xs font-bold text-white uppercase hover:bg-[#0070e0] disabled:opacity-50"
                >
                  {busy ? 'Checking...' : 'Continue'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleMfaSubmit} className="space-y-4 text-xs">
              <div className="flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Credentials verified for <strong>{pendingSession?.user.fullName}</strong>. Enter
                  your 6-digit MFA code.
                </span>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">6-Digit MFA Code</label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#1089ff]" />
                  <input
                    required
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="290270"
                    className="w-full rounded border border-slate-300 py-2.5 pr-3 pl-9 text-center font-mono text-base font-bold tracking-[0.35em] text-black focus:border-[#1089ff] focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="font-mono text-[10px] text-slate-400">Demo MFA: 290270</span>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded bg-[#1089ff] px-5 py-2.5 text-xs font-bold text-white uppercase hover:bg-[#0070e0] disabled:opacity-50"
                >
                  {busy ? 'Verifying...' : 'Unlock SOA Console'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
