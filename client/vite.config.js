import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(clientDir, '..');

/**
 * Read values straight from the project-root .env file. loadEnv() also copies
 * matching shell variables, and a shell PORT can point at another service.
 */
function readRootEnvFile() {
  const values = {};
  let raw = '';
  try {
    raw = fs.readFileSync(path.join(rootDir, '.env'), 'utf8');
  } catch {
    return values;
  }

  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

export default defineConfig(({ mode }) => {
  // Read the project-root .env so PORT and VITE_API_BASE_URL stay in one place.
  const fileEnv = readRootEnvFile();
  const viteEnv = loadEnv(mode, rootDir, 'VITE_');
  // Use the PORT from the .env file first, not the shell's PORT.
  const parsedPort = Number.parseInt(fileEnv.PORT ?? '', 10);
  const apiPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5000;
  const apiTarget =
    viteEnv.VITE_API_PROXY_TARGET ||
    fileEnv.VITE_API_PROXY_TARGET ||
    `http://127.0.0.1:${apiPort}`;

  return {
    plugins: [react()],
    envDir: rootDir,
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: false,
        },
        '/p': {
          target: apiTarget,
          changeOrigin: false,
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
    },
  };
});
