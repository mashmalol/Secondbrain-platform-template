#!/usr/bin/env node
/**
 * build-brain.mjs
 * Turns a DeepSeek and/or ChatGPT export into normalized static data for the
 * app. Export locations come from brain.config.json or BRAIN_* env vars; when
 * neither exists, the bundled data/sample archive is used. Raw export files are
 * only read, never modified.
 *
 * Outputs (all under public/brain):
 *   meta.json            aggregate stats, date range, top terms
 *   sessions.json        lightweight session list for navigation
 *   sessions/<id>.json   normalized messages + tool traces + attachments
 *   chunks.json          retrieval corpus (text + thinking chunks)
 *   files/<id>/<file>    copied attachments
 */
import { existsSync } from 'node:fs';
import { copyFile, mkdir, open, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

// Resolved in main() from brain.config.json (or BRAIN_* env vars). The bundled
// sample is used only when no real export is present, so a fresh clone runs.
let DEEPSEEK_DIR = path.join(ROOT, 'data', 'deepseek');
let CHATGPT_DIR = path.join(ROOT, 'data', 'chatgpt');
let OUT = path.join(ROOT, 'public', 'brain');
let usingSampleData = false;

const CHUNK_SIZE = 1400;
const MIN_TAIL = 240;
const MAX_TOOL_SNIPPET = 420;
const MAX_TOOL_RESULTS = 6;

const DEEPSEEK_SOURCE = 'deepseek';
const CHATGPT_SOURCE = 'chatgpt';
const SOURCE_NAMES = { deepseek: 'DeepSeek', chatgpt: 'ChatGPT' };

const resolveInside = value => path.resolve(ROOT, value);

/** Resolve export locations, falling back to the bundled sample. */
async function resolveDataDirs() {
  let config = {};
  try {
    config = JSON.parse(await readFile(path.join(ROOT, 'brain.config.json'), 'utf8'));
  } catch {
    config = {};
  }

  OUT = resolveInside(process.env.BRAIN_OUT || config.outDir || 'public/brain');
  DEEPSEEK_DIR = resolveInside(
    process.env.BRAIN_DEEPSEEK_DIR || config.deepseekDir || 'data/deepseek'
  );
  CHATGPT_DIR = resolveInside(process.env.BRAIN_CHATGPT_DIR || config.chatgptDir || 'data/chatgpt');

  const hasDeepseek =
    existsSync(path.join(DEEPSEEK_DIR, 'chat_session_index.json')) ||
    existsSync(path.join(DEEPSEEK_DIR, 'chat_sessions'));
  const chatgptNames = existsSync(CHATGPT_DIR)
    ? await readdir(CHATGPT_DIR).catch(() => [])
    : [];
  const hasChatgpt = chatgptNames.some(name => /^conversations-\d+\.json$/.test(name));

  if (hasDeepseek || hasChatgpt) {
    usingSampleData = false;
    return;
  }

  const sampleDeepseek = path.join(ROOT, 'data', 'sample', 'deepseek');
  const sampleChatgpt = path.join(ROOT, 'data', 'sample', 'chatgpt');
  if (existsSync(sampleDeepseek) || existsSync(sampleChatgpt)) {
    DEEPSEEK_DIR = sampleDeepseek;
    CHATGPT_DIR = sampleChatgpt;
    usingSampleData = true;
  }
}

/** Read the DeepSeek-style export: index, metadata and session files. */
async function readDeepseekExport() {
  let index = [];
  let manifest = null;
  let user = null;

  try {
    const parsed = JSON.parse(
      await readFile(path.join(DEEPSEEK_DIR, 'chat_session_index.json'), 'utf8')
    );
    if (Array.isArray(parsed)) index = parsed;
  } catch {
    // Index is optional; session files still make a valid export.
  }
  try {
    manifest = JSON.parse(await readFile(path.join(DEEPSEEK_DIR, 'manifest.json'), 'utf8'));
  } catch {
    manifest = null;
  }
  try {
    user = JSON.parse(await readFile(path.join(DEEPSEEK_DIR, 'user.json'), 'utf8'));
  } catch {
    user = null;
  }

  let files = [];
  try {
    files = (await readdir(path.join(DEEPSEEK_DIR, 'chat_sessions')))
      .filter(name => name.endsWith('.json'))
      .sort();
  } catch {
    files = [];
  }

  return { index, manifest, user, files, present: files.length > 0 };
}

/** Resolve an attachment path recorded by either export format. */
function resolveAttachmentPath(source) {
  if (path.isAbsolute(source)) return source;
  const candidates = [
    path.resolve(DEEPSEEK_DIR, source),
    path.resolve(DEEPSEEK_DIR, 'chat_sessions', source),
    path.resolve(ROOT, source)
  ];
  return candidates.find(candidate => existsSync(candidate)) ?? candidates[0];
}

const STOPWORDS = new Set(
  `a about above after again against all am an and any are aren't as at be because been before being below between both but by can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves
  also just like make made using use used get got want want want to need needs new now one two three first last next well really thing things something anything everything much many even still back way time will would can may might must able done doing going goes going
  file files code add added update updated create created new true false null undefined const let var function return import export default class from this that these those string number boolean array object async await
  react js java script python html css json api app data project page component components build run test tests error errors
  div span color background value document type button width height style state solid src img align strong font-size font-family padding margin border rgba rgb px em rem
  getelementbyid queryselector addeventlistener innerhtml classname tostring parseint parsefloat console log window body head href target blank
  float vec2 vec3 vec4 uniform varying attribute else int bool void struct impl self super pub fn mut typeof instanceof metadata trait
  https www com org net html htm json md txt
  please thanks thank hi hello ok okay yes yeah`
    .split(/\s+/)
    .filter(Boolean)
);

const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}'-]{1,}/gu;
const clean = value => (typeof value === 'string' ? value.replace(/\r\n/g, '\n') : '');
const oneLine = value => clean(value).replace(/\s+/g, ' ').trim();
const trimTo = (value, max) => (value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value);

