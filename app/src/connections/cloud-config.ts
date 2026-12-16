// Cloud provajderi koji rade: ime, spremište ključa na telefonu i dohvat liste modela.
import { fetchAnthropicModels } from '@/api/anthropic-models';
import { fetchDeepSeekModels } from '@/api/deepseek-models';
import { fetchGeminiModels } from '@/api/gemini-models';
import { fetchKimiModels } from '@/api/kimi-models';
import { fetchMistralModels } from '@/api/mistral-models';
import { fetchOpenAiModels } from '@/api/openai-models';
import { fetchOpenRouterModels, type OpenRouterListResult } from '@/api/openrouter-models';
import type { TKey } from '@/i18n';
import { anthropicStore } from '@/storage/anthropic';
import type { CloudStore } from '@/storage/cloud-store';
import { deepSeekStore } from '@/storage/deepseek';
import { geminiStore } from '@/storage/gemini';
import { kimiStore } from '@/storage/kimi';
import { mistralStore } from '@/storage/mistral';
import { openAiStore } from '@/storage/openai';
import { openRouterStore } from '@/storage/openrouter';

export interface CloudProviderConfig {
  id: 'openrouter' | 'gemini' | 'anthropic' | 'openai' | 'deepseek' | 'kimi' | 'mistral';
  name: string;
  store: CloudStore;
  fetchModels(key: string): Promise<OpenRouterListResult>;
  // Dodatno upozorenje ispod polja za ključ.
  noticeKey?: TKey;
}

export const CLOUD_PROVIDERS: CloudProviderConfig[] = [
  { id: 'mistral', name: 'Mistral AI', store: mistralStore, fetchModels: (key) => fetchMistralModels(key), noticeKey: 'mistralNotice' },
  { id: 'kimi', name: 'Kimi', store: kimiStore, fetchModels: (key) => fetchKimiModels(key), noticeKey: 'kimiPaidNotice' },
  { id: 'deepseek', name: 'DeepSeek', store: deepSeekStore, fetchModels: (key) => fetchDeepSeekModels(key), noticeKey: 'deepseekPaidNotice' },
  { id: 'openai', name: 'OpenAI', store: openAiStore, fetchModels: (key) => fetchOpenAiModels(key), noticeKey: 'openaiPaidNotice' },
  { id: 'anthropic', name: 'Anthropic', store: anthropicStore, fetchModels: (key) => fetchAnthropicModels(key), noticeKey: 'anthropicPaidNotice' },
  { id: 'gemini', name: 'Google Gemini', store: geminiStore, fetchModels: (key) => fetchGeminiModels(key), noticeKey: 'geminiFreeNotice' },
  { id: 'openrouter', name: 'OpenRouter', store: openRouterStore, fetchModels: (key) => fetchOpenRouterModels(key) },
];

export const cloudConfig = (id: CloudProviderConfig['id']) => CLOUD_PROVIDERS.find((c) => c.id === id) as CloudProviderConfig;
