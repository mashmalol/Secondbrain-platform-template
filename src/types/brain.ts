export type Role = 'user' | 'assistant';

export type ChunkKind = 'text' | 'thinking';

export type SourceId = 'deepseek' | 'chatgpt';

export interface ArchiveSourceStat {
  id: SourceId;
  name: string;
  sessions: number;
  messages: number;
  chunks: number;
  thinkingBlocks: number;
  toolTraces: number;
  attachments: number;
  textChars: number;
  thinkingChars: number;
  from: string | null;
  to: string | null;
}

export interface ToolResult {
  title: string;
  url: string | null;
  site: string;
  snippet: string;
}

export interface ToolEvent {
  kind: 'search' | 'open' | 'find' | 'read_link' | 'partial_read';
  status?: string | null;
  queries?: string[];
  results?: ToolResult[];
  title?: string;
  url?: string | null;
  site?: string;
  snippet?: string;
  pattern?: string;
  ratio?: number | null;
}

export interface Attachment {
  id: string;
  name: string;
  size: number | null;
  isImage: boolean;
  width: number | null;
  height: number | null;
  source: string | null;
  url: string | null;
}

export interface BrainMessage {
  id: number;
  parentId: number | null;
  role: Role;
  ts: string;
  status: string | null;
  tokens: number;
  text: string;
  thinking: { text: string; seconds: number } | null;
  tools: ToolEvent[];
  files: Attachment[];
  notices: string[];
  /** Model slug, when the export records one (ChatGPT does). */
  model?: string | null;
}

export interface SessionMeta {
  id: string;
  source: SourceId;
  title: string;
  pinned: boolean;
  messageCount: number;
  createdAt: string | null;
  updatedAt: string | null;
  month: string;
  preview: string;
  topics: string[];
  tokens: number;
  model: string | null;
  hasThinking: boolean;
  hasMedia: boolean;
  attachmentCount: number;
  charCount: number;
}

export interface SessionDetail {
  id: string;
  source: SourceId;
  title: string;
  pinned: boolean;
  createdAt: string | null;
  updatedAt: string | null;
  messageCount: number;
  topics: string[];
  model: string | null;
  messages: BrainMessage[];
}

export interface BrainMeta {
  generatedAt: string;
  exportFormatVersion: number | null;
  user: { name: string; email: string | null };
  sources: ArchiveSourceStat[];
  totals: {
    sessions: number;
    messages: number;
    userMessages: number;
    assistantMessages: number;
    thinkingBlocks: number;
    toolTraces: number;
    attachments: number;
    attachmentsMissing: number;
    documentsNotExported: number;
    textChars: number;
    thinkingChars: number;
    tokens: number;
  };
  dateRange: { from: string | null; to: string | null };
  activity: { month: string; sessions: number; messages: number }[];
  byYear: { year: string; sessions: number; messages: number }[];
  topTerms: string[];
  integrity: {
    indexSessions: number;
    exportedSessions: number;
    indexMessages: number;
    exportedMessages: number;
    chatgptSessions: number;
    chatgptConversations: number;
    chatgptMessages: number;
    chunks: number;
  };
  unknownFragments: Record<string, number>;
}

export interface Chunk {
  id: string;
  sessionId: string;
  source: SourceId;
  messageId: number;
  role: Role;
  ts: string;
  kind: ChunkKind;
  text: string;
}

export interface Source {
  n: number;
  chunkId: string;
  sessionId: string;
  sessionTitle: string;
  messageId: number;
  role: Role;
  ts: string;
  kind: ChunkKind;
  text: string;
  score: number;
}

export interface SearchResult extends Chunk {
  score: number;
  sessionTitle: string;
  matches: string[];
}

export interface SearchFilters {
  role?: Role | 'all';
  includeThinking?: boolean;
  sessionId?: string;
  source?: SourceId | 'all';
  from?: string;
  to?: string;
  limit?: number;
}

export type Effort = 'Low' | 'Medium' | 'High' | 'Extra' | 'Max';

export interface ChatSource {
  n: number;
  chunkId: string;
  sessionId: string;
  sessionTitle: string;
  messageId: number;
  role: Role;
  ts: string;
  kind: ChunkKind;
  text: string;
  score: number;
}

export interface ChatActivity {
  label: string;
  detail?: string;
  state?: 'running' | 'done' | 'error';
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  sources?: ChatSource[];
  activity?: ChatActivity[];
  error?: string;
  demo?: boolean;
  usage?: { prompt?: number; completion?: number; total?: number };
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatTurn[];
  sessionId?: string;
}

export interface ContinuationTurn {
  id: string;
  role: Role;
  content: string;
  createdAt: string;
  model?: string;
  error?: string;
}

export interface Continuation {
  sessionId: string;
  turns: ContinuationTurn[];
  updatedAt: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  sessionId?: string;
  messageId?: number;
}