function termsOf(text) {
  const counts = new Map();
  const prose = stripCode(text).toLowerCase();
  for (const match of prose.matchAll(WORD_RE)) {
    const word = match[0];
    if (word.length < 3 || word.length > 32) continue;
    if (STOPWORDS.has(word)) continue;
    if (/^[0-9a-f]{8,}$/.test(word)) continue;
    if (/^https?$|^www$/.test(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return counts;
}

/** Remove code fences, inline code, URLs and HTML tags before topic extraction. */
function stripCode(text) {
  return clean(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]+`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/[#*_>|~]+/g, ' ');
}

function topTerms(counts, limit = 8, minCount = 1) {
  return [...counts.entries()]
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term]) => term);
}

/** Split markdown into blocks, never splitting inside a fenced code block. */
function blocksOf(text) {
  const lines = text.split('\n');
  const blocks = [];
  let current = [];
  let fence = false;
  let fenceMark = '';

  const flush = () => {
    const block = current.join('\n').trim();
    if (block) blocks.push(block);
    current = [];
  };

  for (const line of lines) {
    const match = /^\s*(```+|~~~+)/.exec(line);
    if (match) {
      if (!fence) {
        fence = true;
        fenceMark = match[1];
      } else if (match[1][0] === fenceMark[0] && match[1].length >= fenceMark.length) {
        fence = false;
      }
      current.push(line);
      continue;
    }
    if (!fence && line.trim() === '') {
      flush();
      continue;
    }
    current.push(line);
  }
  flush();
  return blocks;
}

function hardSplit(block, max) {
  const pieces = [];
  let rest = block;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(' ', max);
    if (cut < max * 0.5) cut = max;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

function chunkText(text, max = CHUNK_SIZE) {
  const blocks = blocksOf(clean(text));
  const chunks = [];
  let buffer = '';

  const push = () => {
    const value = buffer.trim();
    if (value) chunks.push(value);
    buffer = '';
  };

  for (const block of blocks) {
    const parts = block.length > max ? hardSplit(block, max) : [block];
    for (const part of parts) {
      if (!buffer) {
        buffer = part;
      } else if (buffer.length + part.length + 2 <= max) {
        buffer += `\n\n${part}`;
      } else {
        push();
        buffer = part;
      }
      if (buffer.length >= max) push();
    }
  }
  push();

  // Merge a tiny tail into the previous chunk so we do not emit crumbs.
  if (chunks.length > 1 && chunks[chunks.length - 1].length < MIN_TAIL) {
    const tail = chunks.pop();
    chunks[chunks.length - 1] = `${chunks[chunks.length - 1]}\n\n${tail}`;
  }
  return chunks;
}

function normalizeMessage(message) {
  const fragments = Array.isArray(message.fragments) ? message.fragments : [];
  const textParts = [];
  const thinkingParts = [];
  const tools = [];
  const files = [];
  const notices = [];
  let thinkingSeconds = 0;

  for (const fragment of fragments) {
    const content = clean(fragment.content);
    switch (fragment.type) {
      case 'REQUEST':
      case 'RESPONSE':
      case 'TEMPLATE_RESPONSE':
        if (content) textParts.push(content);
        break;
      case 'THINK':
        if (content) thinkingParts.push(content);
        if (Number.isFinite(fragment.elapsed_secs)) thinkingSeconds += fragment.elapsed_secs;
        break;
      case 'CONTENT_RISK':
        if (content && !notices.includes(content)) notices.push(content);
        break;
      case 'FILE':
        for (const file of fragment.files ?? []) {
          files.push({
            id: file.id,
            name: file.file_name,
            size: file.file_size ?? null,
            isImage: Boolean(file.is_image),
            width: file.width ?? null,
            height: file.height ?? null,
            source: file.export_path ?? null,
            url: null
          });
        }
        break;
      case 'TOOL_SEARCH':
        tools.push({
          kind: 'search',
          status: fragment.status ?? null,
          queries: (fragment.queries ?? []).map(oneLine).filter(Boolean).slice(0, 8),
          results: (fragment.results ?? []).slice(0, MAX_TOOL_RESULTS).map(result => ({
            title: oneLine(result.title),
            url: result.url ?? null,
            site: oneLine(result.site_name ?? ''),
            snippet: trimTo(oneLine(result.snippet), MAX_TOOL_SNIPPET)
          }))
        });
        break;
      case 'TOOL_OPEN':
        tools.push({
          kind: 'open',
          status: fragment.status ?? null,
          title: oneLine(fragment.title),
          url: fragment.url ?? null,
          site: oneLine(fragment.site_name ?? ''),
          snippet: trimTo(oneLine(fragment.snippet), MAX_TOOL_SNIPPET)
        });
        break;
      case 'TOOL_FIND':
        tools.push({
          kind: 'find',
          status: fragment.status ?? null,
          pattern: oneLine(fragment.pattern)
        });
        break;
      case 'READ_LINK': {
        const results = (fragment.results ?? []).slice(0, MAX_TOOL_RESULTS).map(result => ({
          title: oneLine(result.title),
          url: result.url ?? null
        }));
        if (results.length) tools.push({ kind: 'read_link', results });
        break;
      }
      case 'PARTIAL_FILE_READ':
        tools.push({ kind: 'partial_read', ratio: fragment.ratio ?? null });
        break;
      default:
        // Unknown fragment types are intentionally ignored; reported by the build.
        break;
    }
  }

  return {
    message: {
      id: message.id,
      parentId: message.parent_id ?? null,
      role: String(message.role).toLowerCase() === 'assistant' ? 'assistant' : 'user',
      ts: message.inserted_at,
      status: message.status ?? null,
      tokens: message.accumulated_token_usage ?? 0,
      text: textParts.join('\n\n').trim(),
      thinking: thinkingParts.length
        ? { text: thinkingParts.join('\n\n').trim(), seconds: Math.round(thinkingSeconds) }
        : null,
      tools,
      files,
      notices
    },
    fragmentTypes: fragments.map(fragment => fragment.type)
  };
}

/* ------------------------------------------------------------------ *
 * ChatGPT export ("data/chatgpt")
 * ------------------------------------------------------------------ */

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'heic']);

