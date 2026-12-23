import type { AppSettings } from '../types';

/**
 * Runtime detection of the optional LingoLoom gateway.
 * `''` means same-origin, a non-empty string is a custom gateway URL, and `null` means
 * "static mode — talk to providers directly from the browser".
 */
let detectedBase: string | null | undefined;
let detectedKey = '';
let lastChecked = 0;
let pending: Promise<string | null> | null = null;
let pendingKey = '';

function normalizeGatewayUrl(value: string | undefined): string {
  return (value ?? '').trim().replace(/\/+$/, '');
}

function usesGatewayToken(settings: Pick<AppSettings, 'gatewayToken'>): Record<string, string> {
  const token = settings.gatewayToken?.trim();
  return token ? { 'x-gateway-token': token } : {};
}

export function getGatewayBase(): string | null {
  return detectedBase === undefined ? null : detectedBase;
}

/** Detect (or re-detect) whether a gateway is reachable. Results are cached briefly. */
export async function ensureGateway(
  settings: Pick<AppSettings, 'gatewayUrl' | 'gatewayToken'>,
  force = false,
): Promise<string | null> {
  const custom = normalizeGatewayUrl(settings.gatewayUrl);
  const key = `${custom}|${settings.gatewayToken ?? ''}`;
  // On known-static deployments (e.g. GitHub Pages) there is no same-origin
  // gateway. Skip the probe so the browser console stays clean; a custom
  // gateway URL configured in Settings still works normally.
  if (!custom && import.meta.env.VITE_STATIC_MODE === 'true') {
    detectedBase = null;
    detectedKey = key;
    lastChecked = Date.now();
    pending = null;
    return null;
  }
  if (!force && detectedBase !== undefined && detectedKey === key && Date.now() - lastChecked < 20_000) {
    return detectedBase;
  }
  if (!force && pending && pendingKey === key) return pending;
  detectedKey = key;
  pendingKey = key;
  pending = (async () => {
    const url = `${custom}/api/health`;
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json', ...usesGatewayToken(settings) },
        signal: AbortSignal.timeout(4500),
      });
      if (!response.ok) {
        detectedBase = null;
        return null;
      }
      const type = response.headers.get('content-type') ?? '';
      if (!type.includes('application/json')) {
        detectedBase = null;
        return null;
      }
      const data = (await response.json()) as { ok?: boolean; service?: string };
      detectedBase = data?.ok && typeof data.service === 'string' && data.service.includes('lingoloom') ? custom : null;
      return detectedBase;
    } catch {
      detectedBase = null;
      return null;
    } finally {
      lastChecked = Date.now();
      pending = null;
    }
  })();
  return pending;
}

export function invalidateGateway(): void {
  detectedBase = undefined;
  lastChecked = 0;
  pending = null;
}

export function gatewayHeaders(settings: Pick<AppSettings, 'gatewayToken'>): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...usesGatewayToken(settings),
  };
}

/** Fetch an API path through the gateway. Throws if no gateway is available. */
export async function gatewayFetch(
  settings: Pick<AppSettings, 'gatewayUrl' | 'gatewayToken'>,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const base = await ensureGateway(settings);
  if (base === null) throw new Error('GATEWAY_UNAVAILABLE');
  const headers = new Headers(init.headers);
  const token = settings.gatewayToken?.trim();
  if (token) headers.set('x-gateway-token', token);
  return fetch(`${base}${path}`, { ...init, headers });
}
