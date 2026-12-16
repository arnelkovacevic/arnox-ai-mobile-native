// Cloud klijent po modelu i KLJUČU KORISNIKA. Ključ stiže uz zahtjev (zaglavlje "X-Cloud-Key"), koristi se
// samo za taj zahtjev i nigdje se ne čuva niti loguje. Server nema svoje ključeve za cloud modele.
import { createAnthropicClient } from './anthropic.js';
import { createDeepSeekClient } from './deepseek.js';
import { createGeminiClient } from './gemini.js';
import { createKimiClient } from './kimi.js';
import { createMistralClient } from './mistral.js';
import { createOpenAiClient } from './openai.js';
import {
  createOpenRouterClient,
  isAnthropicModel,
  isDeepSeekModel,
  isGeminiModel,
  isKimiModel,
  isMistralModel,
  isOpenAiModel,
  type CloudClient,
} from './openrouter.js';

export type CloudClientFactory = (model: string, apiKey: string) => CloudClient;

export function createCloudClientFactory(opts: { openrouterBaseUrl?: string } = {}): CloudClientFactory {
  return (model, apiKey) => {
    if (isGeminiModel(model)) return createGeminiClient({ apiKey });
    if (isAnthropicModel(model)) return createAnthropicClient({ apiKey });
    if (isOpenAiModel(model)) return createOpenAiClient({ apiKey });
    if (isDeepSeekModel(model)) return createDeepSeekClient({ apiKey });
    if (isKimiModel(model)) return createKimiClient({ apiKey });
    if (isMistralModel(model)) return createMistralClient({ apiKey });
    return createOpenRouterClient({ apiKey, baseUrl: opts.openrouterBaseUrl });
  };
}

// Ključ iz zaglavlja: samo vidljivi ASCII znakovi, razumne dužine. Sve ostalo = nema ključa.
export function cloudKeyFrom(header: string | string[] | undefined): string {
  const value = typeof header === 'string' ? header.trim() : '';
  return /^[\x21-\x7e]{1,512}$/.test(value) ? value : '';
}
