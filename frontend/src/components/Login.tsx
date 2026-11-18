import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  ShieldCheck,
  Building2,
  BookOpenCheck,
  LockKeyhole,
  ArrowRight,
} from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import { AppRoute } from '@/types/types';
import { getApiBaseUrl } from '@/lib/apiConfig';
import {
  clearAuthMessage,
  peekAuthMessage,
} from '@/lib/authStorage';

const API_BASE = getApiBaseUrl();

export const Login: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [notice] = useState<string | null>(() => peekAuthMessage());

  const navigate = useNavigate();
  const { login } = useAuth();

  useEffect(() => {
    clearAuthMessage();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (loading) return;

    setError('');
    setLoading(true);

    try {
      const response = await fetch(
        `${API_BASE.replace(/\/$/, '')}/auth/signin`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            username: username.trim(),
            password,
            otp: 0,
          }),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data?.detail ||
          data?.message ||
          'Invalid username or password'
        );
      }

      login(
        data.accessToken || data.token,
        {
          id: data.id,
          username: data.username,
          email: data.email,
          roles: data.roles || [],
          company: data.company || null,
          fiscal: data.fiscal || null,
        },
        data.tokenType || 'Bearer'
      );

      navigate(AppRoute.DASHBOARD);
    } catch (err: any) {
      console.error('Login error:', err);
      setError(err.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen h-[100dvh] w-full overflow-hidden bg-[#F4F7FC] flex items-center justify-center p-3 sm:p-5 lg:p-6">
      <div className="w-full max-w-[1140px] h-full max-h-[640px] bg-white rounded-2xl shadow-[0_15px_60px_rgba(30,58,100,0.09)] border border-slate-200/70 overflow-hidden grid grid-cols-1 lg:grid-cols-2">
        
        {/* LEFT: BRANDING PANEL */}
        <div className="hidden lg:flex flex-col justify-between bg-[#F7F9FE] p-8 xl:p-11 relative overflow-hidden">
          {/* Background decoration */}
          <div className="absolute -top-32 -left-32 w-80 h-80 rounded-full bg-blue-100/50 blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 right-0 w-72 h-72 rounded-full bg-indigo-100/50 blur-3xl pointer-events-none" />

          {/* Brand */}
          <div className="relative z-10 flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-600/20">
              <Building2 size={21} className="text-white" />
            </div>

            <div>
              <h2 className="text-lg font-bold text-[#172554] tracking-tight leading-tight">
                ALCHEM
              </h2>
              <p className="text-[9px] tracking-[3px] font-semibold text-slate-500">
                INDUSTRIES
              </p>
            </div>
          </div>

          {/* Main content */}
          <div className="relative z-10 my-auto py-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-100 text-blue-700 text-[11px] font-semibold mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
              ENTERPRISE FINANCIAL MANAGEMENT
            </div>

            <h1 className="text-3xl xl:text-[38px] leading-[1.15] font-bold text-[#172554]">
              Your finances.
              <br />
              Your control.
              <br />
              <span className="text-blue-600">One platform.</span>
            </h1>

            <p className="mt-3.5 text-sm leading-6 text-slate-500 max-w-md">
              A unified financial management platform designed to simplify
              accounting, streamline operations, and provide complete visibility
              into your business.
            </p>

            {/* Module highlights */}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                <BookOpenCheck size={18} className="text-blue-600 mb-1.5" />
                <h3 className="text-xs font-semibold text-slate-800">
                  General Ledger
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Complete financial records
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                <Building2 size={18} className="text-blue-600 mb-1.5" />
                <h3 className="text-xs font-semibold text-slate-800">
                  Payables & Receivables
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Manage financial transactions
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                <ShieldCheck size={18} className="text-blue-600 mb-1.5" />
                <h3 className="text-xs font-semibold text-slate-800">
                  Secure Accounting
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Controlled financial access
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                <LockKeyhole size={18} className="text-blue-600 mb-1.5" />
                <h3 className="text-xs font-semibold text-slate-800">
                  Audit & Compliance
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Traceable financial activity
                </p>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex justify-between items-center pt-2">
            <p className="text-[11px] text-slate-400">
              © 2026 Alchem Industries
            </p>
            <p className="text-[11px] text-slate-400">
              Enterprise Financial System
            </p>
          </div>
        </div>

        {/* RIGHT: LOGIN PANEL */}
        <div className="flex flex-col justify-center px-6 py-6 sm:px-12 lg:px-14 xl:px-16 overflow-hidden">
          <div className="w-full max-w-[390px] mx-auto">
            
            {/* Mobile brand */}
            <div className="flex lg:hidden items-center gap-2.5 mb-5">
              <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center">
                <Building2 size={19} className="text-white" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#172554] leading-tight">
                  ALCHEM
                </h2>
                <p className="text-[9px] tracking-[2px] text-slate-500">
                  INDUSTRIES
                </p>
              </div>
            </div>

            {/* Heading */}
            <div className="mb-5">
              <div className="hidden sm:flex w-10 h-10 bg-blue-50 rounded-xl items-center justify-center mb-4">
                <LockKeyhole size={20} className="text-blue-600" />
              </div>

              <h2 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#172554]">
                Welcome back
              </h2>

              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Sign in to access your Alchem Accounts workspace.
              </p>
            </div>

            {/* Session notice */}
            {notice && (
              <div
                role="status"
                className="mb-3.5 px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs"
              >
                {notice}
              </div>
            )}

            {/* Login form */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Username */}
              <div>
                <label
                  htmlFor="username"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Username or Email
                </label>

                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  autoFocus
                  placeholder="Enter your username or email"
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm placeholder:text-slate-400 outline-none transition-all focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                />
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Password
                </label>

                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className="w-full h-11 px-3.5 pr-11 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm placeholder:text-slate-400 outline-none transition-all focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-blue-600 transition-colors"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Error */}
              {error && (
                <div
                  role="alert"
                  className="px-3.5 py-2 rounded-lg bg-red-50 border border-red-100 text-red-600 text-xs"
                >
                  {error}
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 mt-1 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:bg-blue-400 text-white font-semibold text-sm rounded-lg shadow-md shadow-blue-600/15 transition-all duration-200"
              >
                {loading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>

            {/* Security information */}
            <div className="mt-5 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-center gap-1.5 text-slate-500">
                <ShieldCheck size={15} className="text-emerald-600" />
                <span className="text-xs font-medium">
                  Secure Enterprise Authentication
                </span>
              </div>

              <p className="text-center text-[11px] text-slate-400 mt-2.5 leading-4">
                Authorized personnel only. © 2026 Alchem Industries.
              </p>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
};