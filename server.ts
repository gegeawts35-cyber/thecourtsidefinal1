import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { createApiApp } from './server/apiApp.js';
import { getStorageMode } from './server/storage.js';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

async function startServer() {
  const app = createApiApp();

  // Serve uploaded/static public assets directly so they never fall back to SPA index.html
  const PUBLIC_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets');
  if (fs.existsSync(PUBLIC_ASSETS_DIR)) {
    app.use('/assets', express.static(PUBLIC_ASSETS_DIR, { maxAge: '1d', etag: true }));
  }

  // ---------- Vite Middleware (Dev) or Static Dist (Prod) ----------
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      '/assets',
      express.static(path.join(DIST_DIR, 'assets'), {
        maxAge: '1y',
        immutable: true,
        etag: true,
      }),
    );
    app.use(express.static(DIST_DIR, { maxAge: '1h', etag: true }));
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `JRCC Courtside server running on http://localhost:${PORT} (storage: ${getStorageMode()})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
