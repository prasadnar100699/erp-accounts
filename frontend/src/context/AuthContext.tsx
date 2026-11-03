// frontend/src/context/AuthContext.tsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import api from '@/lib/api';
import {
  STORAGE_KEYS,
  clearSession,
  getToken,
  getTokenExpiryMs,
  isTokenExpired,
  readLastActivity,
  readStoredUser,
  saveSession,
  setAuthMessage,
  touchActivity,
} from '@/lib/authStorage';
import { installAuthInterceptors, setUnauthorizedHandler } from '@/lib/authInterceptors';
import { SessionTimeoutModal } from '@/components/layout/SessionTimeoutModal';

// Install once, at import time, so the very first API calls already carry the token.
installAuthInterceptors(api);

// ── Config ────────────────────────────────────────────────────────────────────

const idleMinutes = Number(import.meta.env.VITE_IDLE_TIMEOUT_MINUTES ?? 30);
const IDLE_TIMEOUT_MS = (Number.isFinite(idleMinutes) && idleMinutes > 0 ? idleMinutes : 30) * 60_000;
const WARNING_MS = 60_000; // show the countdown this long before sign-out
const ACTIVITY_EVENTS = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll', 'wheel'];

// ── Types ─────────────────────────────────────────────────────────────────────

interface CompanyInfo {
  company_key: string;
  company_name: string;
  default_currency?: string;
}

interface FiscalInfo {
  fiscal_period_id?: number;
  fiscal_year?: string;
}

interface User {
  id: number;
  username: string;
  email: string;
  roles: string[];
  company?: CompanyInfo | null;
  fiscal?: FiscalInfo | null;
}

export type LogoutReason = 'manual' | 'expired' | 'idle' | 'invalid';

interface SessionWarning {
  reason: 'idle' | 'token';
  deadline: number;
}

interface AuthContextType {
  user: User | null;
  /** Throws if the token is missing or already expired. */
  login: (token: string, userData: User, tokenType?: string) => void;
  logout: (reason?: LogoutReason) => void;
  isAuthenticated: boolean;
  isAuthReady: boolean;
}

const LOGOUT_MESSAGES: Partial<Record<LogoutReason, string>> = {
  expired: 'Your session has expired. Please sign in again.',
  idle: 'You were signed out due to inactivity.',
  invalid: 'Your session is no longer valid. Please sign in again.',
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ── Provider ──────────────────────────────────────────────────────────────────

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [warning, setWarning] = useState<SessionWarning | null>(null);
  const warningRef = useRef<SessionWarning | null>(null);
  warningRef.current = warning;

  const logout = useCallback((reason: LogoutReason = 'manual') => {
    clearSession(); // also notifies other tabs via the storage event
    setUser(null);
    setWarning(null);
    const msg = LOGOUT_MESSAGES[reason];
    if (msg) setAuthMessage(msg);
  }, []);

  // 401s from the API → sign out (idempotent if already signed out).
  useEffect(() => {
    setUnauthorizedHandler((reason) => logout(reason));
  }, [logout]);

  // Restore session on first load.
  useEffect(() => {
    const token = getToken();
    const stored = readStoredUser<User>();

    if (token && stored) {
      if (isTokenExpired(token)) {
        clearSession();
        setAuthMessage(LOGOUT_MESSAGES.expired!);
      } else {
        if (!localStorage.getItem(STORAGE_KEYS.lastActivity)) touchActivity();
        setUser(stored);
      }
    } else if (token || stored) {
      clearSession(); // half-written / corrupted session
    }
    setIsAuthReady(true);
  }, []);

  // Keep tabs in sync: logout / login in one tab is reflected in the others.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || (e.key === STORAGE_KEYS.token && !e.newValue)) {
        setUser(null);
        setWarning(null);
      } else if (e.key === STORAGE_KEYS.token && e.newValue && !user) {
        const stored = readStoredUser<User>();
        if (stored) setUser(stored);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [user]);

  // Record user activity (throttled). Ignored while the warning is showing so
  // that only an explicit "Stay signed in" extends the session.
  useEffect(() => {
    if (!user) return;
    let last = 0;
    const onActivity = () => {
      if (warningRef.current) return;
      const now = Date.now();
      if (now - last < 5000) return;
      last = now;
      touchActivity();
    };
    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    return () => ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity));
  }, [user]);

  // Session monitor: token expiry (hard) + idle timeout (soft), checked every second
  // against the wall clock so sleeping laptops / throttled tabs can't overshoot.
  useEffect(() => {
    if (!user) {
      setWarning(null);
      return;
    }

    const check = () => {
      const token = getToken();
      if (!token) return logout('invalid');

      const now = Date.now();
      const tokenExp = getTokenExpiryMs(token);
      const idleDeadline = readLastActivity() + IDLE_TIMEOUT_MS;

      if (tokenExp !== null && now >= tokenExp) return logout('expired');
      if (now >= idleDeadline) return logout('idle');

      const tokenLeft = tokenExp !== null ? tokenExp - now : Infinity;
      const idleLeft = idleDeadline - now;

      let next: SessionWarning | null = null;
      if (tokenLeft <= WARNING_MS && tokenLeft <= idleLeft) {
        next = { reason: 'token', deadline: tokenExp! };
      } else if (idleLeft <= WARNING_MS) {
        next = { reason: 'idle', deadline: idleDeadline };
      }

      setWarning((prev) =>
        prev?.reason === next?.reason && prev?.deadline === next?.deadline ? prev : next,
      );
    };

    check();
    const id = setInterval(check, 1000);
    return () => clearInterval(id);
  }, [user, logout]);

  const login = useCallback((token: string, userData: User, tokenType: string = 'Bearer') => {
    if (!token) throw new Error('No access token received from the server.');
    if (isTokenExpired(token)) throw new Error('Received an expired access token.');
    saveSession(token, tokenType, userData);
    touchActivity();
    setUser(userData);
  }, []);

  const extendSession = useCallback(() => {
    touchActivity();
    setWarning(null);
  }, []);

  const value = useMemo<AuthContextType>(
    () => ({ user, login, logout, isAuthenticated: !!user, isAuthReady }),
    [user, login, logout, isAuthReady],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {user && warning && (
        <SessionTimeoutModal
          reason={warning.reason}
          deadline={warning.deadline}
          onStay={extendSession}
          onLogout={() => logout('manual')}
        />
      )}
    </AuthContext.Provider>
  );
};

// ── Hook ──────────────────────────────────────────────────────────────────────

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};