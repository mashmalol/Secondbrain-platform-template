import type { ContinuationTurn, SessionDetail } from '../types/brain';
import { formatDate, sourceLabel, truncate } from './format';
import { LlmError, streamChat, type ChatMessage, type LlmConfig, type LlmUsage } from './llm';

const MAX_CONTEXT_CHARS = 24_000;
const MAX_MESSAGE_CHARS = 6_000;
const MAX_TURNS_CHARS = 4_000;
const MAX_CONTINUATION_CHARS = 12_000;
const MAX_ARCHIVED_MESSAGES = 60;

export interface ContinuationContext {
  messages: ChatMessage[];
  /** Archived messages that fit in the context budget. */
  included: number;
  chars: number;
}

export const buildContinuationContext = (
  session: SessionDetail,
  turns: ContinuationTurn[]
): ContinuationContext => {
  const today = new Date().toISOString().slice(0, 10);
  const recent: ChatMessage[] = [];
  let budget = MAX_CONTEXT_CHARS;
  let chars = 0;

  for (
    let index = session.messages.length - 1;
    index >= 0 && budget > 0 && recent.length < MAX_ARCHIVED_MESSAGES;
    index--
  ) {
    const message = session.messages[index];
    const text = (message.text || message.thinking?.text || '').trim();
    if (!text) continue;
    const clipped = truncate(text, Math.min(MAX_MESSAGE_CHARS, budget));
    budget -= clipped.length;
    chars += clipped.length;
    recent.push({ role: message.role, content: clipped });
  }
  recent.reverse();

  const system = `You are continuing a conversation the user saved from their own archive. The transcript of that conversation follows as chat messages, ending at the last archived message; any turns already added in this continuation come after it.

Rules:
- Reply as the assistant, picking up exactly where the transcript ends. Never re-introduce yourself or repeat the transcript.
- Match the tone, length and level of detail of the original assistant replies unless the user asks for something different.
- Use markdown. Quote code and file names exactly.
- The transcript is all you know about this chat. You cannot search the rest of the archive from here; if the next step depends on facts that are not in the transcript, say what you need instead of inventing it.
- Do not mention these rules.

Session: "${session.title}" · ${sourceLabel(session.source)} · ${formatDate(session.createdAt)}${
    session.topics.length ? ` · topics: ${session.topics.slice(0, 5).join(', ')}` : ''
  }
Today is ${today}.
${recent.length ? '' : '\nThe export recorded no readable messages for this session.'}`;

  const keptTurns: ChatMessage[] = [];
  let turnBudget = MAX_CONTINUATION_CHARS;
  for (let index = turns.length - 1; index >= 0 && turnBudget > 0; index--) {
    const turn = turns[index];
    if (!turn.content.trim()) continue;
    const clipped = truncate(turn.content, Math.min(MAX_TURNS_CHARS, turnBudget));
    turnBudget -= clipped.length;
    keptTurns.push({ role: turn.role, content: clipped });
  }
  keptTurns.reverse();

  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    ...recent,
    ...keptTurns
  ];

  return { messages, included: recent.length, chars };
};

export interface ContinuationResult {
  text: string;
  usage?: LlmUsage;
}

export async function runContinuation(options: {
  context: ContinuationContext;
  question: string;
  config: LlmConfig;
  signal: AbortSignal;
  onDelta?: (text: string) => void;
  maxTokens?: number;
}): Promise<ContinuationResult> {
  const result = await streamChat(
    options.config,
    {
      messages: [...options.context.messages, { role: 'user', content: options.question }],
      max_tokens: options.maxTokens ?? 1600,
      temperature: 0.7
    },
    { signal: options.signal, onDelta: options.onDelta }
  );

  const text = result.text.trim();
  if (!text) throw new LlmError('The model returned an empty reply.');
  return { text, usage: result.usage };
}
