import { createApp } from './app.js';
import { config } from './config.js';
import { getActiveProvider } from './services/llm.js';

const app = createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(`[server] Resume to Portfolio API: http://${config.host}:${config.port}`);
  const active = getActiveProvider();
  console.log(
    active
      ? `[server] Extraction: ${active.label} (${active.model}) with local fallback`
      : '[server] Extraction: local fallback parser (set GROQ_API_KEY or GEMINI_API_KEY to enable AI)'
  );
});

function shutdown(signal) {
  console.log(`[server] ${signal} received, shutting down.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
