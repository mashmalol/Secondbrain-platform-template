/// <reference lib="webworker" />
/**
 * Search worker. Loads the retrieval corpus lazily, computes a document
 * frequency map once, then ranks chunks with a BM25-flavoured score.
 *
 * Running this off the main thread keeps typing smooth while 12k passages
 * are scanned per query.
 */
import type { Chunk, Role, SearchFilters, SearchResult } from '../types/brain';

type InMessage =
  | { type: 'init' }
  | { type: 'search'; id: number; query: string; filters?: SearchFilters }
  | { type: 'clear' };

type OutMessage =
  | { type: 'status'; status: 'loading' | 'ready' | 'error'; detail?: string; total?: number }
  | { type: 'progress'; done: number; total: number }
  | { type: 'results'; id: number; results: SearchResult[]; took: number; total: number }
  | { type: 'failure'; id: number; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const STOPWORDS = new Set(
  `a an the and or but if then else of to in on at by for with from as is are was were be been being
   do does did doing have has had having i you he she it we they me him her us them my your his its our their
   this that these those what which who whom whose when where why how
   can could should would may might must will shall about into over under again further once here there
   all any both each few more most other some such no nor not only own same so than too very just
   please tell show give find get got want need help explain summarize summary`
    .split(/\s+/)
    .filter(Boolean)
);

const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}'\u200c-]*/gu;

let chunks: Chunk[] = [];
let lowers: string[] = [];
let lengths: number[] = [];
let avgLength = 1;
let docFreq = new Map<string, number>();
let sessions = new Map<string, { title: string; updatedAt: string | null }>();
let loadPromise: Promise<void> | null = null;
let ready = false;

const post = (message: OutMessage) => ctx.postMessage(message);

const tokenize = (text: string): string[] => {
  const lower = text.toLowerCase();
  const words = lower.match(WORD_RE) ?? [];
  const out: string[] = [];
  for (const word of words) {
    if (word.length < 2 || word.length > 48) continue;
    if (STOPWORDS.has(word)) continue;
    out.push(word);
  }
  return out;
};

const load = (): Promise<void> => {
  if (!loadPromise) loadPromise = doLoad();
  return loadPromise;
};

const doLoad = async () => {
  post({ type: 'status', status: 'loading', detail: 'Loading passages' });
  try {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    const [chunkResponse, sessionResponse] = await Promise.all([
      fetch(`${base}/brain/chunks.json`),
      fetch(`${base}/brain/sessions.json`)
    ]);
    if (!chunkResponse.ok) throw new Error(`chunks.json (${chunkResponse.status})`);
    if (!sessionResponse.ok) throw new Error(`sessions.json (${sessionResponse.status})`);

    const sessionRows = (await sessionResponse.json()) as {
      id: string;
      title: string;
      updatedAt: string | null;
    }[];
    sessions = new Map(sessionRows.map(row => [row.id, { title: row.title, updatedAt: row.updatedAt }]));

    chunks = (await chunkResponse.json()) as Chunk[];
    lowers = new Array(chunks.length);
    lengths = new Array(chunks.length);
    docFreq = new Map();

    let totalLength = 0;
    for (let index = 0; index < chunks.length; index++) {
      const text = chunks[index].text;
      const lower = text.toLowerCase();
      lowers[index] = lower;
      lengths[index] = Math.max(1, Math.round(text.length / 5));
      totalLength += lengths[index];

      const seen = new Set<string>();
      for (const word of lower.match(WORD_RE) ?? []) {
        if (word.length < 2 || word.length > 48) continue;
        if (STOPWORDS.has(word)) continue;
        seen.add(word);
      }
      for (const word of seen) docFreq.set(word, (docFreq.get(word) ?? 0) + 1);

      if (index % 1000 === 0) post({ type: 'progress', done: index, total: chunks.length });
    }

    avgLength = totalLength / Math.max(1, chunks.length);
    ready = true;
    post({ type: 'status', status: 'ready', total: chunks.length, detail: 'Search ready' });
  } catch (error) {
    post({ type: 'status', status: 'error', detail: error instanceof Error ? error.message : 'Search failed to load' });
  }
};

interface ParsedQuery {
  terms: string[];
  phrases: string[];
  filters: SearchFilters;
}

