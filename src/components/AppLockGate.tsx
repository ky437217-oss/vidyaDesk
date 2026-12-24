import { useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, LogOut } from 'lucide-react';
import type { AndroidProtectionConfig } from '../lib/deviceProtection';
import { triggerHaptic, verifyBiometricUnlock, verifyPin } from '../lib/deviceProtection';

interface AppLockGateProps {
  userName: string;
  config: AndroidProtectionConfig;
  onUnlock: () => void;
  onFailedAttempt: (failedAttempts: number, lockoutUntil: number) => void;
  onSignOutAndReset: () => void;
}

const MAX_ATTEMPTS = 5;

export function AppLockGate({
  userName,
  config,
  onUnlock,
  onFailedAttempt,
  onSignOutAndReset,
}: AppLockGateProps) {
  const [digits, setDigits] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lockedSeconds = Math.max(0, Math.ceil((config.lockoutUntil - nowMs) / 1000));
  const isLockedOut = lockedSeconds > 0;

  useEffect(() => {
    if (config.lockoutUntil <= Date.now()) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [config.lockoutUntil]);

  const submitPin = async (candidate: string) => {
    if (checking || isLockedOut) return;
    setChecking(true);
    setError('');
    try {
      const ok = await verifyPin(candidate, config.pinSalt, config.pinHash);
      if (ok) {
        triggerHaptic(16);
        setDigits('');
        onUnlock();
      } else {
        triggerHaptic(45);
        const nextAttempts = config.failedAttempts + 1;
        let nextLockout = 0;
        if (nextAttempts >= MAX_ATTEMPTS) {
          const multiplier = Math.min(4, nextAttempts - MAX_ATTEMPTS + 1);
          nextLockout = Date.now() + multiplier * 30_000;
          setError(`Too many wrong attempts. Try again in ${multiplier * 30}s.`);
        } else {
          setError(`Incorrect PIN (${MAX_ATTEMPTS - nextAttempts} attempts left).`);
        }
        onFailedAttempt(nextAttempts, nextLockout);
        setDigits('');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleDigit = (d: string) => {
    if (checking || isLockedOut) return;
    if (digits.length >= config.pinLength) return;
    triggerHaptic(10);
    setError('');
    const next = digits + d;
    setDigits(next);
    if (next.length === config.pinLength) {
      void submitPin(next);
    }
  };

  const handleBackspace = () => {
    if (checking || digits.length === 0) return;
    triggerHaptic(8);
    setDigits((prev) => prev.slice(0, -1));
  };

  const handleBiometric = async () => {
    if (!config.biometricEnabled || !config.biometricCredentialId || isLockedOut) return;
    setError('');
    try {
      const ok = await verifyBiometricUnlock(config.biometricCredentialId);
      if (ok) {
        triggerHaptic(16);
        onUnlock();
      } else {
        setError('Biometric verification did not succeed. Use your PIN.');
      }
    } catch {
      setError('Biometric prompt was cancelled or unavailable. Use your PIN.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#f6f7f9] flex flex-col items-center justify-center px-6 py-8 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="VidyaDesk App Lock"
    >
      <div className="w-full max-w-xs flex flex-col items-center text-center">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center mb-4">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900">VidyaDesk is Locked</h1>
        <p className="mt-1 text-xs text-slate-500">
          Enter your {config.pinLength}-digit PIN to continue, {userName}
        </p>

        {/* PIN Indicator Dots */}
        <div className="mt-6 flex items-center justify-center gap-3" aria-live="polite">
          {Array.from({ length: config.pinLength }, (_, idx) => {
            const filled = idx < digits.length;
            return (
              <span
                key={idx}
                className={`w-3.5 h-3.5 rounded-full border transition-colors ${
                  filled ? 'bg-blue-600 border-blue-600' : 'bg-white border-slate-300'
                }`}
              />
            );
          })}
        </div>

        <div className="mt-4 min-h-[20px]">
          {isLockedOut ? (
            <p className="text-xs font-medium text-red-700 tabular-nums">
              Locked out for {lockedSeconds}s after failed attempts.
            </p>
          ) : error ? (
            <p className="text-xs font-medium text-red-700">{error}</p>
          ) : null}
        </div>

        {/* Android Material 3 Numeric Keypad */}
        <div className="mt-5 grid grid-cols-3 gap-3.5 w-full">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(num)}
              disabled={isLockedOut || checking}
              className="h-14 rounded-full bg-white border border-[#e4e7ec] text-xl font-semibold text-slate-900 tabular-nums active:bg-slate-100 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {num}
            </button>
          ))}

          {config.biometricEnabled && config.biometricCredentialId ? (
            <button
              type="button"
              onClick={handleBiometric}
              disabled={isLockedOut || checking}
              aria-label="Unlock with device biometric"
              className="h-14 rounded-full bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center active:bg-blue-100 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Fingerprint className="w-6 h-6" />
            </button>
          ) : (
            <span className="h-14" aria-hidden="true" />
          )}

          <button
            type="button"
            onClick={() => handleDigit('0')}
            disabled={isLockedOut || checking}
            className="h-14 rounded-full bg-white border border-[#e4e7ec] text-xl font-semibold text-slate-900 tabular-nums active:bg-slate-100 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            0
          </button>

          <button
            type="button"
            onClick={handleBackspace}
            disabled={checking || digits.length === 0}
            aria-label="Delete digit"
            className="h-14 rounded-full bg-white border border-[#e4e7ec] text-slate-700 flex items-center justify-center active:bg-slate-100 hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onSignOutAndReset}
          className="mt-8 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Forgot PIN? Sign out &amp; reset local lock
        </button>
      </div>
    </div>
  );
}
