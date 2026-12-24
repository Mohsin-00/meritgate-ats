import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { HttpError, type Context } from './context.ts';
import { adminRoutes } from './routes/admin.ts';
import { applicationRoutes } from './routes/applications.ts';
import { authRoutes } from './routes/auth.ts';
import { interviewRoutes } from './routes/interviews.ts';
import { jobRoutes, publicRoutes } from './routes/jobs.ts';
import { ocrRoutes } from './routes/ocr.ts';
import { csrfGuard, limiter, sessionLoader } from './security.ts';

export function createApp(ctx: Context): express.Express {
  const { production, secureCookies, trustProxy } = ctx.config;
  const app = express();
  app.set('trust proxy', trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: production && {
        directives: {
          defaultSrc: ["'self'"],
          // WebAssembly is needed by the in-browser OCR engine.
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'"],
          // The OCR language model is plain data fetched on first use.
          connectSrc: ["'self'", 'https://cdn.jsdelivr.net'],
          workerSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: secureCookies ? [] : null,
        },
      },
      strictTransportSecurity: secureCookies,
      referrerPolicy: { policy: 'same-origin' },
    }),
  );
  app.use((_req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    next();
  });

  const api = express.Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.get('/health', (_req, res) => {
    ctx.db.get('SELECT 1');
    res.json({ ok: true });
  });
  api.use(limiter(ctx, 1, 300), csrfGuard, cookieParser(), sessionLoader(ctx));
  api.use(ocrRoutes(ctx)); // Parses its own, larger body.
  api.use(express.json({ limit: '100kb' }));
  api.use(publicRoutes(ctx), authRoutes(ctx), adminRoutes(ctx));
  api.use('/jobs', jobRoutes(ctx));
  api.use('/applications', applicationRoutes(ctx));
  api.use(interviewRoutes(ctx));
  api.use(() => {
    throw new HttpError(404, 'Not found.');
  });
  app.use('/api', api);

  app.use('/api', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, fields: err.fields });
      return;
    }
    // Body-parser errors carry a safe 4xx status; everything else is ours to fix.
    const status = Number((err as { status?: unknown })?.status);
    if (status >= 400 && status < 500) {
      res.status(status).json({ error: status === 413 ? 'The request is too large.' : 'Invalid request.' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}
