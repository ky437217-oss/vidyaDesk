export interface AndroidProtectionConfig {
  pinEnabled: boolean;
  pinSalt: string;
  pinHash: string;
  pinLength: 4 | 6;
  autoLockMinutes: 0 | 1 | 5 | 15;
  lockOnBackground: boolean;
  privacyShield: boolean;
  copyProtect: boolean;
  biometricEnabled: boolean;
  biometricCredentialId: string;
  failedAttempts: number;
  lockoutUntil: number;
}

export const DEFAULT_PROTECTION_CONFIG: AndroidProtectionConfig = {
  pinEnabled: false,
  pinSalt: '',
  pinHash: '',
  pinLength: 4,
  autoLockMinutes: 5,
  lockOnBackground: true,
  privacyShield: true,
  copyProtect: false,
  biometricEnabled: false,
  biometricCredentialId: '',
  failedAttempts: 0,
  lockoutUntil: 0,
};

function storageKey(uid: string): string {
  return `vidyadesk_protection_v1_${uid}`;
}

export function loadProtectionConfig(uid: string): AndroidProtectionConfig {
  if (typeof window === 'undefined' || !uid) return { ...DEFAULT_PROTECTION_CONFIG };
  try {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return { ...DEFAULT_PROTECTION_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AndroidProtectionConfig>;
    return {
      pinEnabled: Boolean(parsed.pinEnabled && parsed.pinSalt && parsed.pinHash),
      pinSalt: typeof parsed.pinSalt === 'string' ? parsed.pinSalt : '',
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : '',
      pinLength: parsed.pinLength === 6 ? 6 : 4,
      autoLockMinutes:
        parsed.autoLockMinutes === 0 ||
        parsed.autoLockMinutes === 1 ||
        parsed.autoLockMinutes === 5 ||
        parsed.autoLockMinutes === 15
          ? parsed.autoLockMinutes
          : 5,
      lockOnBackground: parsed.lockOnBackground !== false,
      privacyShield: parsed.privacyShield !== false,
      copyProtect: Boolean(parsed.copyProtect),
      biometricEnabled: Boolean(parsed.biometricEnabled && parsed.biometricCredentialId),
      biometricCredentialId:
        typeof parsed.biometricCredentialId === 'string' ? parsed.biometricCredentialId : '',
      failedAttempts: typeof parsed.failedAttempts === 'number' ? Math.max(0, parsed.failedAttempts) : 0,
      lockoutUntil: typeof parsed.lockoutUntil === 'number' ? Math.max(0, parsed.lockoutUntil) : 0,
    };
  } catch {
    return { ...DEFAULT_PROTECTION_CONFIG };
  }
}

export function saveProtectionConfig(uid: string, config: AndroidProtectionConfig): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(storageKey(uid), JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function resetProtectionConfig(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(storageKey(uid));
  } catch {
    // ignore
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return base64ToBytes(padded + '='.repeat(padLen));
}

async function derivePinHashBytes(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBuffer = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  const derived = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(derived);
}

export async function hashPin(pin: string): Promise<{ salt: string; hash: string }> {
  const salt = new Uint8Array(16);
  window.crypto.getRandomValues(salt);
  const hashBytes = await derivePinHashBytes(pin, salt);
  return {
    salt: bytesToBase64(salt),
    hash: bytesToBase64(hashBytes),
  };
}

export async function verifyPin(pin: string, saltB64: string, expectedHashB64: string): Promise<boolean> {
  if (!saltB64 || !expectedHashB64) return false;
  try {
    const salt = base64ToBytes(saltB64);
    const expected = base64ToBytes(expectedHashB64);
    const actual = await derivePinHashBytes(pin, salt);
    if (actual.length !== expected.length) return false;
    // Constant-time comparison
    let diff = 0;
    for (let i = 0; i < actual.length; i += 1) {
      diff |= actual[i] ^ expected[i];
    }
    return diff === 0;
  } catch {
    return false;
  }
}

export interface DeviceEnvironmentCheck {
  secureContext: boolean;
  webCryptoAvailable: boolean;
  isAndroid: boolean;
  isStandalonePwa: boolean;
  biometricAvailable: boolean;
}

export async function checkDeviceEnvironment(): Promise<DeviceEnvironmentCheck> {
  const secureContext = typeof window !== 'undefined' && window.isSecureContext;
  const webCryptoAvailable =
    typeof window !== 'undefined' && Boolean(window.crypto?.subtle?.deriveBits);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /Android/i.test(ua);
  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone));

  let biometricAvailable = false;
  if (
    secureContext &&
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
  ) {
    try {
      biometricAvailable =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      biometricAvailable = false;
    }
  }

  return {
    secureContext,
    webCryptoAvailable,
    isAndroid,
    isStandalonePwa,
    biometricAvailable,
  };
}

export async function registerBiometricUnlock(uid: string, email: string): Promise<string> {
  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(uid.slice(0, 64));

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'VidyaDesk' },
      user: {
        id: userIdBytes,
        name: email || 'student@vidyadesk.app',
        displayName: email || 'VidyaDesk Student',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'discouraged',
      },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Device biometric setup was cancelled.');
  }
  return bytesToBase64Url(new Uint8Array(credential.rawId));
}

export async function verifyBiometricUnlock(credentialIdB64Url: string): Promise<boolean> {
  if (!credentialIdB64Url) return false;
  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  const rawId = base64UrlToBytes(credentialIdB64Url);
  const idBuffer = rawId.buffer.slice(rawId.byteOffset, rawId.byteOffset + rawId.byteLength) as ArrayBuffer;

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          type: 'public-key',
          id: idBuffer,
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: 60_000,
    },
  });
  return Boolean(assertion);
}

export function triggerHaptic(ms = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore on unsupported devices
  }
}

export function clearLocalTempCaches(uid: string): number {
  if (typeof window === 'undefined') return 0;
  const preserveKey = storageKey(uid);
  let removed = 0;
  const keysToRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith('vidyadesk_') && key !== preserveKey) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    window.localStorage.removeItem(key);
    removed += 1;
  }
  return removed;
}
