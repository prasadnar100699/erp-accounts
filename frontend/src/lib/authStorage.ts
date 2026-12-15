// frontend/src/lib/authStorage.ts
// Single place that touches auth-related browser storage and decodes the JWT.

export const STORAGE_KEYS = {
  token: 'jwt',
  tokenType: 'tokenType',
  user: 'user',
  lastActivity: 'lastActivity',
} as const;

const MESSAGE_KEY = 'authMessage'; // sessionStorage: shown once on the login page

// ── JWT helpers (decode only – the server does the real verification) ──────────

export function decodeJwt(token: string): { exp?: number; iat?: number } | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
        .join(''),
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Expiry in epoch milliseconds, or null if the token has no `exp`. */
export function getTokenExpiryMs(token: string): number | null {
  const exp = decodeJwt(token)?.exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}

export function isTokenExpired(token: string, skewMs = 0): boolean {
  const exp = getTokenExpiryMs(token);
  return exp !== null && Date.now() + skewMs >= exp;
}

// ── Storage ───────────────────────────────────────────────────────────────────

export const getToken = (): string | null => localStorage.getItem(STORAGE_KEYS.token);

export const getAuthHeader = (): string | null => {
  const token = getToken();
  if (!token) return null;
  return `${localStorage.getItem(STORAGE_KEYS.tokenType) || 'Bearer'} ${token}`;
};

export function saveSession(token: string, tokenType: string, user: unknown): void {
  localStorage.setItem(STORAGE_KEYS.token, token);
  localStorage.setItem(STORAGE_KEYS.tokenType, tokenType);
  localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
}

export function clearSession(): void {
  Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
  localStorage.removeItem('token');
  localStorage.removeItem('access_token');
  localStorage.removeItem('current_fiscal_period_id');
}

export function readStoredUser<T>(): T | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.user);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

// Last-activity is shared through localStorage so all tabs use one idle clock.
export const touchActivity = (): void =>
  localStorage.setItem(STORAGE_KEYS.lastActivity, String(Date.now()));

export function readLastActivity(): number {
  const n = Number(localStorage.getItem(STORAGE_KEYS.lastActivity));
  return Number.isFinite(n) && n > 0 ? n : Date.now();
}

// ── One-shot message for the login page ───────────────────────────────────────

export const setAuthMessage = (msg: string): void => sessionStorage.setItem(MESSAGE_KEY, msg);
export const peekAuthMessage = (): string | null => sessionStorage.getItem(MESSAGE_KEY);
export const clearAuthMessage = (): void => sessionStorage.removeItem(MESSAGE_KEY);