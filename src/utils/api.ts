// In-memory JWT token storage (not persisted in localStorage/sessionStorage).
// Every API request attaches Authorization: Bearer <token>.
let authToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

function sanitizeApiBaseUrl(raw: unknown): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return '';
  }

  // Never send API requests to Vercel dashboard web pages (e.g. https://vercel.com/team/project/...)
  const host = parsed.hostname.toLowerCase();
  if (host === 'vercel.com' || host === 'www.vercel.com') {
    return '';
  }

  // Inside local / AI Studio preview hosts, always use same-origin relative /api paths
  if (typeof window !== 'undefined') {
    const pageHost = window.location.hostname.toLowerCase();
    const isPreviewOrLocal =
      pageHost === 'localhost' ||
      pageHost === '127.0.0.1' ||
      pageHost.endsWith('.run.app');
    if (isPreviewOrLocal && parsed.origin !== window.location.origin) {
      return '';
    }
  }

  // Use only the clean origin + optional path prefix without query/hash
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

// Optional backend origin for split frontend/backend deployments.
// Empty by default so same-origin relative /api/... paths work in both AI Studio and Vercel.
const RAW_API_BASE_URL =
  (typeof import.meta !== 'undefined' &&
    ((import.meta as any).env?.VITE_API_URL || (import.meta as any).env?.VITE_API_BASE_URL)) ||
  '';
const API_BASE_URL = sanitizeApiBaseUrl(RAW_API_BASE_URL);

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (authToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const url = resolveApiUrl(input);
  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401 && onUnauthorizedHandler && !input.startsWith('/api/auth/')) {
    onUnauthorizedHandler();
  }

  return response;
}
