import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../../config.js';

const CSRF_COOKIE = 'imper_csrf';
const CSRF_HEADER = 'x-csrf-token';

export class CsrfMiddleware {
  use = (req: Request, res: Response, next: NextFunction) => {
    if (
      req.method === 'GET' ||
      req.method === 'HEAD' ||
      req.method === 'OPTIONS'
    ) {
      if (req.path === '/api/auth/csrf' || req.path === '/auth/csrf') {
        const token = randomBytes(32).toString('hex');
        res.cookie(CSRF_COOKIE, token, {
          httpOnly: false,
          secure: !config.isDev,
          sameSite: 'lax',
          maxAge: 2 * 60 * 60 * 1000,
          path: '/',
        });
        res.status(204).send();
        return;
      }
      next();
      return;
    }

    const publicAuthMutations = [
      '/api/auth/login',
      '/auth/login',
      '/api/auth/cadastro',
      '/auth/cadastro',
      '/api/auth/recuperar-senha',
      '/auth/recuperar-senha',
      '/api/auth/redefinir-senha',
      '/auth/redefinir-senha',
    ];
    if (publicAuthMutations.includes(req.path)) {
      next();
      return;
    }

    const origin = req.headers.origin;
    if (origin) {
      const allowed = new Set(config.corsOrigins);
      if (allowed.size === 0 && !config.isDev) {
        res.status(403).json({ message: 'Origem não autorizada' });
        return;
      }
      if (allowed.size > 0 && !allowed.has(origin)) {
        res.status(403).json({ message: 'Origem não autorizada' });
        return;
      }
    }

    const cookieToken = (req as Request & { cookies?: Record<string, string> })
      .cookies?.[CSRF_COOKIE];
    const headerToken = req.headers[CSRF_HEADER];
    if (
      typeof cookieToken !== 'string' ||
      typeof headerToken !== 'string' ||
      cookieToken.length === 0 ||
      cookieToken !== headerToken
    ) {
      res.status(403).json({ message: 'Token CSRF inválido' });
      return;
    }
    next();
  };
}
