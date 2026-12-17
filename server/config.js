import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Load the project-root .env first, then allow an optional server/.env to override it.
const serverDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(serverDir, '..', '.env') });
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

export const config = Object.freeze({
  port: positiveInt(process.env.PORT, 5000),
  host: process.env.HOST || '127.0.0.1',
  clientOrigins: originList(
    process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'
  ),
  llmProvider: (process.env.LLM_PROVIDER || 'auto').trim().toLowerCase(),
  groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
  groqModel: (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim(),
  llmTimeoutMs: positiveInt(process.env.LLM_TIMEOUT_MS, 30_000),
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxResumeChars: 40_000,
  portfolioTtlMs: 60 * 60 * 1000,
});
