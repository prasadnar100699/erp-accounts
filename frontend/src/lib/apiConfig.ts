/**
 * API Configuration utility
 * Provides consistent API base URL across the application
 */

const normalizeApiBaseUrl = (value: string): string => {
  if (!value) return '/api/v1';
  return value.replace(/\/+$/, '');
};

export const getApiBaseUrl = (): string => {
  // If VITE_API_URL is explicitly set (e.g., in production), use it
  if (import.meta.env.VITE_API_URL) {
    return normalizeApiBaseUrl(import.meta.env.VITE_API_URL as string);
  }
  // In dev/production mode, use relative path which will be proxied by Vite or served from same domain
  return '/api/v1';
};

export const buildApiUrl = (path: string): string => {
  const baseUrl = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${baseUrl}${normalizedPath}`;
};

export const API_BASE_URL = getApiBaseUrl();
