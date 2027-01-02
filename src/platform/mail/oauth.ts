import { isExtensionEnv } from '../browser';
import {
  isMailTokenExpired,
  loadMailToken,
  saveMailToken,
} from './tokenStore';
import { MailServiceError, type MailProvider, type MailTokenRecord } from './types';

interface ProviderOAuthConfig {
  authEndpoint: string;
  tokenEndpoint: string;
  scopes: string[];
  requiredOrigins: string[];
  redirectPath: string;
}

export const GMAIL_SETTINGS_BASIC_SCOPE = 'https://www.googleapis.com/auth/gmail.settings.basic';

export function hasGmailSettingsScope(scope?: string): boolean {
  if (!scope) return false;
  const tokens = scope.split(/\s+/).filter(Boolean);
  return (
    tokens.includes(GMAIL_SETTINGS_BASIC_SCOPE) ||
    tokens.includes('https://mail.google.com/')
  );
}

export const MAIL_OAUTH_CONFIGS: Record<MailProvider, ProviderOAuthConfig> = {
  gmail: {
    authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    scopes: [
      'https://www.googleapis.com/auth/gmail.modify',
      GMAIL_SETTINGS_BASIC_SCOPE,
      'https://www.googleapis.com/auth/userinfo.email',
    ],
    requiredOrigins: [
      'https://gmail.googleapis.com/*',
      'https://oauth2.googleapis.com/*',
      'https://www.googleapis.com/*',
    ],
    redirectPath: 'mail-gmail',
  },
  outlook: {
    authEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scopes: [
      'offline_access',
      'openid',
      'email',
      'Mail.ReadWrite',
      'Mail.Send',
    ],
    requiredOrigins: [
      'https://graph.microsoft.com/*',
      'https://login.microsoftonline.com/*',
    ],
    redirectPath: 'mail-outlook',
  },
};

export function isMailOAuthSupported(): boolean {
  return isExtensionEnv() && typeof chrome.identity?.launchWebAuthFlow === 'function';
}

export function getMailRedirectUri(provider: MailProvider): string {
  const path = MAIL_OAUTH_CONFIGS[provider].redirectPath;
  if (isExtensionEnv() && typeof chrome.identity?.getRedirectURL === 'function') {
    return chrome.identity.getRedirectURL(path);
  }
  return `https://<extension-id>.chromiumapp.org/${path}`;
}

export async function requestMailHostPermissions(provider: MailProvider): Promise<boolean> {
  if (!isExtensionEnv() || typeof chrome.permissions?.request !== 'function') {
    return false;
  }
  const origins = MAIL_OAUTH_CONFIGS[provider].requiredOrigins;
  try {
    if (typeof chrome.permissions.contains === 'function') {
      const alreadyGranted = await chrome.permissions.contains({ origins });
      if (alreadyGranted) return true;
    }
    return await chrome.permissions.request({ origins });
  } catch {
    return false;
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function generatePkceVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function derivePkceChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return base64UrlEncode(new Uint8Array(digest));
}

function generateOAuthState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

interface TokenEndpointResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

const OAUTH_FETCH_TIMEOUT_MS = 15_000;
const SILENT_AUTH_TIMEOUT_MS = 20_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new MailServiceError('NETWORK_ERROR', 'OAuth request timed out');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function exchangeToken(
  provider: MailProvider,
  params: URLSearchParams
): Promise<TokenEndpointResponse> {
  const config = MAIL_OAUTH_CONFIGS[provider];
  let response: Response;
  try {
    response = await fetchWithTimeout(
      config.tokenEndpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      },
      OAUTH_FETCH_TIMEOUT_MS
    );
  } catch (err) {
    if (err instanceof MailServiceError) {
      throw new MailServiceError(err.code, err.message, { provider });
    }
    throw new MailServiceError(
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Network error',
      { provider }
    );
  }

  const payload = (await response.json().catch(() => ({}))) as TokenEndpointResponse;
  if (!response.ok || !payload.access_token) {
    const detail = payload.error_description || payload.error || `HTTP ${response.status}`;
    const isInvalidGrant = payload.error === 'invalid_grant';
    throw new MailServiceError(isInvalidGrant ? 'TOKEN_EXPIRED' : 'OAUTH_FAILED', detail, {
      provider,
      status: response.status,
    });
  }
  return payload;
}

