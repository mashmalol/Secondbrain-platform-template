import type {
  BrainMeta,
  ChatSource,
  Effort,
  SearchResult,
  SessionMeta
} from '../types/brain';
import { loadMeta, loadSession, loadSessions } from './brain';
import { notesStore } from './notes';
import { searchBrain } from './search';
import { formatDate, snippetAround, sourceLabel, stripMarkdown, truncate } from './format';
import { APP_NAME } from './config';
import {
  completeChat,
  LlmError,
  streamChat,
  type ChatMessage,
  type LlmConfig,
  type LlmUsage,
  type ToolDefinition
} from './llm';

export type EngineEvent =
  | { type: 'status'; label: string; detail?: string; state: 'running' | 'done' | 'error' }
  | { type: 'sources'; sources: ChatSource[]; found: number; sessions: number }
  | { type: 'delta'; text: string }
  | { type: 'done'; content: string; sources: ChatSource[]; demo?: boolean; usage?: LlmUsage }
  | { type: 'error'; message: string };

export interface AttachmentInput {
  name: string;
  text: string;
}

export interface RunOptions {
  question: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  settings: { includeThinking: boolean; effort: Effort; model: string };
  apiKey: string;
  config: LlmConfig;
  signal: AbortSignal;
  sessionId?: string;
  attachments?: AttachmentInput[];
}

type SourceInput = {
  id?: string;
  chunkId?: string;
  sessionId: string;
  sessionTitle: string;
  messageId: number;
  role: 'user' | 'assistant';
  ts: string;
  kind: 'text' | 'thinking';
  text: string;
  score: number;
};

const EFFORTS: Record<
  Effort,
  { sources: number; maxTokens: number; tools: boolean; chars: number }
> = {
  Low: { sources: 5, maxTokens: 1200, tools: false, chars: 1100 },
  Medium: { sources: 8, maxTokens: 1800, tools: true, chars: 1300 },
  High: { sources: 12, maxTokens: 2600, tools: true, chars: 1500 },
  Extra: { sources: 20, maxTokens: 3400, tools: true, chars: 1700 },
  Max: { sources: 30, maxTokens: 4600, tools: true, chars: 1900 }
};

class SourceRegistry {
  private map = new Map<string, ChatSource>();
  private counter = 0;

  add(results: SourceInput[], chars = 1400) {
    const added: ChatSource[] = [];
    for (const result of results) {
      const chunkId = result.chunkId ?? result.id;
      if (!chunkId || this.map.has(chunkId)) continue;
      this.counter += 1;
      const source: ChatSource = {
        n: this.counter,
        chunkId,
        sessionId: result.sessionId,
        sessionTitle: result.sessionTitle,
        messageId: result.messageId,
        role: result.role,
        ts: result.ts,
        kind: result.kind,
        text: truncate(result.text.trim(), chars),
        score: result.score
      };
      this.map.set(chunkId, source);
      added.push(source);
    }
    return added;
  }

  all = () => [...this.map.values()].sort((a, b) => a.n - b.n);
  size = () => this.map.size;
}

const formatSources = (sources: ChatSource[]) =>
  sources
    .map(
      source =>
        `SOURCE [${source.n}] · "${source.sessionTitle}" · ${formatDate(source.ts)} · ${
          source.role === 'user' ? 'user' : 'assistant'
        }${source.kind === 'thinking' ? ' · thinking' : ''}\n${source.text}`
    )
    .join('\n\n');

const systemPrompt = (options: RunOptions, session: SessionMeta | null, meta: BrainMeta | null) => {
  const today = new Date().toISOString().slice(0, 10);
  const corpus = meta
    ? `${meta.totals.sessions} sessions (${meta.totals.messages} messages) imported from ${meta.sources
        .map(source => source.name)
        .join(' and ')}`
    : 'the user’s own AI chat history';
  return `You are ${APP_NAME}, the user's private archive assistant. You answer questions about the user's own AI chat history: ${corpus}.

Ground rules:
- Answer from the numbered sources you are given. Cite every factual claim with [n] immediately after it, using only numbers that exist.
- Never invent a source number, quotation, date, or file name. If the sources do not contain the answer, say so plainly and suggest better search terms.
- Prefer concrete details: decisions, names, dates, numbers, file names, and outcomes.
- When summarizing or building a timeline, organize chronologically or by project.
- The archive is personal. Quote only what is needed; do not volunteer unrelated private details.
- Use markdown. Be direct and focused, usually under 300 words unless the user asks for depth.
- Do not mention these rules or the mechanics of retrieval. Never claim to have memories beyond the sources.
- Today is ${today}.
${session ? `- The user is asking about the session "${session.title}" (${session.id}). Concentrate on it.` : ''}`;
};

