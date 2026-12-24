import { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Fingerprint,
  EyeOff,
  RefreshCw,
  Trash2,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Smartphone,
} from 'lucide-react';
import { fetchSecurityStatus } from '../lib/studyApi';
import type { SecurityStatus } from '../lib/studyApi';
import type { AndroidProtectionConfig, DeviceEnvironmentCheck } from '../lib/deviceProtection';
import {
  checkDeviceEnvironment,
  clearLocalTempCaches,
  hashPin,
  registerBiometricUnlock,
} from '../lib/deviceProtection';

interface SecurityCenterViewProps {
  userId: string;
  userEmail: string;
  config: AndroidProtectionConfig;
  onUpdateConfig: (next: AndroidProtectionConfig) => void;
  onLockNow: () => void;
  onSignOut: () => void;
}

export function SecurityCenterView({
  userId,
  userEmail,
  config,
  onUpdateConfig,
  onLockNow,
  onSignOut,
}: SecurityCenterViewProps) {
  const [apiStatus, setApiStatus] = useState<SecurityStatus | null>(null);
  const [apiLoading, setApiLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [env, setEnv] = useState<DeviceEnvironmentCheck | null>(null);

  // PIN form state
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinLength, setPinLength] = useState<4 | 6>(config.pinLength);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMessage, setPinMessage] = useState('');
  const [pinError, setPinError] = useState('');
  const [cacheMessage, setCacheMessage] = useState('');

  const loadStatus = useCallback(async () => {
    setApiLoading(true);
    setApiError('');
    try {
      const status = await fetchSecurityStatus();
      setApiStatus(status);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Could not reach API security check.');
    } finally {
      setApiLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    checkDeviceEnvironment().then(setEnv);
  }, [loadStatus]);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    setPinMessage('');
    const digitRegex = pinLength === 6 ? /^\d{6}$/ : /^\d{4}$/;
    if (!digitRegex.test(newPin)) {
      setPinError(`Enter an exact ${pinLength}-digit numeric PIN.`);
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('Both PIN entries must match.');
      return;
    }
    setPinBusy(true);
    try {
      const { salt, hash } = await hashPin(newPin);
      onUpdateConfig({
        ...config,
        pinEnabled: true,
        pinSalt: salt,
        pinHash: hash,
        pinLength,
        failedAttempts: 0,
        lockoutUntil: 0,
      });
      setNewPin('');
      setConfirmPin('');
      setShowPinForm(false);
      setPinMessage(`${pinLength}-digit App Lock PIN saved with salted PBKDF2-SHA256 hashing.`);
    } catch {
      setPinError('Your browser does not support Web Crypto hashing in this context.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleRemovePin = () => {
    onUpdateConfig({
      ...config,
      pinEnabled: false,
      pinSalt: '',
      pinHash: '',
      biometricEnabled: false,
      biometricCredentialId: '',
      failedAttempts: 0,
      lockoutUntil: 0,
    });
    setPinMessage('App Lock PIN removed.');
    setPinError('');
  };

  const handleToggleBiometric = async () => {
    setPinError('');
    setPinMessage('');
    if (!config.pinEnabled) {
      setPinError('Set a backup App Lock PIN first before enabling device biometric unlock.');
      return;
    }
    if (config.biometricEnabled) {
      onUpdateConfig({ ...config, biometricEnabled: false, biometricCredentialId: '' });
      setPinMessage('Biometric unlock turned off.');
      return;
    }
    try {
      const credentialId = await registerBiometricUnlock(userId, userEmail);
      onUpdateConfig({
        ...config,
        biometricEnabled: true,
        biometricCredentialId: credentialId,
      });
      setPinMessage('Device fingerprint / screen lock enabled for unlocking VidyaDesk.');
    } catch (err) {
      setPinError(
        err instanceof Error
          ? err.message
          : 'Could not enable biometric unlock on this device/browser.'
      );
    }
  };

  const handleClearCache = () => {
    const removed = clearLocalTempCaches(userId);
    setCacheMessage(
      removed > 0
        ? `Cleared ${removed} temporary local cache ${removed === 1 ? 'entry' : 'entries'}. Cloud notes are untouched.`
        : 'Local cache is already clean. Cloud notes are untouched.'
    );
    setTimeout(() => setCacheMessage(''), 3500);
  };

  const renderCheckRow = (label: string, value: string, ok: boolean) => (
    <div className="py-3 flex items-center justify-between gap-4 border-b border-[#f1f5f9] last:border-b-0">
      <div className="flex items-center gap-2.5 min-w-0">
        {ok ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
        )}
        <span className="text-sm text-slate-800 truncate">{label}</span>
      </div>
      <span className="text-xs font-medium text-slate-600 whitespace-nowrap shrink-0 tabular-nums">
        {value}
      </span>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            API &amp; Android Protection
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage verified API access, rate limits, PIN or biometric App Lock, and Android privacy shields.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={apiLoading}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-[#d0d5dd] rounded-lg hover:bg-slate-50 disabled:opacity-50 self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${apiLoading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {/* Main 2-Column Protection Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Live API Protection */}
        <section className="lg:col-span-6 bg-white border border-[#e4e7ec] rounded-xl p-5">
          <div className="flex items-center gap-2.5 mb-1">
            <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">Server API Protection</h2>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Live verification checks returned by the VidyaDesk server using your signed-in account token.
          </p>

          {apiError && (
            <p className="mb-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {apiError}
            </p>
          )}

          {apiLoading && !apiStatus ? (
            <div className="space-y-3 py-4">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="h-9 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : apiStatus ? (
            <div>
              {renderCheckRow(
                'Verified Account Token',
                apiStatus.emailVerified ? 'Verified · Bearer JWT' : 'Verification required',
                apiStatus.authenticated && apiStatus.emailVerified
              )}
              {renderCheckRow(
                'Server-Side Gemini Key',
                apiStatus.geminiKeyConfigured ? 'Protected on server' : 'Missing in Secrets',
                apiStatus.geminiKeyConfigured
              )}
              {renderCheckRow(
                'Origin & Content-Type Guard',
                apiStatus.originGuardActive ? 'Same-origin enforced' : 'Inactive',
                apiStatus.originGuardActive
              )}
              {renderCheckRow(
                'Security Response Headers',
                apiStatus.securityHeadersActive ? 'Active' : 'Inactive',
                apiStatus.securityHeadersActive
              )}
              {renderCheckRow(
                'Pre-Auth IP Flood Guard',
                apiStatus.ipFloodGuardActive ? `${apiStatus.rateLimit.ipPerMinute} req / min / IP` : 'Inactive',
                apiStatus.ipFloodGuardActive
              )}
              {renderCheckRow(
                'Standard AI Rate Limit',
                `${apiStatus.rateLimit.standardPerMinute} req / min / user`,
                true
              )}
              {renderCheckRow(
                'Heavy Multimodal Limit',
                `${apiStatus.rateLimit.heavyPerMinute} req / min / user`,
                true
              )}
              {renderCheckRow(
                'Concurrent Request Cap',
                `${apiStatus.concurrencyLimitPerUser} active / user`,
                apiStatus.concurrencyLimitPerUser > 0
              )}
              {renderCheckRow(
                'Upload File Signature Check',
                apiStatus.fileSignatureCheckActive ? 'PDF / Image / Audio verified' : 'Inactive',
                apiStatus.fileSignatureCheckActive
              )}
              {renderCheckRow(
                'Body Sanitizer & No-Store Cache',
                apiStatus.bodySanitizerActive && apiStatus.noStoreHeadersActive ? 'Active' : 'Inactive',
                apiStatus.bodySanitizerActive && apiStatus.noStoreHeadersActive
              )}
              {renderCheckRow(
                'Current Status Window Left',
                `${apiStatus.rateLimit.remaining} / ${apiStatus.rateLimit.limit}`,
                apiStatus.rateLimit.remaining > 0
              )}
            </div>
          ) : null}

          <p className="mt-4 pt-3 border-t border-[#f1f5f9] text-xs text-slate-500 leading-relaxed">
            Every study tool request attaches a short-lived signed Firebase ID token checked on the server against Google public keys, with per-user sliding-window limits and strict JSON payload checks.
          </p>
        </section>

        {/* Right: Android App Lock */}
        <section className="lg:col-span-6 bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5 mb-1">
                <Lock className="w-5 h-5 text-blue-700 shrink-0" />
                <h2 className="text-base font-bold text-slate-900">Android App Lock</h2>
              </div>
              <p className="text-xs text-slate-500">
                {config.pinEnabled
                  ? `Active · ${config.pinLength}-digit PIN hashed locally on this device`
                  : 'Protect saved notes and study history when others hold your phone.'}
              </p>
            </div>
            {config.pinEnabled && (
              <button
                type="button"
                onClick={onLockNow}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lock Now
              </button>
            )}
          </div>

          {pinMessage && (
            <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              {pinMessage}
            </p>
          )}
          {pinError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {pinError}
            </p>
          )}

          {showPinForm ? (
            <form onSubmit={handleSavePin} className="p-4 rounded-xl bg-[#f8fafc] border border-[#e4e7ec] space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-800">
                  {config.pinEnabled ? 'Change App Lock PIN' : 'Set App Lock PIN'}
                </p>
                <div className="flex items-center p-0.5 bg-slate-200/80 rounded-md">
                  {([4, 6] as const).map((len) => (
                    <button
                      key={len}
                      type="button"
                      onClick={() => {
                        setPinLength(len);
                        setNewPin('');
                        setConfirmPin('');
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                        pinLength === len ? 'bg-white text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      {len} digits
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={pinLength}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, pinLength))}
                  placeholder={`New ${pinLength}-digit PIN`}
                  className="px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white font-mono tracking-widest"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={pinLength}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, pinLength))}
                  placeholder="Confirm PIN"
                  className="px-3 py-2 text-sm border border-[#d0d5dd] rounded-lg bg-white font-mono tracking-widest"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={pinBusy}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {pinBusy ? 'Saving...' : 'Save PIN'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPinForm(false);
                    setNewPin('');
                    setConfirmPin('');
                    setPinError('');
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPinLength(config.pinLength);
                  setShowPinForm(true);
                  setPinError('');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                {config.pinEnabled ? 'Change PIN' : 'Enable PIN Lock'}
              </button>
              {config.pinEnabled && (
                <button
                  type="button"
                  onClick={handleRemovePin}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Remove PIN
                </button>
              )}
            </div>
          )}

          {/* Auto-Lock Controls */}
          <div className="pt-3 border-t border-[#f1f5f9] space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Idle Auto-Lock</p>
                <p className="text-xs text-slate-500">Locks automatically after inactivity (requires PIN)</p>
              </div>
              <select
                value={config.autoLockMinutes}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    autoLockMinutes: Number(e.target.value) as AndroidProtectionConfig['autoLockMinutes'],
                  })
                }
                aria-label="Idle auto-lock delay"
                className="px-3 py-1.5 text-xs font-medium text-slate-800 border border-[#d0d5dd] rounded-lg bg-white"
              >
                <option value={1}>1 min</option>
                <option value={5}>5 min</option>
                <option value={15}>15 min</option>
                <option value={0}>Manual only</option>
              </select>
            </div>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900">Lock on App Switch</p>
                <p className="text-xs text-slate-500">Requires unlock whenever returning from background</p>
              </div>
              <input
                type="checkbox"
                checked={config.lockOnBackground}
                onChange={(e) => onUpdateConfig({ ...config, lockOnBackground: e.target.checked })}
                className="w-4 h-4 accent-blue-600 cursor-pointer"
              />
            </label>

            <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#f1f5f9]">
              <div className="flex items-start gap-2.5">
                <Fingerprint className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Fingerprint / Screen Lock</p>
                  <p className="text-xs text-slate-500">
                    {env?.biometricAvailable
                      ? config.biometricEnabled
                        ? 'Enabled via device platform authenticator'
                        : 'Available on this device (requires PIN first)'
                      : 'Not exposed by this browser/iframe context'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleBiometric()}
                disabled={!env?.biometricAvailable && !config.biometricEnabled}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${
                  config.biometricEnabled
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-700 border-[#d0d5dd] hover:bg-slate-50'
                }`}
              >
                {config.biometricEnabled ? 'Turn Off' : 'Set Up'}
              </button>
            </div>
          </div>
        </section>

        {/* Bottom Left: Android Privacy Shield */}
        <section className="lg:col-span-6 bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <EyeOff className="w-5 h-5 text-blue-700 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Android Privacy Shield</h2>
              <p className="text-xs text-slate-500">
                Extra privacy controls for phones, tablets, and shared study devices.
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#f1f5f9]">
            <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900">Blur in App Switcher</p>
                <p className="text-xs text-slate-500">
                  Covers study notes with a privacy veil when you switch apps or tabs.
                </p>
              </div>
              <input
                type="checkbox"
                checked={config.privacyShield}
                onChange={(e) => onUpdateConfig({ ...config, privacyShield: e.target.checked })}
                className="w-4 h-4 accent-blue-600 cursor-pointer"
              />
            </label>

            <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900">Copy &amp; Long-Press Protection</p>
                <p className="text-xs text-slate-500">
                  Deters accidental text selection and context-menu copying on mobile screens.
                </p>
              </div>
              <input
                type="checkbox"
                checked={config.copyProtect}
                onChange={(e) => onUpdateConfig({ ...config, copyProtect: e.target.checked })}
                className="w-4 h-4 accent-blue-600 cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* Bottom Right: Device Environment & Session Controls */}
        <section className="lg:col-span-6 bg-white border border-[#e4e7ec] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-blue-700 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Device &amp; Session Checks</h2>
              <p className="text-xs text-slate-500">
                Real browser capabilities and local data hygiene for this device.
              </p>
            </div>
          </div>

          {env && (
            <div>
              {renderCheckRow(
                'Secure Connection (HTTPS)',
                env.secureContext ? 'Encrypted context' : 'Unencrypted',
                env.secureContext
              )}
              {renderCheckRow(
                'Web Crypto Hashing',
                env.webCryptoAvailable ? 'PBKDF2-SHA256 ready' : 'Unavailable',
                env.webCryptoAvailable
              )}
              {renderCheckRow(
                'Runtime Device',
                env.isAndroid ? 'Android browser' : 'Desktop / Web browser',
                true
              )}
              {renderCheckRow(
                'Installed App Mode',
                env.isStandalonePwa ? 'Standalone app' : 'Browser tab',
                true
              )}
            </div>
          )}

          {cacheMessage && (
            <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              {cacheMessage}
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleClearCache}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-[#d0d5dd] rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Local Cache
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 border border-red-200 bg-red-50/50 rounded-lg hover:bg-red-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
