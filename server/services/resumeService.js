import { extractResumeWithLLM, getActiveProvider, LlmError } from './llm.js';
import { extractResumeFallback } from './fallbackParser.js';
import { config } from '../config.js';

const FALLBACK_MESSAGES = {
  MISSING_API_KEY:
    'No Groq or Gemini API key is configured. The built-in parser structured this portfolio.',
  TIMEOUT: 'The AI service timed out. The built-in parser structured this portfolio instead.',
  RATE_LIMIT: 'The AI service is rate-limited right now. The built-in parser structured this portfolio instead.',
  AUTH_ERROR: 'The AI service rejected the API key. The built-in parser structured this portfolio instead.',
  INVALID_OUTPUT: 'The AI service returned invalid data. The built-in parser structured this portfolio instead.',
  BLOCKED: 'The AI service could not process this resume. The built-in parser structured this portfolio instead.',
  NETWORK_ERROR: 'The AI service could not be reached. The built-in parser structured this portfolio instead.',
  API_ERROR: 'The AI service was unavailable. The built-in parser structured this portfolio instead.',
};

/**
 * Try the active LLM provider first (Groq or Gemini, when a key is configured),
 * then fall back to the deterministic parser. The output always uses the same
 * validated schema, so the rest of the pipeline is unchanged.
 */
export async function structureResume({ text, links = [] }) {
  let fallbackReason = 'MISSING_API_KEY';
  const active = getActiveProvider();

  if (active) {
    try {
      const data = await extractResumeWithLLM(text.slice(0, config.maxResumeChars), links, {
        provider: active.provider,
        apiKey: active.apiKey,
        model: active.model,
      });
      return {
        data,
        meta: { extractor: active.provider, model: active.model },
      };
    } catch (error) {
      fallbackReason = error instanceof LlmError ? error.code : 'API_ERROR';
      // Log the failure class only. Never log resume text or the API key.
      console.warn(`[llm] Falling back to the local parser (${fallbackReason}).`);
    }
  }

  const data = extractResumeFallback(text, links);
  return {
    data,
    meta: {
      extractor: 'fallback',
      fallbackReason,
      fallbackMessage: FALLBACK_MESSAGES[fallbackReason] ?? FALLBACK_MESSAGES.API_ERROR,
    },
  };
}
