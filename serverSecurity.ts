import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';

export interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  authTime: number;
}

export interface ProtectedRequest extends Request {
  authUser?: VerifiedAuthUser;
  rateLimit?: {
    limit: number;
    remaining: number;
    resetAtMs: number;
    windowSeconds: number;
  };
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;
let lastCertFetchAt = 0;

function readProjectId(): string {
  const fromEnv = process.env.FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) return fromEnv;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  } catch {
    return '';
  }
}

export const FIREBASE_PROJECT_ID = readProjectId();

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  if (forceRefresh && now - lastCertFetchAt < 15_000 && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  lastCertFetchAt = now;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Certificate fetch failed (${response.status})`);
    }
    const certs = (await response.json()) as Record<string, string>;
    const cc = response.headers.get('cache-control') || '';
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(300, Number(maxAgeMatch[1]))) : 3600;
    cachedCerts = certs;
    certsExpiresAt = now + maxAgeSec * 1000;
    return cachedCerts;
  } finally {
    clearTimeout(timeout);
  }
}

function base64UrlToBuffer(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function parseJsonSegment<T>(segment: string): T | null {
  try {
    return JSON.parse(base64UrlToBuffer(segment).toString('utf8')) as T;
  } catch {
    return null;
  }
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedAuthUser> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Server auth configuration is missing.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = parseJsonSegment<{ alg?: string; kid?: string }>(headerB64);
  const payload = parseJsonSegment<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw new Error('Invalid authentication token header.');
  }

  let certs = await getGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown authentication signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const isValidSig = verifier.verify(certPem, base64UrlToBuffer(signatureB64));
  if (!isValidSig) {
    throw new Error('Authentication signature check failed.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIssuer) {
    throw new Error('Authentication token audience mismatch.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Your session token expired. Please try again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
    throw new Error('Authentication token timestamp invalid.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Authentication token subject missing.');
  }
  if (payload.email_verified !== true) {
    throw new Error('Please verify your email address before using AI tools.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: true,
    authTime: typeof payload.auth_time === 'number' ? payload.auth_time : 0,
  };
}

/**
 * Security response headers configured to stay compatible with iframe previews
 * and Google Sign-In popups while protecting against MIME sniffing, cross-origin
 * leaks, and unnecessary browser hardware access.
 */
export function securityHeadersMiddleware(isProduction: boolean) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Permissions-Policy',
      'microphone=(self), camera=(self), geolocation=(), payment=(), usb=(), bluetooth=()'
    );
    if (isProduction || req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

/**
 * Blocks cross-site POST requests to protected API endpoints unless Origin
 * matches the current host, configured APP_URL, or local development hosts.
 */
export function originGuardMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }

  const originHeader = req.get('origin');
  if (!originHeader) {
    // Allow non-browser health/server probes only if bearer token is still checked downstream
    next();
    return;
  }

  let originHost = '';
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    res.status(403).json({ error: 'Blocked request from an invalid origin.' });
    return;
  }

  const allowedHosts = new Set<string>();
  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
  const hostHeader = req.get('host')?.trim().toLowerCase();
  if (forwardedHost) allowedHosts.add(forwardedHost);
  if (hostHeader) allowedHosts.add(hostHeader);

  if (process.env.APP_URL) {
    try {
      allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
    } catch {
      // ignore invalid APP_URL
    }
  }

  const isLocal =
    originHost.startsWith('localhost:') ||
    originHost.startsWith('127.0.0.1:') ||
    originHost === 'localhost' ||
    originHost === '127.0.0.1';

  if (allowedHosts.has(originHost) || isLocal) {
    next();
    return;
  }

  res.status(403).json({ error: 'Cross-site request blocked by API protection.' });
}

export function requireJsonContentType(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Only application/json requests are accepted.' });
      return;
    }
  }
  next();
}

export async function requireFirebaseAuth(
  req: ProtectedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    res.status(401).json({ error: 'Sign in required to use VidyaDesk AI tools.' });
    return;
  }

  try {
    req.authUser = await verifyFirebaseIdToken(match[1].trim());
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Authentication failed.';
    const status = msg.includes('verify your email') ? 403 : 401;
    res.status(status).json({ error: msg });
  }
}

interface BucketEntry {
  timestamps: number[];
}

export function createRateLimiter(options: {
  name: string;
  windowMs: number;
  maxRequests: number;
}) {
  const buckets = new Map<string, BucketEntry>();

  // Periodic cleanup to avoid unbounded memory growth
  const cleanupInterval = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, entry] of buckets.entries()) {
      const kept = entry.timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) {
        buckets.delete(key);
      } else {
        entry.timestamps = kept;
      }
    }
  }, Math.max(60_000, options.windowMs));

  if (typeof cleanupInterval.unref === 'function') {
    cleanupInterval.unref();
  }

  return (req: ProtectedRequest, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const identity = req.authUser?.uid ? `u:${req.authUser.uid}` : `ip:${req.ip || 'unknown'}`;
    const bucketKey = `${options.name}:${identity}`;

    const entry = buckets.get(bucketKey) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

    const windowSeconds = Math.ceil(options.windowMs / 1000);
    if (entry.timestamps.length >= options.maxRequests) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('X-RateLimit-Reset', String(Math.ceil((oldest + options.windowMs) / 1000)));
      res.status(429).json({
        error: `Rate limit reached (${options.maxRequests} requests per ${windowSeconds}s). Please wait ${retryAfterSec}s and try again.`,
      });
      return;
    }

    entry.timestamps.push(now);
    buckets.set(bucketKey, entry);

    const remaining = Math.max(0, options.maxRequests - entry.timestamps.length);
    const oldest = entry.timestamps[0] ?? now;
    const resetAtMs = oldest + options.windowMs;
    req.rateLimit = {
      limit: options.maxRequests,
      remaining,
      resetAtMs,
      windowSeconds,
    };

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(resetAtMs / 1000)));
    next();
  };
}

/**
 * Strips invisible control characters that can break prompts or logs while
 * keeping tabs and newlines intact for student notes and code snippets.
 */
export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Attaches a unique correlation ID and prevents intermediate proxies or browsers
 * from caching private authenticated API responses.
 */
export function apiResponseHardeningMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Request-Id', crypto.randomUUID());
  res.setHeader('Cache-Control', 'no-store, private, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function cleanValue(val: unknown, depth: number): unknown {
  if (depth > 8) return undefined;
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') {
    return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  }
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (Array.isArray(val)) {
    return val.slice(0, 120).map((item) => cleanValue(item, depth + 1));
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = Object.create(null);
    const entries = Object.entries(val as Record<string, unknown>).slice(0, 60);
    for (const [k, v] of entries) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      const cleaned = cleanValue(v, depth + 1);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return undefined;
}

/**
 * Recursively strips dangerous prototype-pollution keys, limits JSON nesting depth,
 * and removes ASCII control characters across incoming request bodies.
 */
export function sanitizeRequestBody(req: Request, res: Response, next: NextFunction) {
  if (req.url.length > 2048) {
    res.status(414).json({ error: 'Request URL is too long.' });
    return;
  }
  if (req.body && typeof req.body === 'object') {
    req.body = cleanValue(req.body, 0) ?? {};
  }
  next();
}

/**
 * Limits how many concurrent in-flight AI requests a single user can hold open at once,
 * preventing parallel-tab bursts from exhausting backend memory or API quota.
 */
export function createConcurrencyGuard(maxConcurrent: number) {
  const active = new Map<string, number>();

  return (req: ProtectedRequest, res: Response, next: NextFunction) => {
    const key = req.authUser?.uid ? `u:${req.authUser.uid}` : `ip:${req.ip || 'unknown'}`;
    const current = active.get(key) ?? 0;
    if (current >= maxConcurrent) {
      res.status(429).json({
        error: `Too many requests running at once (max ${maxConcurrent}). Please wait for the current one to finish.`,
      });
      return;
    }

    active.set(key, current + 1);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const nextCount = (active.get(key) ?? 1) - 1;
      if (nextCount <= 0) {
        active.delete(key);
      } else {
        active.set(key, nextCount);
      }
    };

    res.on('finish', release);
    res.on('close', release);
    next();
  };
}

/**
 * Verifies a base64-encoded PDF starts with the real `%PDF-` magic header and stays
 * under the allowed byte limit.
 */
export function validatePdfBase64(b64: string, maxBytes = 10 * 1024 * 1024): { ok: true } | { ok: false; error: string } {
  const estimatedBytes = Math.floor((b64.length * 3) / 4);
  if (estimatedBytes < 8 || estimatedBytes > maxBytes) {
    return { ok: false, error: `PDF size must be under ${Math.round(maxBytes / (1024 * 1024))} MB.` };
  }
  const head = Buffer.from(b64.slice(0, 16), 'base64');
  if (!head.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
    return { ok: false, error: 'Uploaded file does not appear to be a valid PDF document.' };
  }
  return { ok: true };
}

/**
 * Verifies a base64-encoded image matches PNG, JPEG, or WEBP magic bytes and stays
 * within the allowed byte limit.
 */
export function validateImageBase64(
  b64: string,
  maxBytes = 6 * 1024 * 1024
): { ok: true; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' } | { ok: false; error: string } {
  const estimatedBytes = Math.floor((b64.length * 3) / 4);
  if (estimatedBytes < 12 || estimatedBytes > maxBytes) {
    return { ok: false, error: `Image size must be under ${Math.round(maxBytes / (1024 * 1024))} MB.` };
  }
  const head = Buffer.from(b64.slice(0, 32), 'base64');
  if (head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
    return { ok: true, mimeType: 'image/png' };
  }
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return { ok: true, mimeType: 'image/jpeg' };
  }
  if (
    head.length >= 12 &&
    head.subarray(0, 4).toString('ascii') === 'RIFF' &&
    head.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ok: true, mimeType: 'image/webp' };
  }
  return { ok: false, error: 'Unsupported or corrupted image file. Upload PNG, JPG, or WEBP.' };
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/ogg',
  'audio/flac',
  'audio/aac',
]);

export function validateAudioUpload(
  b64: string,
  mimeType: unknown,
  maxBytes = 8 * 1024 * 1024
): { ok: true; mimeType: string } | { ok: false; error: string } {
  const estimatedBytes = Math.floor((b64.length * 3) / 4);
  if (estimatedBytes < 32 || estimatedBytes > maxBytes) {
    return { ok: false, error: `Audio recording must be under ${Math.round(maxBytes / (1024 * 1024))} MB.` };
  }
  const rawMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
  const normalized = rawMime === 'audio/mp3' ? 'audio/mpeg' : rawMime;
  if (!ALLOWED_AUDIO_MIMES.has(normalized)) {
    return { ok: false, error: 'Unsupported audio format.' };
  }
  return { ok: true, mimeType: normalized };
}