async function fetchAccountEmail(
  provider: MailProvider,
  accessToken: string
): Promise<string | undefined> {
  try {
    if (provider === 'gmail') {
      const res = await fetchWithTimeout(
        'https://www.googleapis.com/oauth2/v2/userinfo',
        { headers: { Authorization: `Bearer ${accessToken}` } },
        OAUTH_FETCH_TIMEOUT_MS
      );
      if (!res.ok) return undefined;
      const data = (await res.json()) as { email?: string };
      return typeof data.email === 'string' && data.email.trim() ? data.email.trim() : undefined;
    }

    const res = await fetchWithTimeout(
      'https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName',
      { headers: { Authorization: `Bearer ${accessToken}` } },
      OAUTH_FETCH_TIMEOUT_MS
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as { mail?: string; userPrincipalName?: string };
    const email = data.mail || data.userPrincipalName;
    return typeof email === 'string' && email.trim() ? email.trim() : undefined;
  } catch {
    return undefined;
  }
}

export async function connectMailAccount(
  provider: MailProvider,
  clientId: string
): Promise<MailTokenRecord> {
  const trimmedClientId = clientId.trim();
  if (!trimmedClientId) {
    throw new MailServiceError('MISSING_CLIENT_ID', 'Client ID is required', { provider });
  }
  if (!isMailOAuthSupported()) {
    throw new MailServiceError(
      'WEB_ENV_UNSUPPORTED',
      'OAuth requires Chrome extension environment',
      { provider }
    );
  }

  const granted = await requestMailHostPermissions(provider);
  if (!granted) {
    throw new MailServiceError('PERMISSION_DENIED', 'Host permission denied', { provider });
  }

  const config = MAIL_OAUTH_CONFIGS[provider];
  const redirectUri = getMailRedirectUri(provider);
  const state = generateOAuthState();
  const useImplicitFlow = provider === 'gmail';
  const verifier = useImplicitFlow ? '' : generatePkceVerifier();

  const authUrl = new URL(config.authEndpoint);
  authUrl.searchParams.set('client_id', trimmedClientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', config.scopes.join(' '));
  authUrl.searchParams.set('state', state);
  if (useImplicitFlow) {
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('include_granted_scopes', 'true');
  } else {
    const challenge = await derivePkceChallenge(verifier);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
  }

  const redirectResult = await new Promise<string>((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
      { url: authUrl.toString(), interactive: true },
      (responseUrl) => {
        const runtimeErr = chrome.runtime?.lastError?.message;
        if (runtimeErr || !responseUrl) {
          reject(
            new MailServiceError(
              'OAUTH_CANCELLED',
              runtimeErr || 'Authorization flow was cancelled',
              { provider }
            )
          );
          return;
        }
        resolve(responseUrl);
      }
    );
  });

  const parsed = new URL(redirectResult);
  const hashParams = new URLSearchParams(
    parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash
  );
  const readParam = (name: string): string | null =>
    parsed.searchParams.get(name) ?? hashParams.get(name);

  const errorParam = readParam('error');
  if (errorParam) {
    throw new MailServiceError(
      'OAUTH_FAILED',
      readParam('error_description') || errorParam,
      { provider }
    );
  }

  const returnedState = readParam('state');
  if (returnedState !== state) {
    throw new MailServiceError('OAUTH_FAILED', 'OAuth state mismatch', { provider });
  }

  let accessToken = '';
  let refreshToken: string | undefined;
  let expiresInSec = 3600;
  let scope: string | undefined;

  if (useImplicitFlow) {
    const implicitToken = hashParams.get('access_token');
    if (!implicitToken) {
      throw new MailServiceError('OAUTH_FAILED', 'Missing access token', { provider });
    }
    accessToken = implicitToken;
    const rawExpires = Number(hashParams.get('expires_in'));
    if (Number.isFinite(rawExpires) && rawExpires > 0) {
      expiresInSec = rawExpires;
    }
    scope = hashParams.get('scope') ?? undefined;
  } else {
    const code = parsed.searchParams.get('code');
    if (!code) {
      throw new MailServiceError('OAUTH_FAILED', 'Missing authorization code', { provider });
    }

    const tokenParams = new URLSearchParams({
      client_id: trimmedClientId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });

    const tokenRes = await exchangeToken(provider, tokenParams);
    accessToken = tokenRes.access_token ?? '';
    refreshToken = tokenRes.refresh_token;
    if (typeof tokenRes.expires_in === 'number' && Number.isFinite(tokenRes.expires_in)) {
      expiresInSec = tokenRes.expires_in;
    }
    scope = tokenRes.scope;
  }

  const accountEmail = await fetchAccountEmail(provider, accessToken);

  const record: MailTokenRecord = {
    provider,
    accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    expiresAt: Date.now() + expiresInSec * 1000,
    ...(scope ? { scope } : {}),
    ...(accountEmail ? { accountEmail } : {}),
    updatedAt: Date.now(),
  };

  await saveMailToken(record);
  return record;
}

let gmailSilentRefreshInFlight: Promise<string> | null = null;
const refreshTokenInFlight = new Map<MailProvider, Promise<string>>();

function isTransientOAuthNetworkFailure(message?: string): boolean {
  if (!message) return false;
  return /timed out|timeout|net::ERR_|Connection failed|Failed to fetch|NetworkError|Load failed|DNS|ERR_INTERNET_DISCONNECTED|ERR_PROXY|ERR_TIMED_OUT|ERR_CONNECTION/i.test(
    message
  );
}

async function silentRefreshGmailToken(
  existing: MailTokenRecord,
  clientId: string
): Promise<string> {
  const config = MAIL_OAUTH_CONFIGS.gmail;
  const redirectUri = getMailRedirectUri('gmail');
  const state = generateOAuthState();

  const authUrl = new URL(config.authEndpoint);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', config.scopes.join(' '));
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('prompt', 'none');
  if (existing.accountEmail) {
    authUrl.searchParams.set('login_hint', existing.accountEmail);
  }

  const redirectResult = await new Promise<string>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new MailServiceError('NETWORK_ERROR', 'Silent authorization timed out', {
          provider: 'gmail',
        })
      );
    }, SILENT_AUTH_TIMEOUT_MS);

    chrome.identity.launchWebAuthFlow(
      { url: authUrl.toString(), interactive: false },
      (responseUrl) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const runtimeErr = chrome.runtime?.lastError?.message;
        if (runtimeErr || !responseUrl) {
          const code = isTransientOAuthNetworkFailure(runtimeErr)
            ? 'NETWORK_ERROR'
            : 'TOKEN_EXPIRED';
          reject(
            new MailServiceError(
              code,
              runtimeErr || 'Silent authorization failed',
              { provider: 'gmail' }
            )
          );
          return;
        }
        resolve(responseUrl);
      }
    );
  });

  const parsed = new URL(redirectResult);
  const hashParams = new URLSearchParams(
    parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash
  );
  const readParam = (name: string): string | null =>
    parsed.searchParams.get(name) ?? hashParams.get(name);

  const errorParam = readParam('error');
  if (errorParam || readParam('state') !== state) {
    throw new MailServiceError(
      'TOKEN_EXPIRED',
      readParam('error_description') || errorParam || 'OAuth state mismatch',
      { provider: 'gmail' }
    );
  }

  const accessToken = hashParams.get('access_token');
  if (!accessToken) {
    throw new MailServiceError('TOKEN_EXPIRED', 'Missing access token', {
      provider: 'gmail',
    });
  }

  let expiresInSec = 3600;
  const rawExpires = Number(hashParams.get('expires_in'));
  if (Number.isFinite(rawExpires) && rawExpires > 0) {
    expiresInSec = rawExpires;
  }
  const scope = hashParams.get('scope') ?? existing.scope;

  const nextRecord: MailTokenRecord = {
    ...existing,
    accessToken,
    expiresAt: Date.now() + expiresInSec * 1000,
    ...(scope ? { scope } : {}),
    updatedAt: Date.now(),
  };
  await saveMailToken(nextRecord);
  return accessToken;
}

