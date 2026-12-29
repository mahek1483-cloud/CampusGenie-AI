import type { IncomingMessage, ServerResponse } from 'http';
import app from '../server.js';

export default function handler(
  req: IncomingMessage & { url?: string; originalUrl?: string },
  res: ServerResponse
) {
  // Normalize URL when Vercel rewrites /api/(.*) -> /api/index?__path=$1
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__path');

    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__path');
      const cleanPath = rewrittenPath.replace(/^\/+/, '');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
      req.originalUrl = req.url;
    } else if (!parsed.pathname.startsWith('/api')) {
      const qs = parsed.searchParams.toString();
      req.url = `/api${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}${qs ? `?${qs}` : ''}`;
      req.originalUrl = req.url;
    }
  }

  return app(req as any, res as any);
}
