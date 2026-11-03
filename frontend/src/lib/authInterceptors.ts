// frontend/src/lib/authInterceptors.ts
// Attaches the bearer token to every request and reports 401s to AuthContext.
import type { AxiosInstance } from 'axios';
import { getAuthHeader, getToken } from './authStorage';

export type UnauthorizedReason = 'expired' | 'invalid';

let installed = false;
let onUnauthorized: (reason: UnauthorizedReason) => void = () => {};

export function setUnauthorizedHandler(fn: (reason: UnauthorizedReason) => void): void {
  onUnauthorized = fn;
}

/** Safe to call more than once; installs only the first time. */
export function installAuthInterceptors(api: AxiosInstance): void {
  if (installed) return;
  installed = true;

  api.interceptors.request.use((config) => {
    const header = getAuthHeader();
    const headers = config.headers as any;
    if (header && !headers?.Authorization) {
      headers.Authorization = header;
    }
    return config;
  });

  api.interceptors.response.use(
    (res) => res,
    (error) => {
      const status = error?.response?.status;
      const url: string = error?.config?.url ?? '';
      // Only treat as a session problem if we actually had a token, and it
      // wasn't the sign-in call itself failing.
      if (status === 401 && getToken() && !url.includes('/auth/signin')) {
        const code = error.response?.data?.code;
        onUnauthorized(code === 'TOKEN_EXPIRED' ? 'expired' : 'invalid');
      }
      return Promise.reject(error);
    },
  );
}