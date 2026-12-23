import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Load the project-root .env first, then .env.local (created by `vercel env pull`,
// matching Vite's precedence), then allow an optional server/.env to override it.
const serverDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(serverDir, '..', '.env') });
dotenv.config({ path: path.resolve(serverDir, '..', '.env.local'), override: true });
dotenv.config({ path: path.resolve(serverDir, '.env'), override: true });

function positiveInt(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function originList(value) {
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim().replace(/\/$/, ''))
    .filter(Boolean);
}

// On Vercel the client and API share one deployment. Allow the deployment's own
// origins (production, branch, and per-deployment URLs) in addition to CLIENT_ORIGIN.
function vercelOrigins() {
  return [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
  ]
    .map((value) =>
      String(value ?? '')
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/\/+$/, '')
    )
    .filter(Boolean)
    .map((host) => `https://${host}`);
}

const clientOrigins = [
  ...new Set([
    ...originList(process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'),
    ...vercelOrigins(),
  ]),
];

export const config = Object.freeze({
  port: positiveInt(process.env.PORT, 5000),
  host: process.env.HOST || '127.0.0.1',
  clientOrigins,
  llmProvider: (process.env.LLM_PROVIDER || 'auto').trim().toLowerCase(),
  groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
  groqModel: (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim(),
  llmTimeoutMs: positiveInt(process.env.LLM_TIMEOUT_MS, 30_000),
  // Vercel Functions cap request bodies at 4.5 MB, so keep the upload limit at 4 MB.
  maxFileSizeBytes: 4 * 1024 * 1024,
  maxResumeChars: 40_000,
});
