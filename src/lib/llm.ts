export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface LlmUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export class LlmError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'LlmError';
    this.status = status;
    this.code = code;
  }
}

export const normalizeBaseUrl = (baseUrl: string) => {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed.replace(/\/chat\/completions$/, '');
};

const endpoint = (baseUrl: string, suffix: string) => {
  const base = normalizeBaseUrl(baseUrl);
  if (!base) return '';
  return /\/v\d+$|\/api\/v\d+$/.test(base) ? `${base}${suffix}` : `${base}${suffix}`;
};

const headersFor = (config: LlmConfig) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.apiKey}`
  };
  if (/openrouter\.ai/i.test(config.baseUrl)) {
    headers['HTTP-Referer'] = typeof window !== 'undefined' ? window.location.origin : 'https://secondmash.local';
    headers['X-Title'] = 'Secondmash';
  }
  return headers;
};

const networkError = (error: unknown): never => {
  if (error instanceof LlmError) throw error;
  if (error instanceof DOMException && error.name === 'AbortError') throw error;
  const message = error instanceof Error ? error.message : String(error);
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    throw new LlmError(
      'The browser could not reach the API. Check the base URL, your connection, and whether the provider allows browser (CORS) requests.',
      undefined,
      'network'
    );
  }
  throw new LlmError(message);
};

const readError = async (response: Response) => {
  let detail = '';
  try {
    const body = await response.json();
    detail = body?.error?.message || body?.message || body?.detail || '';
  } catch {
    detail = (await response.text().catch(() => '')).slice(0, 500);
  }
  if (response.status === 401 || response.status === 403) {
    return new LlmError(detail || 'The API key was rejected. Check the key and provider.', response.status, 'auth');
  }
  if (response.status === 429) {
    return new LlmError(detail || 'Rate limit reached. Wait a moment and try again.', 429, 'rate_limit');
  }
  if (response.status === 402) {
    return new LlmError(detail || 'The provider reports insufficient credit for this key.', 402, 'billing');
  }
  if (response.status === 404) {
    return new LlmError(
      detail || 'Endpoint not found. Check the base URL and model name.',
      404,
      'not_found'
    );
  }
  return new LlmError(detail || `The provider returned ${response.status}.`, response.status);
};

export interface CompletionOptions {
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
  onReasoning?: (text: string) => void;
}

export interface StreamResult {
  text: string;
  reasoning: string;
  usage?: LlmUsage;
  finishReason?: string;
}

export async function streamChat(
  config: LlmConfig,
  body: Record<string, unknown>,
  options: CompletionOptions = {}
): Promise<StreamResult> {
  let response: Response;
  try {
    response = await fetch(endpoint(config.baseUrl, '/chat/completions'), {
      method: 'POST',
      headers: headersFor(config),
      signal: options.signal,
      body: JSON.stringify({
        model: config.model,
        stream: true,
        stream_options: { include_usage: true },
        ...body
      })
    });
  } catch (error) {
    return networkError(error);
  }

  if (!response.ok) throw await readError(response);

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream') || !response.body) {
    // Some compatible servers ignore stream:true and return a normal payload.
    const json = await response.json();
    const choice = json?.choices?.[0];
    const text = choice?.message?.content ?? choice?.text ?? '';
    options.onDelta?.(text);
    return { text, reasoning: '', usage: json?.usage, finishReason: choice?.finish_reason };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let reasoning = '';
  let usage: LlmUsage | undefined;
  let finishReason: string | undefined;

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const data = trimmed.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let payload: any;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (payload.usage) usage = payload.usage;
    const choice = payload.choices?.[0];
    if (!choice) return;
    const delta = choice.delta ?? choice.message ?? {};
    const piece = typeof delta.content === 'string' ? delta.content : '';
    const thought =
      typeof delta.reasoning_content === 'string'
        ? delta.reasoning_content
        : typeof delta.reasoning === 'string'
          ? delta.reasoning
          : '';
    if (thought) {
      reasoning += thought;
      options.onReasoning?.(thought);
    }
    if (piece) {
      text += piece;
      options.onDelta?.(piece);
    }
    if (choice.finish_reason) finishReason = choice.finish_reason;
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index = buffer.indexOf('\n');
      while (index >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        handleLine(line);
        index = buffer.indexOf('\n');
      }
    }
    if (buffer.trim()) handleLine(buffer);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    return networkError(error);
  }

  return { text, reasoning, usage, finishReason };
}

export interface CompleteResult {
  message: ChatMessage;
  usage?: LlmUsage;
  finishReason?: string;
}

export async function completeChat(
  config: LlmConfig,
  body: Record<string, unknown>,
  signal?: AbortSignal
): Promise<CompleteResult> {
  let response: Response;
  try {
    response = await fetch(endpoint(config.baseUrl, '/chat/completions'), {
      method: 'POST',
      headers: headersFor(config),
      signal,
      body: JSON.stringify({ model: config.model, stream: false, ...body })
    });
  } catch (error) {
    return networkError(error);
  }
  if (!response.ok) throw await readError(response);
  const json = await response.json();
  const choice = json?.choices?.[0];
  if (!choice) throw new LlmError('The provider returned an empty response.');
  const message = choice.message ?? { role: 'assistant', content: choice.text ?? '' };
  return {
    message: {
      role: 'assistant',
      content: typeof message.content === 'string' ? message.content : '',
      tool_calls: message.tool_calls
    },
    usage: json.usage,
    finishReason: choice.finish_reason
  };
}

export async function testConnection(config: LlmConfig): Promise<{ ok: boolean; detail: string }> {
  if (!config.baseUrl.trim()) return { ok: false, detail: 'Add a base URL first.' };
  if (!config.apiKey.trim()) return { ok: false, detail: 'Add an API key first.' };
  try {
    const response = await fetch(endpoint(config.baseUrl, '/models'), {
      headers: headersFor(config)
    });
    if (response.ok) {
      const json = await response.json().catch(() => null);
      const count = Array.isArray(json?.data) ? json.data.length : 0;
      return {
        ok: true,
        detail: count ? `Connected · ${count} models available` : 'Connected to the provider'
      };
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, detail: 'The provider rejected this key.' };
    }
    if (response.status === 404) {
      // Some compatible servers do not expose /models. Verify with a tiny call.
      const result = await completeChat(config, {
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1
      });
      return result.message ? { ok: true, detail: 'Connected (models endpoint unavailable)' } : { ok: false, detail: 'No response.' };
    }
    const error = await readError(response);
    return { ok: false, detail: error.message };
  } catch (error) {
    return {
      ok: false,
      detail:
        error instanceof LlmError
          ? error.message
          : 'The browser could not reach this endpoint. Check the URL and CORS settings.'
    };
  }
}