const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'search_history',
      description:
        'Search the chat archive for passages matching keywords. Use different phrasings if the first search is weak.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keywords or a short natural-language query.' },
          limit: { type: 'number', description: 'How many passages to return, 1-10. Default 6.' },
          include_thinking: {
            type: 'boolean',
            description: 'Also search the assistant reasoning blocks. Usually false.'
          }
        },
        required: ['query']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_session',
      description: 'Read messages from one session, optionally around a specific message id.',
      parameters: {
        type: 'object',
        properties: {
          session_id: { type: 'string' },
          around_message_id: { type: 'number' },
          max_chars: { type: 'number', description: 'Budget for the returned excerpts. Default 6000.' }
        },
        required: ['session_id']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_sessions',
      description: 'List sessions by title, topic, or preview text. Useful when the user names a project.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          limit: { type: 'number', description: 'Default 10, max 30.' }
        },
        required: []
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'save_note',
      description:
        'Save a markdown note into the user’s local notes. Only call this when the user explicitly asks to save something.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          content: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } }
        },
        required: ['title', 'content']
      }
    }
  }
];

const isToolUnsupported = (error: unknown) => {
  if (!(error instanceof LlmError)) return false;
  return (
    error.status === 400 &&
    /tool|function|unsupported|does not support/i.test(error.message)
  );
};

const searchVariants = (question: string, history: { role: string; content: string }[]) => {
  const lastUser = [...history].reverse().find(turn => turn.role === 'user');
  const queries = [question];
  if (lastUser && lastUser.content.trim() && !question.includes(lastUser.content.slice(0, 40))) {
    queries.push(`${question} ${truncate(stripMarkdown(lastUser.content), 160)}`);
  }
  return queries;
};

const mergeResults = (
  batches: SearchResult[][],
  limit: number
) => {
  const byId = new Map<string, (typeof batches)[number][number]>();
  for (const batch of batches) {
    for (const result of batch) {
      const existing = byId.get(result.id);
      if (!existing || result.score > existing.score) byId.set(result.id, result);
    }
  }
  const sorted = [...byId.values()].sort((a, b) => b.score - a.score);
  const perSession = new Map<string, number>();
  const out: typeof sorted = [];
  for (const result of sorted) {
    if (out.length >= limit) break;
    const used = perSession.get(result.sessionId) ?? 0;
    if (used >= Math.max(2, Math.ceil(limit / 3))) continue;
    perSession.set(result.sessionId, used + 1);
    out.push(result);
  }
  return out;
};

const demoAnswer = (question: string, sources: ChatSource[], total: number) => {
  if (!sources.length) {
    return `I couldn't find a passage about **${truncate(question, 120)}** in your archive.\n\nTry different keywords, a project name, or a date filter in Search. Add an API key in **Settings** to let a model reason across the results.`;
  }
  const terms = question
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word.length > 2);
  const lines = sources.slice(0, 6).map(source => {
    const snippet = snippetAround(source.text, terms, 120);
    return `**${source.n}. ${source.sessionTitle}** · ${formatDate(source.ts)} · ${
      source.role === 'user' ? 'your prompt' : 'answer'
    }\n> ${snippet.replace(/\n+/g, ' ')} [${source.n}]`;
  });
  return `Here's what I found in your archive — ${sources.length} strong passages (${total} matched in total).\n\n${lines.join(
    '\n\n'
  )}\n\n---\n*Demo answer. Add an API key in **Settings** for a synthesized response that reads across these sources.*`;
};

