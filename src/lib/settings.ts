import type { Effort } from '../types/brain';
import { local, readJson, session, writeJson } from './storage';

export interface ProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  models: string[];
  hint: string;
}

export const PROVIDERS: ProviderPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    hint: 'Your export comes from DeepSeek. Keys start with sk-.'
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'],
    hint: 'Any OpenAI-compatible key with chat completions access.'
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [
      'deepseek/deepseek-chat',
      'deepseek/deepseek-r1',
      'openai/gpt-4.1-mini',
      'anthropic/claude-sonnet-4'
    ],
    hint: 'One key for many models. Billing happens on OpenRouter.'
  },
  {
    id: 'custom',
    label: 'Custom endpoint',
    baseUrl: '',
    models: [],
    hint: 'Any OpenAI-compatible /chat/completions endpoint, including a local server.'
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
  providerId: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  rememberKey: true,
  includeThinking: false,
  effort: 'Medium',
  reduceMotion: false,
  showSources: true
};

const SETTINGS_KEY = 'secondmash.settings.v1';
const LOCAL_KEY = 'secondmash.api-key';
const SESSION_KEY = 'secondmash.session-key';
export const KEY_HINT = 'sk-…';

export const loadSettings = (): Settings => {
  const stored = readJson<Partial<Settings>>(local(), SETTINGS_KEY, {});
  const merged = { ...DEFAULT_SETTINGS, ...stored };
  const preset = PROVIDERS.find(provider => provider.id === merged.providerId) ?? PROVIDERS[0];
  if (!merged.baseUrl) merged.baseUrl = preset.baseUrl;
  if (!merged.model) merged.model = preset.models[0] ?? '';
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