export async function getValidMailAccessToken(
  provider: MailProvider,
  clientId?: string,
  options?: { forceRefresh?: boolean }
): Promise<string> {
  const existing = await loadMailToken(provider);
  if (!existing) {
    throw new MailServiceError('NOT_CONNECTED', `${provider} is not connected`, { provider });
  }

  if (!options?.forceRefresh && !isMailTokenExpired(existing)) {
    return existing.accessToken;
  }

  const trimmedClientId = (clientId ?? '').trim();
  if (!existing.refreshToken) {
    if (provider === 'gmail' && trimmedClientId && isMailOAuthSupported()) {
      if (!gmailSilentRefreshInFlight) {
        gmailSilentRefreshInFlight = silentRefreshGmailToken(
          existing,
          trimmedClientId
        ).finally(() => {
          gmailSilentRefreshInFlight = null;
        });
      }
      return gmailSilentRefreshInFlight;
    }
    throw new MailServiceError('TOKEN_EXPIRED', `${provider} access token expired`, { provider });
  }

  if (!trimmedClientId) {
    throw new MailServiceError('TOKEN_EXPIRED', `${provider} access token expired`, { provider });
  }

  const existingRefresh = refreshTokenInFlight.get(provider);
  if (existingRefresh) {
    return existingRefresh;
  }

  const refreshPromise = (async () => {
    const params = new URLSearchParams({
      client_id: trimmedClientId,
      grant_type: 'refresh_token',
      refresh_token: existing.refreshToken!,
    });

    const refreshed = await exchangeToken(provider, params);
    const expiresInSec =
      typeof refreshed.expires_in === 'number' && Number.isFinite(refreshed.expires_in)
        ? refreshed.expires_in
        : 3600;

    const nextRecord: MailTokenRecord = {
      ...existing,
      accessToken: refreshed.access_token ?? '',
      refreshToken: refreshed.refresh_token ?? existing.refreshToken,
      scope: refreshed.scope ?? existing.scope,
      expiresAt: Date.now() + expiresInSec * 1000,
      updatedAt: Date.now(),
    };

    await saveMailToken(nextRecord);
    return nextRecord.accessToken;
  })().finally(() => {
    refreshTokenInFlight.delete(provider);
  });

  refreshTokenInFlight.set(provider, refreshPromise);
  return refreshPromise;
}
