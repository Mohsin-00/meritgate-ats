import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { Context } from './context.ts';
import { createAdmin } from './createAdmin.ts';
import { expireOffers, sendReminders } from './routes/interviews.ts';

const MAINTENANCE_MS = 10 * 60_000;
const root = path.resolve(import.meta.dirname, '..');

const config = loadConfig();
const ctx = new Context(config);
const app = createApp(ctx);
const server = http.createServer(app);

/** Hosts without a shell can bootstrap the first admin through environment variables. */
async function ensureAdmin(): Promise<void> {
  if (ctx.hasAdmin()) return;
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    await createAdmin(ctx, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, name: ADMIN_NAME || 'HR Administrator' });
    console.log('Created the first HR admin from ADMIN_EMAIL. You can remove ADMIN_PASSWORD now.');
  } else {
    console.log('No HR admin yet. Open the sign-in page in your browser to create the first one.');
    if (ctx.setupCode) console.log(`Setup code: ${ctx.setupCode}`);
  }
}

if (config.production) {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('Run "npm run build" before starting in production.');
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', index: false }));
  app.use(express.static(dist, { index: false }));
  app.get('/{*path}', (_req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile(path.join(dist, 'index.html'));
  });
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, appType: 'spa', server: { middlewareMode: true, hmr: { server } } });
  app.use(vite.middlewares);
}

await ensureAdmin();
const maintain = (): void => {
  expireOffers(ctx);
  sendReminders(ctx);
};
maintain();
setInterval(maintain, MAINTENANCE_MS).unref();

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code !== 'EADDRINUSE') throw err;
  console.error(
    `Port ${config.port} is already in use. MeritGate may already be running: try http://localhost:${config.port}\n` +
      'Otherwise close the other program, or set a different PORT in the .env file.',
  );
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  console.log(`MeritGate is running at http://localhost:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => {
      ctx.db.close();
      process.exit(0);
    });
    server.closeAllConnections();
  });
}
