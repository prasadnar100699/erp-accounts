/**
 * API Configuration utility
 * Provides consistent API base URL across the application
 */

export const getApiBaseUrl = (): string => {
  // If VITE_API_URL is explicitly set (e.g., in production), use it
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  // In dev/production mode, use relative path which will be proxied by Vite or served from same domain
  return '/api/v1';
};

export const API_BASE_URL = getApiBaseUrl();
