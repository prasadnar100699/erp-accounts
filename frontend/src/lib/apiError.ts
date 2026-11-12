// frontend/src/lib/apiError.ts
import axios from 'axios';

export interface ApiErrorInfo {
  status?: number;
  message: string;
  isConflict: boolean;
  isForbidden: boolean;
  isUnauthorized: boolean;
}

const flatten = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>;
          return flatten(record.msg) || flatten(record.message);
        }
        return '';
      })
      .filter(Boolean)
      .join('; ');
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return flatten(record.message) || flatten(record.detail);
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
    const data: unknown = err.response?.data;
    const message =
      flatten(data && typeof data === 'object' ? (data as Record<string, unknown>).message : undefined) ||
      flatten(data && typeof data === 'object' ? (data as Record<string, unknown>).detail : undefined) ||
      flatten(data && typeof data === 'object' ? (data as Record<string, unknown>).error : undefined) ||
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