const EXT_BY_MAGIC = [
  ['89504e470d0a1a0a', 'png'],
  ['ffd8ff', 'jpg'],
  ['474946383761', 'gif'],
  ['474946383961', 'gif'],
  ['25504446', 'pdf'],
  ['504b0304', 'zip'],
  ['424d', 'bmp'],
  ['1a45dfa3', 'webm'],
  ['00000018', 'mp4'],
  ['00000020', 'mp4'],
  ['494433', 'mp3']
];

function epochToIso(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return new Date(value * 1000).toISOString();
  if (typeof value === 'string' && value.trim()) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return null;
}

/** Read the first bytes of a .dat payload so it gets a usable extension. */
async function sniffExtension(filePath) {
  let handle = null;
  try {
    handle = await open(filePath, 'r');
    const buffer = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buffer, 0, 16, 0);
    const head = buffer.subarray(0, bytesRead);
    const hex = head.toString('hex');
    if (hex.startsWith('52494646')) {
      const form = head.subarray(8, 12).toString('ascii');
      if (form === 'WEBP') return 'webp';
      if (form === 'WAVE') return 'wav';
      if (form === 'AVI ') return 'avi';
      return 'riff';
    }
    for (const [prefix, ext] of EXT_BY_MAGIC) {
      if (hex.startsWith(prefix)) return ext;
    }
    if (head.toString('utf8').trimStart().startsWith('<svg')) return 'svg';
    return 'bin';
  } catch {
    return 'bin';
  } finally {
    if (handle) await handle.close();
  }
}

/** Load every conversations-*.json shard plus the library file index. */
async function readChatgptExport() {
  const library = new Map();
  try {
    const rows = JSON.parse(await readFile(path.join(CHATGPT_DIR, 'library_files.json'), 'utf8'));
    for (const row of Array.isArray(rows) ? rows : []) {
      if (row?.file_id) library.set(row.file_id, row);
    }
  } catch {
    // No library index: attachment names fall back to ids.
  }

  let names = [];
  try {
    names = (await readdir(CHATGPT_DIR)).filter(name => /^conversations-\d+\.json$/.test(name)).sort();
  } catch {
    return { conversations: [], library, present: false, shards: 0 };
  }

  const conversations = [];
  for (const name of names) {
    try {
      const rows = JSON.parse(await readFile(path.join(CHATGPT_DIR, name), 'utf8'));
      if (Array.isArray(rows)) conversations.push(...rows);
    } catch {
      // A malformed shard is skipped; the console report flags the shortfall.
    }
  }
  return { conversations, library, present: true, shards: names.length };
}

/** Resolve one ChatGPT attachment (metadata entry or image asset pointer). */
async function chatGptAttachment(entry, library) {
  const id = String(entry.id ?? '');
  if (!id) return null;

  const localPath = path.join(CHATGPT_DIR, `${id}.dat`);
  let info = null;
  try {
    const stats = await stat(localPath);
    if (stats.isFile()) info = stats;
  } catch {
    info = null;
  }

  const libraryRow = library.get(id) ?? null;
  const ext = info ? await sniffExtension(localPath) : libraryRow?.file_extension || 'bin';
  const provided = oneLine(entry.name ?? '');
  const base = (provided && provided !== id ? provided : oneLine(libraryRow?.file_name ?? '') || id) || id;
  const name = /\.[a-z0-9]{1,5}$/i.test(base) ? base : `${base}.${ext}`;
  const mime = entry.mime ?? libraryRow?.mime_type ?? null;

  return {
    id,
    name,
    size: info?.size ?? entry.size ?? libraryRow?.file_size_bytes ?? null,
    isImage: mime ? mime.startsWith('image/') : IMAGE_EXTENSIONS.has(ext),
    width: entry.width ?? null,
    height: entry.height ?? null,
    source: info ? localPath : null,
    url: null,
    copyName: name,
    missing: !info
  };
}

/** Web sources the answer cited, stored as a single search trace. */
function chatGptTools(metadata) {
  const groups = metadata?.search_result_groups;
  if (!Array.isArray(groups) || !groups.length) return [];
  const results = [];
  for (const group of groups) {
    for (const entry of group?.entries ?? []) {
      results.push({
        title: oneLine(entry.title),
        url: entry.url ?? null,
        site: oneLine(group.attribution ?? entry.attribution ?? group.domain ?? ''),
        snippet: trimTo(oneLine(entry.snippet), MAX_TOOL_SNIPPET)
      });
      if (results.length >= MAX_TOOL_RESULTS) break;
    }
    if (results.length >= MAX_TOOL_RESULTS) break;
  }
  return results.length ? [{ kind: 'search', status: 'finished', queries: [], results }] : [];
}