const parseQuery = (raw: string, base: SearchFilters): ParsedQuery => {
  const phrases: string[] = [];
  let text = raw.replace(/"([^"]+)"/g, (_, phrase: string) => {
    const clean = phrase.trim().toLowerCase();
    if (clean) phrases.push(clean);
    return ' ';
  });

  const filters: SearchFilters = { ...base };
  text = text.replace(/\b(from|to|session|role):(\S+)/gi, (_, key: string, value: string) => {
    const clean = value.replace(/^["']|["']$/g, '');
    if (key.toLowerCase() === 'from') filters.from = clean;
    else if (key.toLowerCase() === 'to') filters.to = clean;
    else if (key.toLowerCase() === 'session') filters.sessionId = clean;
    else if (key.toLowerCase() === 'role') filters.role = clean as Role;
    return ' ';
  });

  const terms = [...new Set(tokenize(text))].slice(0, 14);
  return { terms, phrases, filters };
};

const countOccurrences = (haystack: string, needle: string, cap = 12) => {
  let count = 0;
  let at = haystack.indexOf(needle);
  while (at !== -1 && count < cap) {
    count += 1;
    at = haystack.indexOf(needle, at + needle.length);
  }
  return count;
};

const search = (id: number, raw: string, base: SearchFilters = {}) => {
  if (!ready) {
    post({ type: 'failure', id, message: 'Search index is still loading' });
    return;
  }
  const startedAt = performance.now();
  const { terms, phrases, filters } = parseQuery(raw, base);
  const limit = Math.max(1, Math.min(80, filters.limit ?? 20));
  const includeThinking = Boolean(filters.includeThinking);
  const role = filters.role && filters.role !== 'all' ? filters.role : null;
  const source = filters.source && filters.source !== 'all' ? filters.source : null;
  const from = filters.from ? `${filters.from}-01`.slice(0, 10) : null;
  const to = filters.to ? `${filters.to}-31` : null;

  if (!terms.length && !phrases.length) {
    post({ type: 'results', id, results: [], took: performance.now() - startedAt, total: 0 });
    return;
  }

  const total = chunks.length;
  const k1 = 1.35;
  const b = 0.72;
  const idfCache = new Map<string, number>();
  const idfOf = (term: string) => {
    const cached = idfCache.get(term);
    if (cached !== undefined) return cached;
    const df = docFreq.get(term) ?? 0;
    const value = Math.log(1 + (total - df + 0.5) / (df + 0.5));
    idfCache.set(term, value);
    return value;
  };

  const scored: { index: number; score: number; matches: string[] }[] = [];

  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    if (chunk.kind === 'thinking' && !includeThinking) continue;
    if (role && chunk.role !== role) continue;
    if (source && chunk.source !== source) continue;
    if (filters.sessionId && chunk.sessionId !== filters.sessionId) continue;
    if (from && chunk.ts.slice(0, 10) < from) continue;
    if (to && chunk.ts.slice(0, 10) > to) continue;

    const lower = lowers[index];
    const matches: string[] = [];
    let score = 0;

    for (const term of terms) {
      const tf = countOccurrences(lower, term);
      if (!tf) continue;
      matches.push(term);
      const norm = 1 - b + b * (lengths[index] / avgLength);
      score += idfOf(term) * ((tf * (k1 + 1)) / (tf + k1 * norm));
    }

    for (const phrase of phrases) {
      if (lower.includes(phrase)) {
        score += 2.2;
        matches.push(phrase);
      }
    }

    if (score <= 0) continue;

    const title = sessions.get(chunk.sessionId)?.title?.toLowerCase() ?? '';
    if (title) {
      for (const term of matches) {
        if (title.includes(term)) score += 0.55;
      }
    }
    if (chunk.role === 'user') score *= 1.04;

    scored.push({ index, score, matches: [...new Set(matches)] });
  }

  scored.sort((a, b2) => b2.score - a.score);

  const perMessage = new Map<string, number>();
  const results: SearchResult[] = [];
  for (const row of scored) {
    if (results.length >= limit) break;
    const chunk = chunks[row.index];
    const key = `${chunk.sessionId}:${chunk.messageId}`;
    const used = perMessage.get(key) ?? 0;
    if (used >= 2) continue;
    perMessage.set(key, used + 1);
    results.push({
      ...chunk,
      score: row.score,
      matches: row.matches,
      sessionTitle: sessions.get(chunk.sessionId)?.title ?? 'Untitled session'
    });
  }

  post({
    type: 'results',
    id,
    results,
    took: performance.now() - startedAt,
    total: scored.length
  });
};

ctx.onmessage = (event: MessageEvent<InMessage>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  if (message.type === 'init') {
    void load();
    return;
  }
  if (message.type === 'search') {
    if (ready) {
      search(message.id, message.query, message.filters);
      return;
    }
    void load().then(() => {
      if (ready) search(message.id, message.query, message.filters);
      else post({ type: 'failure', id: message.id, message: 'Search index could not be loaded' });
    });
    return;
  }
  if (message.type === 'clear') {
    chunks = [];
    lowers = [];
    lengths = [];
    docFreq = new Map();
    sessions = new Map();
    loadPromise = null;
    ready = false;
  }
};

export {};
