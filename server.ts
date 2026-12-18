import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createExpressApp } from './server/app.ts';
import { getRuntimeConfig } from './server/config.ts';
import { ensureLiveJobsWarmup } from './server/ingestion.ts';
import { logEvent } from './server/logger.ts';
import { createRepository } from './server/repository.ts';

async function startServer() {
  const cfg = getRuntimeConfig();
  const repo = createRepository(cfg);
  const app = createExpressApp({ config: cfg, repo });
  const port = Number(process.env.PORT) || 3000;

  if (!cfg.isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    logEvent('info', 'server_started', {
      port,
      node_env: cfg.nodeEnv,
      demo_auth_enabled: cfg.demoAuthEnabled,
      allow_real_pii_to_llm: cfg.allowRealPiiToLlm,
    });
    if (cfg.nodeEnv !== 'test') {
      void ensureLiveJobsWarmup(repo);
    }
  });
}

process.on('unhandledRejection', (reason) => {
  logEvent('error', 'unhandled_promise_rejection', {
    error: reason instanceof Error ? reason.message : String(reason),
  });
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
