import type { Effort } from '../types/brain';
import { local, readJson, session, writeJson } from './storage';
import { STORAGE_PREFIX } from './config';

export interface ProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  models: string[];
  hint: string;
}

export const OPENROUTER_MODELS = [
  'deepseek/deepseek-chat',
  'deepseek/deepseek-v4.1-flash',
  'openai/gpt-4.1-mini',
  'openai/gpt-4.1',
  'anthropic/claude-sonnet-5.5',
  'google/gemini-4-neon',
  'meta-llama/llama-3.3-70b-instruct',
  'qwen/qwen-2.5-72b-instruct'
];

export const PROVIDERS: ProviderPreset[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: OPENROUTER_MODELS,
    hint: 'One OpenRouter key reaches every major model. Billing happens on OpenRouter.'
  }
];

export const DEFAULT_EFFORTS: Effort[] = ['Low', 'Medium', 'High', 'Extra', 'Max'];

export interface Settings {
  providerId: string;
  baseUrl: string;
  model: string;
  rememberKey: boolean;
  includeThinking: boolean;
  effort: Effort;
  reduceMotion: boolean;
  showSources: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  providerId: 'openrouter',
  baseUrl: 'https://openrouter.ai/api/v1',
  model: OPENROUTER_MODELS[0],
  rememberKey: true,
  includeThinking: false,
  effort: 'Medium',
  reduceMotion: false,
  showSources: true
};

const SETTINGS_KEY = `${STORAGE_PREFIX}.settings.v1`;
const LOCAL_KEY = `${STORAGE_PREFIX}.api-key`;
const SESSION_KEY = `${STORAGE_PREFIX}.session-key`;
export const KEY_HINT = 'sk-…';

export const loadSettings = (): Settings => {
  const stored = readJson<Partial<Settings>>(local(), SETTINGS_KEY, {});
  const merged = { ...DEFAULT_SETTINGS, ...stored };
  const provider = PROVIDERS[0];
  if (merged.providerId !== provider.id) merged.model = provider.models[0];
  merged.providerId = provider.id;
  merged.baseUrl = provider.baseUrl;
  if (!merged.model) merged.model = provider.models[0];
  return merged;
};

export const saveSettings = (settings: Settings) => {
  writeJson(local(), SETTINGS_KEY, settings);
};

export const getStoredKey = (settings: Settings): string => {
  const remembered = local()?.getItem(LOCAL_KEY) ?? '';
  if (remembered) return remembered;
  return settings.rememberKey ? '' : session()?.getItem(SESSION_KEY) ?? '';
};

export const storeKey = (key: string, remember: boolean) => {
  const trimmed = key.trim();
  const localStore = local();
  const sessionStore = session();
  try {
    if (remember) {
      if (trimmed) localStore?.setItem(LOCAL_KEY, trimmed);
      else localStore?.removeItem(LOCAL_KEY);
      sessionStore?.removeItem(SESSION_KEY);
    } else {
      if (trimmed) sessionStore?.setItem(SESSION_KEY, trimmed);
      else sessionStore?.removeItem(SESSION_KEY);
      localStore?.removeItem(LOCAL_KEY);
    }
  } catch {
    // Storage can be blocked; the in-memory key still works for this session.
  }
};

export const clearStoredKey = () => {
  try {
    local()?.removeItem(LOCAL_KEY);
    session()?.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
};

export const maskKey = (key: string) => {
  if (!key) return '';
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
};

export const presetFor = (id: string) => PROVIDERS.find(provider => provider.id === id) ?? PROVIDERS[0];

export const applyMotionPreference = (reduceMotion: boolean) => {
  const root = document.documentElement;
  if (reduceMotion) root.dataset.reduceMotion = '';
  else delete root.dataset.reduceMotion;
};
