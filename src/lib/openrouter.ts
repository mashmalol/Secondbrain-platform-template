export interface OpenRouterModel {
  id: string;
  name: string;
  contextLength?: number;
}

const MODELS_URL = 'https://openrouter.ai/api/v1/models';

let cache: OpenRouterModel[] | null = null;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : null;

/** Fetches OpenRouter's public model catalogue; cached for the life of the tab. */
export async function loadOpenRouterModels(signal?: AbortSignal): Promise<OpenRouterModel[]> {
  if (cache) return cache;
  const response = await fetch(MODELS_URL, {
    signal,
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) throw new Error(`OpenRouter returned ${response.status}.`);
  const payload = asRecord(await response.json());
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const models: OpenRouterModel[] = [];
  for (const row of rows) {
    const entry = asRecord(row);
    if (!entry || typeof entry.id !== 'string' || !entry.id) continue;
    if (entry.id.endsWith(':batch')) continue;
    models.push({
      id: entry.id,
      name: typeof entry.name === 'string' && entry.name ? entry.name : entry.id,
      contextLength: typeof entry.context_length === 'number' ? entry.context_length : undefined
    });
  }
  models.sort((a, b) => a.name.localeCompare(b.name));
  if (!models.length) throw new Error('OpenRouter returned no models.');
  cache = models;
  return models;
}