/** Walk current_node → root so abandoned branches stay out of the archive. */
function chatGptPath(conversation) {
  const nodes = [];
  const seen = new Set();
  let id = conversation?.current_node;
  while (id && conversation.mapping?.[id] && !seen.has(id)) {
    seen.add(id);
    const node = conversation.mapping[id];
    if (node.message) nodes.push(node.message);
    id = node.parent;
  }
  return nodes.reverse();
}

async function buildChatGptSession(conversation, library) {
  const nodes = chatGptPath(conversation);
  const messages = [];
  const models = new Map();
  let pendingThinking = [];

  for (const node of nodes) {
    const role = node?.author?.role;
    if (role !== 'user' && role !== 'assistant') continue;
    const content = node.content ?? {};
    const contentType = content.content_type;

    // Reasoning lives in its own nodes, just before the answer it belongs to.
    if (contentType === 'thoughts' || contentType === 'reasoning_recap') {
      const text =
        contentType === 'thoughts'
          ? (content.thoughts ?? [])
              .map(thought => clean(thought?.content || thought?.summary || '').trim())
              .filter(Boolean)
              .join('\n\n')
          : clean(content.content ?? '').trim();
      if (text) pendingThinking.push(text);
      continue;
    }

    if (role === 'user') pendingThinking = [];

    const texts = [];
    const files = [];
    const seenFiles = new Set();
    const addFile = async entry => {
      const file = await chatGptAttachment(entry, library);
      if (!file || seenFiles.has(file.id)) return;
      seenFiles.add(file.id);
      files.push(file);
    };

    if (contentType === 'audio_transcription') {
      const text = clean(content.text ?? '').trim();
      if (text) texts.push(text);
    }

    for (const part of Array.isArray(content.parts) ? content.parts : []) {
      if (typeof part === 'string') {
        const text = clean(part).trim();
        if (text) texts.push(text);
        continue;
      }
      if (!part || typeof part !== 'object' || part.content_type !== 'image_asset_pointer') continue;
      const pointer = String(part.asset_pointer ?? '');
      const fileId = pointer.split('//').pop();
      if (!fileId || pointer.startsWith('sediment://')) continue;
      await addFile({
        id: fileId,
        width: part.width ?? null,
        height: part.height ?? null,
        size: part.size_bytes ?? null
      });
    }

    for (const entry of node.metadata?.attachments ?? []) {
      await addFile({
        id: entry.id,
        name: entry.name,
        size: entry.size ?? null,
        width: entry.width ?? null,
        height: entry.height ?? null,
        mime: entry.mime_type ?? null
      });
    }

    const text = texts.join('\n\n').trim();
    const tools = chatGptTools(node.metadata);
    const thinking =
      role === 'assistant' && pendingThinking.length
        ? { text: pendingThinking.join('\n\n'), seconds: 0 }
        : null;
    if (role === 'assistant' && pendingThinking.length) pendingThinking = [];

    if (!text && !files.length && !tools.length && !thinking) continue;

    const model = node.metadata?.model_slug ?? node.metadata?.resolved_model_slug ?? null;
    if (role === 'assistant' && model) models.set(model, (models.get(model) ?? 0) + 1);

    messages.push({
      id: messages.length + 1,
      parentId: messages.length ? messages[messages.length - 1].id : null,
      role,
      ts: epochToIso(node.create_time) ?? epochToIso(conversation.create_time) ?? new Date(0).toISOString(),
      status: null,
      tokens: 0,
      text,
      thinking,
      tools,
      files,
      notices: [],
      model
    });
  }

  if (!messages.length) return null;

  const createdAt = epochToIso(conversation.create_time) ?? messages[0].ts;
  const updatedAt = epochToIso(conversation.update_time) ?? messages[messages.length - 1].ts;
  const model = [...models.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const conversationId = conversation.conversation_id ?? conversation.id;

  return {
    id: `gpt-${conversationId}`,
    source: CHATGPT_SOURCE,
    title: oneLine(conversation.title) || 'Untitled session',
    pinned: Boolean(conversation.is_starred),
    model,
    createdAt,
    updatedAt,
    messages
  };
}

/* ------------------------------------------------------------------ *
 * Constellation: chat-to-chat topic graph + deterministic layout
 * ------------------------------------------------------------------ */

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Cosine similarity over tf-idf term vectors, a degree-capped edge list, and a
 * small force-directed layout. Deterministic so the map is stable between builds.
 */
function buildConstellation(sessions, vectors) {
  const count = sessions.length;
  if (!count) {
    return { generatedAt: new Date().toISOString(), nodes: [], links: [], crossProvider: 0 };
  }
  const docFreq = new Map();
  for (const vector of vectors.values()) {
    for (const term of vector.keys()) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
  }
  const idf = term => Math.log(1 + count / (1 + (docFreq.get(term) ?? 1)));

  const rows = sessions.map(session => {
    const vector = vectors.get(session.id) ?? new Map();
    const weighted = new Map();
    let norm = 0;
    for (const [term, frequency] of vector) {
      const weight = (1 + Math.log(frequency)) * idf(term);
      if (weight <= 0) continue;
      weighted.set(term, weight);
      norm += weight * weight;
    }
    return { vector: weighted, norm: Math.sqrt(norm) || 1 };
  });

  const candidates = [];
  const best = new Array(count).fill(null);
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      const a = rows[i];
      const b = rows[j];
      const [small, large] = a.vector.size <= b.vector.size ? [a, b] : [b, a];
      let dot = 0;
      for (const [term, weight] of small.vector) {
        const other = large.vector.get(term);
        if (other) dot += weight * other;
      }
      if (!dot) continue;
      const similarity = dot / (a.norm * b.norm);
      if (similarity >= 0.05) candidates.push({ i, j, similarity });
      if (!best[i] || similarity > best[i].similarity) best[i] = { other: j, similarity };
      if (!best[j] || similarity > best[j].similarity) best[j] = { other: i, similarity };
    }
  }
  candidates.sort((a, b) => b.similarity - a.similarity);

  const degree = new Array(count).fill(0);
  const links = [];
  const maxDegree = 5;
  const linkCap = Math.min(2200, Math.round(count * 4.5));
  for (const candidate of candidates) {
    if (links.length >= linkCap) break;
    if (degree[candidate.i] >= maxDegree || degree[candidate.j] >= maxDegree) continue;
    links.push(candidate);
    degree[candidate.i] += 1;
    degree[candidate.j] += 1;
  }

  // Every node gets at least one neighbour so nothing floats unconnected.
  const seen = new Set(links.map(link => `${Math.min(link.i, link.j)}-${Math.max(link.i, link.j)}`));
  for (let i = 0; i < count; i++) {
    if (degree[i] || !best[i]) continue;
    const j = best[i].other;
    const key = `${Math.min(i, j)}-${Math.max(i, j)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ i, j, similarity: best[i].similarity });
    degree[i] += 1;
    degree[j] += 1;
  }

  // Layout
  const random = mulberry32(0x5eed);
  const pos = new Float64Array(count * 2);
  const vel = new Float64Array(count * 2);
  for (let i = 0; i < count; i++) {
    const angle = i * 2.399963229728653;
    const radius = Math.sqrt((i + 0.5) / count) * 0.5;
    pos[i * 2] = Math.cos(angle) * radius + (random() - 0.5) * 0.004;
    pos[i * 2 + 1] = Math.sin(angle) * radius + (random() - 0.5) * 0.004;
  }

  let temperature = 0.05;
  for (let iteration = 0; iteration < 420; iteration++) {
    for (let i = 0; i < count; i++) {
      const ix = pos[i * 2];
      const iy = pos[i * 2 + 1];
      for (let j = i + 1; j < count; j++) {
        let dx = pos[j * 2] - ix;
        let dy = pos[j * 2 + 1] - iy;
        let distance2 = dx * dx + dy * dy;
        if (distance2 > 0.22) continue;
        if (distance2 < 1e-7) {
          dx = (random() - 0.5) * 0.002;
          dy = (random() - 0.5) * 0.002;
          distance2 = dx * dx + dy * dy;
        }
        const force = 0.000030 / distance2;
        const distance = Math.sqrt(distance2);
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;
        vel[i * 2] -= fx;
        vel[i * 2 + 1] -= fy;
        vel[j * 2] += fx;
        vel[j * 2 + 1] += fy;
      }
    }

    for (const link of links) {
      const dx = pos[link.j * 2] - pos[link.i * 2];
      const dy = pos[link.j * 2 + 1] - pos[link.i * 2 + 1];
      const distance = Math.hypot(dx, dy) || 1e-6;
      const rest = 0.034 + (1 - link.similarity) * 0.13;
      const force = (distance - rest) * 0.15 * (0.4 + link.similarity);
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      vel[link.i * 2] += fx;
      vel[link.i * 2 + 1] += fy;
      vel[link.j * 2] -= fx;
      vel[link.j * 2 + 1] -= fy;
    }

    for (let i = 0; i < count; i++) {
      let vx = (vel[i * 2] - pos[i * 2] * 0.0024) * 0.84;
      let vy = (vel[i * 2 + 1] - pos[i * 2 + 1] * 0.0024) * 0.84;
      const speed = Math.hypot(vx, vy);
      if (speed > temperature) {
        vx = (vx / speed) * temperature;
        vy = (vy / speed) * temperature;
      }
      vel[i * 2] = vx;
      vel[i * 2 + 1] = vy;
      pos[i * 2] += vx;
      pos[i * 2 + 1] += vy;
    }
    temperature *= 0.9965;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    minX = Math.min(minX, pos[i * 2]);
    maxX = Math.max(maxX, pos[i * 2]);
    minY = Math.min(minY, pos[i * 2 + 1]);
    maxY = Math.max(maxY, pos[i * 2 + 1]);
  }
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const round = value => Math.round(value * 10000) / 10000;

  const nx = new Float64Array(count);
  const ny = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    nx[i] = (pos[i * 2] - minX) / spanX;
    ny[i] = (pos[i * 2 + 1] - minY) / spanY;
  }

  // A force layout crowds the middle, which hides the lines between chats. A
  // gentle radial expansion opens the centre while keeping the organic shape,
  // then a short repulsion-only pass pulls apart the tightest knots. Both steps
  // are deterministic; the map is refitted to the unit square afterwards.
  const gamma = 0.78;
  for (let i = 0; i < count; i++) {
    const dx = nx[i] - 0.5;
    const dy = ny[i] - 0.5;
    const radius = Math.hypot(dx, dy) || 1e-6;
    const scale = Math.pow(radius, gamma) / radius;
    nx[i] = 0.5 + dx * scale;
    ny[i] = 0.5 + dy * scale;
  }

  const minGap = 0.045;
  for (let pass = 0; pass < 60; pass++) {
    const pushX = new Float64Array(count);
    const pushY = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const dx = nx[j] - nx[i];
        const dy = ny[j] - ny[i];
        const distance = Math.hypot(dx, dy);
        if (distance >= minGap || distance < 1e-9) continue;
        const force = ((minGap - distance) / minGap) * 0.32;
        const ux = (dx / distance) * force;
        const uy = (dy / distance) * force;
        pushX[i] -= ux;
        pushY[i] -= uy;
        pushX[j] += ux;
        pushY[j] += uy;
      }
    }
    for (let i = 0; i < count; i++) {
      const push = Math.hypot(pushX[i], pushY[i]);
      const limit = push > 0.0035 ? 0.0035 / push : 1;
      nx[i] += pushX[i] * limit;
      ny[i] += pushY[i] * limit;
    }
  }

  const fitX = Math.max(...nx) - Math.min(...nx) || 1;
  const fitY = Math.max(...ny) - Math.min(...ny) || 1;
  const offsetX = Math.min(...nx);
  const offsetY = Math.min(...ny);

  const nodes = sessions.map((session, i) => ({
    id: session.id,
    x: round((nx[i] - offsetX) / fitX),
    y: round((ny[i] - offsetY) / fitY),
    degree: degree[i]
  }));
  const rowsById = new Map(sessions.map(session => [session.id, session]));
  const crossProvider = links.filter(
    link =>
      rowsById.get(sessions[link.i].id)?.source !== rowsById.get(sessions[link.j].id)?.source
  ).length;

  return {
    generatedAt: new Date().toISOString(),
    nodes,
    links: links.map(link => ({
      a: sessions[link.i].id,
      b: sessions[link.j].id,
      w: Math.round(link.similarity * 10000) / 10000
    })),
    crossProvider
  };
}

async function main() {
  const started = Date.now();
  await resolveDataDirs();

  const deepseek = await readDeepseekExport();
  const manifest = deepseek.manifest;
  const index = deepseek.index;
  const user = deepseek.user;
  let profile = null;
  try {
    profile = user?.oauth_profiles?.[0]?.profile_json
      ? JSON.parse(user.oauth_profiles[0].profile_json)
      : null;
  } catch {
    profile = null;
  }

  const files = deepseek.files;
  const byId = new Map(index.map(entry => [entry.id, entry]));

  await rm(OUT, { recursive: true, force: true });
  await mkdir(path.join(OUT, 'sessions'), { recursive: true });
  await mkdir(path.join(OUT, 'files'), { recursive: true });

  const sessions = [];
  const chunks = [];
  const unknownFragments = new Map();
  const attachments = { copied: 0, missing: 0, documents: 0 };
  const monthActivity = new Map();
  const globalTerms = new Map();
  const globalDocFreq = new Map();
  const perSource = new Map();
  const termVectors = new Map();
  let messageCount = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let thinkingBlocks = 0;
  let toolCount = 0;
  let textChars = 0;
  let thinkingChars = 0;
  let mediaBytes = 0;

  const sourceStats = source => {
    const id = source ?? DEEPSEEK_SOURCE;
    if (!perSource.has(id)) {
      perSource.set(id, {
        id,
        name: SOURCE_NAMES[id] ?? id,
        sessions: 0,
        messages: 0,
        chunks: 0,
        thinkingBlocks: 0,
        toolTraces: 0,
        attachments: 0,
        textChars: 0,
        thinkingChars: 0,
        from: null,
        to: null
      });
    }
    return perSource.get(id);
  };

  const chatgpt = await readChatgptExport();

  async function addSession(session) {
    const { id, source, title, pinned, createdAt, updatedAt, model, messages } = session;
    const stats = sourceStats(source);
    stats.sessions += 1;
    if (createdAt && (!stats.from || createdAt < stats.from)) stats.from = createdAt;
    if (updatedAt && (!stats.to || updatedAt > stats.to)) stats.to = updatedAt;

    for (const message of messages) {
      messageCount += 1;
      if (message.role === 'user') userMessages += 1;
      else assistantMessages += 1;
      if (message.thinking) thinkingBlocks += 1;
      toolCount += message.tools.length;
      textChars += message.text.length;
      thinkingChars += message.thinking?.text.length ?? 0;

      stats.messages += 1;
      if (message.thinking) stats.thinkingBlocks += 1;
      stats.toolTraces += message.tools.length;
      stats.textChars += message.text.length;
      stats.thinkingChars += message.thinking?.text.length ?? 0;
    }

    // Copy attachments referenced by this session.
    for (const message of messages) {
      for (const fileEntry of message.files) {
        if (!fileEntry.source) {
          if (fileEntry.missing) attachments.missing += 1;
          else attachments.documents += 1;
          delete fileEntry.missing;
          delete fileEntry.copyName;
          continue;
        }
        const sourcePath = resolveAttachmentPath(fileEntry.source);
        const originalName = fileEntry.copyName ?? path.basename(fileEntry.source);
        const destinationDir = path.join(OUT, 'files', id);
        const destinationPath = path.join(destinationDir, originalName);
        try {
          const info = await stat(sourcePath);
          if (!info.isFile()) throw new Error('not a file');
          await mkdir(destinationDir, { recursive: true });
          await copyFile(sourcePath, destinationPath);
          mediaBytes += info.size;
          attachments.copied += 1;
          stats.attachments += 1;
          const encodedName = encodeURIComponent(originalName).replace(/%2F/gi, '/');
          fileEntry.url = `/brain/files/${id}/${encodedName}`;
        } catch {
          attachments.missing += 1;
          fileEntry.url = null;
        }
        delete fileEntry.copyName;
        delete fileEntry.missing;
      }
    }

    const userProse = messages
      .filter(message => message.role === 'user')
      .map(message => message.text)
      .join('\n');
    const sessionTerms = termsOf(userProse);
    for (const [term, count] of sessionTerms) {
      globalTerms.set(term, (globalTerms.get(term) ?? 0) + count);
      globalDocFreq.set(term, (globalDocFreq.get(term) ?? 0) + 1);
    }

    const vectorTerms = termsOf(`${title}\n${userProse}`);
    for (const [term, count] of sessionTerms) {
      vectorTerms.set(term, (vectorTerms.get(term) ?? 0) + count);
    }
    termVectors.set(id, vectorTerms);

    // Chunk for retrieval: body text and thinking separately.
    let sessionChunks = 0;
    for (const message of messages) {
      for (const [kind, kindText] of [
        ['text', message.text],
        ['thinking', message.thinking?.text ?? '']
      ]) {
        if (!kindText) continue;
        const parts = chunkText(kindText);
        parts.forEach((part, index) => {
          chunks.push({
            id: `${id}:${message.id}:${kind}:${index}`,
            sessionId: id,
            source: source ?? DEEPSEEK_SOURCE,
            messageId: message.id,
            role: message.role,
            ts: message.ts,
            kind,
            text: part
          });
          sessionChunks += 1;
        });
      }
    }
    stats.chunks += sessionChunks;

    const firstUser = messages.find(message => message.role === 'user' && message.text.trim());
    const month = (updatedAt ?? createdAt ?? '').slice(0, 7);
    const charCount = messages.reduce((sum, message) => sum + message.text.length, 0);
    const last = messages[messages.length - 1];
    const tokens = last?.tokens || Math.round(charCount / 4);

    const row = {
      id,
      source: source ?? DEEPSEEK_SOURCE,
      title,
      pinned: Boolean(pinned),
      messageCount: messages.length,
      createdAt,
      updatedAt,
      month,
      preview: trimTo(oneLine(firstUser?.text ?? '').replace(/```[\s\S]*?```/g, ' '), 180),
      topics: topTerms(sessionTerms, 6, 2),
      tokens,
      model: model ?? null,
      hasThinking: messages.some(message => message.thinking),
      hasMedia: messages.some(message => message.files.some(item => item.url)),
      attachmentCount: messages.reduce((sum, message) => sum + message.files.length, 0),
      charCount
    };
    sessions.push(row);

    const activity = monthActivity.get(month) ?? { month, sessions: 0, messages: 0 };
    activity.sessions += 1;
    activity.messages += messages.length;
    monthActivity.set(month, activity);

    await writeFile(
      path.join(OUT, 'sessions', `${id}.json`),
      JSON.stringify({
        id,
        source: row.source,
        title,
        pinned: row.pinned,
        createdAt,
        updatedAt,
        messageCount: messages.length,
        topics: row.topics,
        model: row.model,
        messages
      })
    );
  }

  // ---------- DeepSeek export ----------
  for (const file of files) {
    const raw = JSON.parse(
      await readFile(path.join(DEEPSEEK_DIR, 'chat_sessions', file), 'utf8')
    );
    const meta = byId.get(raw.id) ?? {};
    const messages = [];

    for (const message of raw.messages ?? []) {
      const { message: normalized, fragmentTypes } = normalizeMessage(message);
      messages.push(normalized);
      for (const type of fragmentTypes) {
        if (
          ![
            'REQUEST',
            'RESPONSE',
            'THINK',
            'TEMPLATE_RESPONSE',
            'CONTENT_RISK',
            'FILE',
            'TOOL_SEARCH',
            'TOOL_OPEN',
            'TOOL_FIND',
            'READ_LINK',
            'PARTIAL_FILE_READ'
          ].includes(type)
        ) {
          unknownFragments.set(type, (unknownFragments.get(type) ?? 0) + 1);
        }
      }
    }

    await addSession({
      id: raw.id,
      source: DEEPSEEK_SOURCE,
      title: oneLine(raw.title) || 'Untitled session',
      pinned: raw.pinned,
      model: null,
      createdAt: raw.inserted_at ?? meta.inserted_at ?? null,
      updatedAt: raw.updated_at ?? meta.updated_at ?? null,
      messages
    });
  }

  // ---------- ChatGPT export ----------
  for (const conversation of chatgpt.conversations) {
    const session = await buildChatGptSession(conversation, chatgpt.library);
    if (!session) continue;
    await addSession(session);
  }

  sessions.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const dates = sessions.map(session => session.createdAt).filter(Boolean).sort();
  const years = new Map();
  for (const session of sessions) {
    const year = (session.createdAt ?? '').slice(0, 4) || 'unknown';
    const entry = years.get(year) ?? { year, sessions: 0, messages: 0 };
    entry.sessions += 1;
    entry.messages += session.messageCount;
    years.set(year, entry);
  }

  const indexedCount = index.reduce((sum, entry) => sum + (entry.message_count ?? 0), 0);
  const constellation = buildConstellation(sessions, termVectors);
  await writeFile(path.join(OUT, 'constellation.json'), JSON.stringify(constellation));
  const deepseekSessions = sessions.filter(session => session.source === DEEPSEEK_SOURCE);
  const chatgptSessions = sessions.filter(session => session.source === CHATGPT_SOURCE);
  const deepseekMessages = deepseekSessions.reduce((sum, session) => sum + session.messageCount, 0);
  const chatgptMessages = chatgptSessions.reduce((sum, session) => sum + session.messageCount, 0);

  const integrity = {
    indexSessions: index.length,
    exportedSessions: deepseekSessions.length,
    indexMessages: indexedCount,
    exportedMessages: deepseekMessages,
    chatgptSessions: chatgptSessions.length,
    chatgptConversations: chatgpt.conversations.length,
    chatgptMessages,
    chunks: chunks.length
  };
  const problems = [];
  if (deepseek.present) {
    if (index.length && integrity.indexSessions !== integrity.exportedSessions) {
      problems.push(`DeepSeek session count ${deepseekSessions.length} != index ${index.length}`);
    }
    if (index.length && integrity.indexMessages !== integrity.exportedMessages) {
      problems.push(`DeepSeek message count ${deepseekMessages} != index ${indexedCount}`);
    }
  }
  if (chatgpt.present && integrity.chatgptSessions !== integrity.chatgptConversations) {
    problems.push(
      `ChatGPT session count ${chatgptSessions.length} != export ${chatgpt.conversations.length}`
    );
  }

  const meta = {
    generatedAt: new Date().toISOString(),
    exportFormatVersion: manifest?.export_format_version ?? null,
    user: {
      name: profile?.name ?? 'You',
      email: user?.email ?? null
    },
    sources: [...perSource.values()]
      .filter(source => source.sessions > 0)
      .sort((a, b) => b.sessions - a.sessions)
      .map(source => ({ ...source })),
    totals: {
      sessions: sessions.length,
      messages: messageCount,
      userMessages,
      assistantMessages,
      thinkingBlocks,
      toolTraces: toolCount,
      attachments: attachments.copied,
      attachmentsMissing: attachments.missing,
      documentsNotExported: attachments.documents,
      textChars,
      thinkingChars,
      tokens: Math.round((textChars + thinkingChars) / 4)
    },
    dateRange: {
      from: dates[0] ?? null,
      to: sessions.map(session => session.updatedAt).filter(Boolean).sort().at(-1) ?? null
    },
    activity: [...monthActivity.values()].sort((a, b) => a.month.localeCompare(b.month)),
    byYear: [...years.values()].sort((a, b) => a.year.localeCompare(b.year)),
    topTerms: topTerms(
      new Map(
        [...globalTerms].filter(
          ([term, count]) =>
            count >= 3 && (globalDocFreq.get(term) ?? 0) <= Math.max(4, sessions.length * 0.2)
        )
      ),
      24
    ),
    integrity,
    unknownFragments: Object.fromEntries(unknownFragments)
  };
  await writeFile(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 2));
  await writeFile(path.join(OUT, 'sessions.json'), JSON.stringify(sessions));
  await writeFile(path.join(OUT, 'chunks.json'), JSON.stringify(chunks));

  const sizes = {};
  for (const name of ['meta.json', 'sessions.json', 'chunks.json']) {
    sizes[name] = (await stat(path.join(OUT, name))).size;
  }
  const kb = value => `${(value / 1024).toFixed(1)} KB`;
  const mb = value => `${(value / 1024 / 1024).toFixed(2)} MB`;

  console.log('\nSecond Brain build');
  console.log('─────────────────');
  console.log(
    `data          ${
      usingSampleData
        ? 'sample (no export found — see data/README.md)'
        : `${path.relative(ROOT, DEEPSEEK_DIR)} + ${path.relative(ROOT, CHATGPT_DIR)}`
    }`
  );
  for (const source of [...perSource.values()].filter(item => item.sessions > 0)) {
    console.log(
      `${source.name.padEnd(13)} ${String(source.sessions).padStart(4)} sessions, ${String(source.messages).padStart(5)} messages, ${String(source.chunks).padStart(6)} chunks`
    );
  }
  console.log(`sessions      ${sessions.length}`);
  console.log(`messages      ${messageCount} (${sessions.reduce((s, x) => s + x.messageCount, 0)})`);
  console.log(`chunks        ${chunks.length}  ${mb(sizes['chunks.json'])}`);
  console.log(`thinking      ${thinkingBlocks} blocks, ${mb(thinkingChars)} chars`);
  console.log(`tool traces   ${toolCount}`);
  console.log(`attachments   ${attachments.copied} copied (${mb(mediaBytes)}), ${attachments.missing} missing, ${attachments.documents} document refs not exported`);
  console.log(`text          ${mb(textChars)} chars`);
  console.log(`constellation ${constellation.nodes.length} dots, ${constellation.links.length} lines (${constellation.crossProvider} cross-provider)`);
  console.log(`sessions.json ${kb(sizes['sessions.json'])}   meta.json ${kb(sizes['meta.json'])}`);
  console.log(`integrity     ${problems.length ? `FAIL: ${problems.join('; ')}` : 'OK'}`);
  if (!chatgpt.present) {
    console.log('chatgpt       no conversations-*.json found — continuing without it');
  }
  if (!deepseek.present) {
    console.log('deepseek      no session files found — continuing without it');
  }
  if (!sessions.length) {
    console.log('no data       add an export to data/ or point brain.config.json at one');
  }
  if (unknownFragments.size) {
    console.log(`unknown types ${[...unknownFragments.entries()].map(([k, v]) => `${k}:${v}`).join(', ')}`);
  }
  console.log(`elapsed       ${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (problems.length) process.exitCode = 1;
}

await main();