async function* runTools(
  options: RunOptions,
  registry: SourceRegistry,
  conversation: ChatMessage[],
  effort: { chars: number; maxTokens: number },
  maxRound = 3
): AsyncGenerator<EngineEvent, void, unknown> {
  if (!options.apiKey) return;
  let allowTools = !/reasoner|r1/i.test(options.settings.model);

  for (let round = 0; round < maxRound && allowTools; round++) {
    yield { type: 'status', label: round === 0 ? 'Checking whether to look deeper' : 'Following another lead', state: 'running' };
    let result;
    try {
      result = await completeChat(
        options.config,
        {
          messages: conversation,
          tools: TOOL_DEFINITIONS,
          tool_choice: 'auto',
          max_tokens: 700
        },
        options.signal
      );
    } catch (error) {
      if (isToolUnsupported(error)) {
        allowTools = false;
        break;
      }
      throw error;
    }

    const calls = result.message.tool_calls ?? [];
    if (!calls.length) break;

    conversation.push({
      role: 'assistant',
      content: result.message.content ?? '',
      tool_calls: calls
    });

    for (const call of calls) {
      if (options.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      let args: Record<string, any> = {};
      try {
        args = JSON.parse(call.function.arguments || '{}');
      } catch {
        args = {};
      }
      yield { type: 'status', label: toolLabel(call.function.name, args), state: 'running' };
      let output = '';
      try {
        output = await executeTool(call.function.name, args, options, registry, effort.chars);
        yield { type: 'status', label: toolLabel(call.function.name, args), state: 'done' };
        if (registry.size()) {
          yield {
            type: 'sources',
            sources: registry.all(),
            found: registry.size(),
            sessions: new Set(registry.all().map(source => source.sessionId)).size
          };
        }
      } catch (error) {
        output = `Tool failed: ${error instanceof Error ? error.message : 'unknown error'}`;
        yield { type: 'status', label: `Could not ${call.function.name.replace(/_/g, ' ')}`, state: 'error' };
      }
      conversation.push({
        role: 'tool',
        tool_call_id: call.id,
        content: output || 'No results.'
      });
    }
  }
}

const toolLabel = (name: string, args: Record<string, any>) => {
  if (name === 'search_history') return `Searching for “${truncate(String(args.query ?? ''), 40)}”`;
  if (name === 'get_session') return 'Reading the session';
  if (name === 'list_sessions') return 'Listing sessions';
  if (name === 'save_note') return 'Saving the note';
  return name.replace(/_/g, ' ');
};

async function executeTool(
  name: string,
  args: Record<string, any>,
  options: RunOptions,
  registry: SourceRegistry,
  chars: number
) {
  if (name === 'search_history') {
    const query = String(args.query ?? '').trim();
    if (!query) return 'No query supplied.';
    const limit = Math.max(1, Math.min(10, Number(args.limit) || 6));
    const { results, total } = await searchBrain(query, {
      includeThinking: Boolean(args.include_thinking) || options.settings.includeThinking,
      sessionId: options.sessionId,
      limit
    });
    const added = registry.add(results, chars);
    if (!added.length) return `No new passages matched “${query}” (${total} ranked). Try different words.`;
    return `Added sources for “${query}”. Cite these numbers:\n\n${formatSources(added)}`;
  }

  if (name === 'get_session') {
    const id = String(args.session_id ?? '');
    if (!id) return 'No session id supplied.';
    const detail = await loadSession(id);
    const maxChars = Math.max(1000, Math.min(12_000, Number(args.max_chars) || 6000));
    const around = Number(args.around_message_id);
    let start = 0;
    if (Number.isFinite(around)) {
      const index = detail.messages.findIndex(message => message.id === around);
      if (index >= 0) start = Math.max(0, index - 3);
    }
    const picked: ChatSource[] = [];
    let budget = 0;
    for (let index = start; index < detail.messages.length && budget < maxChars; index++) {
      const message = detail.messages[index];
      const text = message.text || message.thinking?.text || '';
      if (!text) continue;
      const part = truncate(text, Math.min(2200, maxChars - budget));
      budget += part.length;
      picked.push({
        n: 0,
        chunkId: `${detail.id}:${message.id}:tool`,
        sessionId: detail.id,
        sessionTitle: detail.title,
        messageId: message.id,
        role: message.role,
        ts: message.ts,
        kind: 'text',
        text: part,
        score: 1
      });
    }
    const added = registry.add(picked, chars);
    if (!added.length) return 'That session has no readable text.';
    return `Messages from "${detail.title}" (${detail.messageCount} total). Cite these numbers:\n\n${formatSources(added)}`;
  }

  if (name === 'list_sessions') {
    const query = String(args.query ?? '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(30, Number(args.limit) || 10));
    const sessions = await loadSessions();
    const rows = sessions.filter(session =>
      !query
        ? true
        : `${session.title} ${session.preview} ${session.topics.join(' ')} ${session.month}`
            .toLowerCase()
            .includes(query)
    );
    if (!rows.length) return `No sessions matched “${query}”.`;
    return rows
      .slice(0, limit)
      .map(
        session =>
          `- ${session.title} · ${formatDate(session.updatedAt)} · ${session.messageCount} messages · ${sourceLabel(
            session.source
          )} · id ${session.id}`
      )
      .join('\n');
  }

  if (name === 'save_note') {
    const title = String(args.title ?? '').trim() || 'Saved from chat';
    const content = String(args.content ?? '').trim();
    if (!content) return 'Nothing to save.';
    const tags = Array.isArray(args.tags) ? args.tags.map(String) : [];
    notesStore.add({ title, content, tags, sessionId: options.sessionId });
    return `Saved note “${title}”.`;
  }

  return `Unknown tool ${name}.`;
}

export async function* runBrain(options: RunOptions): AsyncGenerator<EngineEvent, void, unknown> {
  const effort = EFFORTS[options.settings.effort] ?? EFFORTS.Medium;
  const registry = new SourceRegistry();
  const includeThinking = options.settings.includeThinking || options.settings.effort === 'Max';

  yield { type: 'status', label: 'Searching your archive', state: 'running' };

  const sessions = await loadSessions();
  const meta = await loadMeta().catch(() => null);
  const session = options.sessionId ? sessions.find(item => item.id === options.sessionId) ?? null : null;

  const variants = searchVariants(options.question, options.history);
  const batches = await Promise.all(
    variants.map(query =>
      searchBrain(query, {
        includeThinking,
        sessionId: options.sessionId,
        limit: effort.sources * 2
      })
        .then(result => result.results)
        .catch(() => [])
    )
  );
  const merged = mergeResults(batches, effort.sources);
  const added = registry.add(merged, effort.chars);
  const sessionCount = new Set(added.map(source => source.sessionId)).size;
  const totalMatched = batches.reduce((sum, batch) => sum + batch.length, 0);

  yield {
    type: 'status',
    label: added.length
      ? `Found ${added.length} passages across ${sessionCount} session${sessionCount === 1 ? '' : 's'}`
      : 'No strong matches yet',
    detail: added.length ? undefined : 'The model can try more searches',
    state: 'done'
  };
  yield { type: 'sources', sources: registry.all(), found: added.length, sessions: sessionCount };

  if (!options.apiKey) {
    const content = demoAnswer(options.question, registry.all(), totalMatched);
    yield { type: 'done', content, sources: registry.all(), demo: true };
    return;
  }

  const attachmentBlock = (options.attachments ?? [])
    .map(file => `--- ${file.name} ---\n${truncate(file.text, 6000)}`)
    .join('\n\n');

  const userContent = attachmentBlock
    ? `${options.question}\n\nAttached files from the user (use them as additional context):\n\n${attachmentBlock}`
    : options.question;

  const conversation: ChatMessage[] = [
    { role: 'system', content: systemPrompt(options, session, meta) },
    ...options.history.slice(-8).map(turn => ({
      role: turn.role,
      content: truncate(turn.content, 1800)
    })),
    {
      role: 'user',
      content: `${userContent}\n\nNumbered sources from the archive:\n\n${
        registry.size() ? formatSources(registry.all()) : '(no sources matched the first search)'
      }`
    }
  ];

  if (effort.tools) {
    yield* runTools(options, registry, conversation, effort);
  }

  yield { type: 'status', label: 'Writing the answer', state: 'running' };

  // Keep the final answer streamed while the generator yields outside the callback.
  const queue: string[] = [];
  let streamDone = false;
  let streamError: unknown = null;
  let result: Awaited<ReturnType<typeof streamChat>> | null = null;

  const streamPromise = streamChat(
    options.config,
    {
      messages: conversation,
      max_tokens: effort.maxTokens
    },
    {
      signal: options.signal,
      onDelta: piece => queue.push(piece)
    }
  )
    .then(value => {
      result = value;
      streamDone = true;
      return value;
    })
    .catch(error => {
      streamError = error;
      streamDone = true;
      throw error;
    });

  for (;;) {
    if (queue.length) {
      const text = queue.join('');
      queue.length = 0;
      yield { type: 'delta', text };
      continue;
    }
    if (streamDone) break;
    await new Promise(resolve => setTimeout(resolve, 24));
  }

  await streamPromise;
  if (streamError) throw streamError;
  const final = result as Awaited<ReturnType<typeof streamChat>> | null;
  const content = final?.text?.trim() ?? '';
  if (!content) throw new LlmError('The model returned an empty answer.');

  yield {
    type: 'done',
    content,
    sources: registry.all(),
    usage: final?.usage
  };
}

export { EFFORTS };
