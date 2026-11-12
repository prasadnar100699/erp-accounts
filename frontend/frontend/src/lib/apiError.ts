// frontend/src/lib/apiError.ts
// Single place to turn any thrown value into a user-facing message.
// Handles NestJS ({ message: string | string[] }), FastAPI ({ detail }) and plain Errors.
import axios from 'axios';

export interface ApiErrorInfo {
  status?: number;
  message: string;
  /** True for 409 business-rule conflicts (e.g. "cannot delete: OVP already sent"). */
  isConflict: boolean;
  isForbidden: boolean;
  isUnauthorized: boolean;
}

const flatten = (v: unknown): string => {
  if (!v) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) {
    return v
      .map((x) => (typeof x === 'string' ? x : (x as any)?.msg || (x as any)?.message || ''))
      .filter(Boolean)
      .join('; ');
  }
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return flatten(o.message) || flatten(o.detail) || '';
  }
  return '';
};

const STATUS_FALLBACK: Record<number, string> = {
  400: 'The request was invalid. Please check the entered values.',
  401: 'Your session has expired. Please log in again.',
  403: 'You do not have permission to perform this action.',
  404: 'The record was not found.',
  409: 'This action conflicts with the current state of the record.',
  500: 'Server error. Please try again or contact support.',
};

export function getApiErrorInfo(err: unknown, fallback = 'Something went wrong'): ApiErrorInfo {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const data = err.response?.data as any;
    // Backend message first; Axios's generic "Request failed with status code N" is NOT useful.
    const message =
      flatten(data?.message) ||
      flatten(data?.detail) ||
      flatten(data?.error) ||
      (status ? STATUS_FALLBACK[status] : '') ||
      (err.code === 'ERR_NETWORK' ? 'Network error. Check your connection.' : '') ||
      fallback;
    return {
      status,
      message,
      isConflict: status === 409,
      isForbidden: status === 403,
      isUnauthorized: status === 401,
    };
  }
  const message = err instanceof Error && err.message ? err.message : fallback;
  return { message, isConflict: false, isForbidden: false, isUnauthorized: false };
}

export const parseApiError = (err: unknown, fallback?: string): string =>
  getApiErrorInfo(err, fallback).message;