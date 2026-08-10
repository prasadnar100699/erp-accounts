// frontend/context/AuthContext.tsx

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';

// ─────────────────────────────────────────────
// Company Info
// ─────────────────────────────────────────────

interface CompanyInfo {
  company_key: string;
  company_name: string;
  default_currency?: string;
}

// ─────────────────────────────────────────────
// Fiscal Info
// ─────────────────────────────────────────────

interface FiscalInfo {
  fiscal_period_id?: number;
  fiscal_year?: string;
}

// ─────────────────────────────────────────────
// User
// ─────────────────────────────────────────────

interface User {
  id: number;

  username: string;

  email: string;

  roles: string[];

  // NEW
  company?: CompanyInfo | null;

  fiscal?: FiscalInfo | null;
}

// ─────────────────────────────────────────────
// Context Type
// ─────────────────────────────────────────────

interface AuthContextType {
  user: User | null;

  login: (
    token: string,
    userData: User,
    tokenType?: string
  ) => void;

  logout: () => void;

  isAuthenticated: boolean;

  isAuthReady: boolean;
}

// ─────────────────────────────────────────────
// Context
// ─────────────────────────────────────────────

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ─────────────────────────────────────────────
// Provider
// ─────────────────────────────────────────────

export const AuthProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {

  const [user, setUser] =
    useState<User | null>(null);

  const [isAuthReady, setIsAuthReady] =
    useState(false);

  // ─────────────────────────────────────────
  // Initialize Auth from localStorage
  // ─────────────────────────────────────────

  useEffect(() => {

    const storedUser =
      localStorage.getItem('user');

    const token =
      localStorage.getItem('jwt');

    if (storedUser && token) {

      try {

        setUser(JSON.parse(storedUser));

      } catch {

        localStorage.removeItem('user');

        localStorage.removeItem('jwt');

        localStorage.removeItem('tokenType');
      }
    }

    setIsAuthReady(true);

  }, []);

  // ─────────────────────────────────────────
  // Login
  // ─────────────────────────────────────────

  const login = (
    token: string,
    userData: User,
    tokenType: string = 'Bearer'
  ) => {

    localStorage.setItem('jwt', token);

    localStorage.setItem('tokenType', tokenType);

    localStorage.setItem(
      'user',
      JSON.stringify(userData)
    );

    setUser(userData);
  };

  // ─────────────────────────────────────────
  // Logout
  // ─────────────────────────────────────────

  const logout = () => {

    localStorage.removeItem('jwt');

    localStorage.removeItem('tokenType');

    localStorage.removeItem('user');

    setUser(null);
  };

  // ─────────────────────────────────────────
  // Provider
  // ─────────────────────────────────────────

  return (
    <AuthContext.Provider
      value={{
        user,

        login,

        logout,

        isAuthenticated: !!user,

        isAuthReady,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// ─────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────

export const useAuth = () => {

  const context = useContext(AuthContext);

  if (!context) {

    throw new Error(
      'useAuth must be used within AuthProvider'
    );
  }

  return context;
};