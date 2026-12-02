import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  AlertCircleIcon,
  Add01Icon,
  Brain01Icon,
  Calendar03Icon,
  CheckmarkCircle02Icon,
  Database01Icon,
  EyeOffIcon,
  Idea01Icon,
  Key01Icon,
  Layers01Icon,
  MessageMultiple01Icon,
  SparklesIcon
} from '@hugeicons/core-free-icons';
import Galaxy from '../components/reactbits/Galaxy';
import PromptBar from '../components/reactbits/PromptBar';
import { Markdown } from '../components/Markdown';
import { Spinner } from '../components/ui/Bits';
import { useSessions } from '../hooks/useAsync';
import { useSettings } from '../hooks/useSettings';
import { useConversations, conversationsStore } from '../lib/conversations';
import { runBrain } from '../lib/chatEngine';
import { DEFAULT_EFFORTS, presetFor } from '../lib/settings';
import { formatDate, formatMonth, stripMarkdown, timeOf, truncate, uid } from '../lib/format';
import { APP_NAME } from '../lib/config';
import type { ChatSource, ChatTurn, Effort, SessionMeta } from '../types/brain';

const COMMANDS = [
  { key: 'summarize', name: '/summarize', description: 'Digest a conversation or topic' },
  { key: 'timeline', name: '/timeline', description: 'Build a chronological thread' },
  { key: 'decisions', name: '/decisions', description: 'Surface decisions and outcomes' },
  { key: 'compare', name: '/compare', description: 'Put two options side by side' },
  { key: 'todos', name: '/todos', description: 'Turn the thread into next steps' },
  { key: 'find', name: '/find', description: 'Locate a specific passage' }
];

const SUGGESTIONS = [
  'What did I decide about my note-taking system?',
  'Give me a timeline of the projects I discussed.',
  'Find the passage where I planned that trip.',
  'What open questions are still unresolved?'
];

const commandQuestion = (raw: string) => {
  const match = /^\/(summarize|timeline|decisions|compare|todos|find)\b\s*([\s\S]*)$/i.exec(raw.trim());
  if (!match) return raw.trim();
  const rest = match[2].trim();
  switch (match[1].toLowerCase()) {
    case 'summarize':
      return rest
        ? `Summarize the archive material about ${rest}. Keep the concrete details and cite sources.`
        : 'Summarize this conversation so far, and pull in archive passages where useful. Cite sources.';
    case 'timeline':
      return `Build a chronological timeline of ${rest || 'the projects in my archive'}. Include dates and cite sources.`;
    case 'decisions':
      return `List the key decisions, trade-offs, and outcomes related to ${rest || 'my work'}. Cite the source passages.`;
    case 'compare':
      return `Compare ${rest || 'the main options I discussed'} side by side. Use a table if it helps, and cite sources.`;
    case 'todos':
      return `Turn ${rest || 'this conversation'} into a concrete, ordered to-do list. Note any open questions.`;
    case 'find':
      return `Find the exact passage about ${rest || 'what I asked'}. Quote only what is needed and cite it.`;
    default:
      return raw.trim();
  }
};

const resolveMention = (raw: string, sessions: SessionMeta[]) => {
  const sorted = [...sessions].sort((a, b) => b.title.length - a.title.length);
  for (const session of sorted) {
    const token = `@${session.title}`;
    const at = raw.toLowerCase().indexOf(token.toLowerCase());
    if (at >= 0) {
      const text = `${raw.slice(0, at)} ${raw.slice(at + token.length)}`.replace(/\s+/g, ' ').trim();
      return { text, focus: session };
    }
  }
  return { text: raw, focus: null as SessionMeta | null };
};

const citations = (content: string) =>
  content.replace(/\[(\d{1,2})\](?!\()/g, (_match, n: string) => `[${n}](#source-${n})`);

export function BrainPage() {
  const { settings, key, hasKey, update, setEffort, openKeyDialog } = useSettings();
  const sessions = useSessions();
  const conversations = useConversations();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const sessionParam = params.get('session');
  const conversationParam = params.get('c');
  const queryParam = params.get('q') ?? '';
  const focusSession = (sessions.data ?? []).find(session => session.id === sessionParam) ?? null;

  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [chatSources, setChatSources] = useState<ChatSource[]>([]);
  const [activity, setActivity] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [railOpen, setRailOpen] = useState(settings.showSources);
  const [activeId, setActiveId] = useState<string | null>(null);

  const conversationRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    if (!conversationParam || conversationParam === conversationRef.current) return;
    const found = conversations.find(conversation => conversation.id === conversationParam);
    if (!found) return;
    conversationRef.current = found.id;
    setActiveId(found.id);
    setTurns(found.messages);
    const last = [...found.messages].reverse().find(turn => turn.role === 'assistant' && turn.sources?.length);
    setChatSources(last?.sources ?? []);
    setError(null);
    stickRef.current = true;
  }, [conversationParam, conversations]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    const element = scrollRef.current;
    if (element && stickRef.current) element.scrollTop = element.scrollHeight;
  }, [turns, activity]);

  const onScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 140;
  };

  const setRailParam = (next: URLSearchParams) => {
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  };

  const newChat = () => {
    abortRef.current?.abort();
    conversationRef.current = null;
    setActiveId(null);
    setTurns([]);
    setChatSources([]);
    setError(null);
    setActivity(null);
    stickRef.current = true;
    const next = new URLSearchParams(params);
    next.delete('c');
    next.delete('session');
    setRailParam(next);
  };

  const loadConversation = (id: string) => {
    if (!id) {
      newChat();
      return;
    }
    const found = conversations.find(conversation => conversation.id === id);
    if (!found) return;
    abortRef.current?.abort();
    conversationRef.current = found.id;
    setActiveId(found.id);
    setTurns(found.messages);
    const last = [...found.messages].reverse().find(turn => turn.role === 'assistant' && turn.sources?.length);
    setChatSources(last?.sources ?? []);
    setError(null);
    setBusy(false);
    setStreamingId(null);
    stickRef.current = true;
    const next = new URLSearchParams(params);
    next.set('c', found.id);
    setRailParam(next);
  };

  const handleSend = async (
    raw: string,
    options?: { model?: { key: string; name?: string }; effort?: string; attachments?: string[] }
  ) => {
    const trimmed = raw.trim();
    if (!trimmed || busy) return;

    const rows = sessions.data ?? [];
    const mention = resolveMention(trimmed, rows);
    const question = commandQuestion(mention.text);
    if (!question) return;

    const modelKey = options?.model?.key || settings.model;
    if (modelKey && modelKey !== settings.model) update({ model: modelKey });

    const history = turns
      .filter(turn => turn.content.trim() && !turn.error)
      .slice(-8)
      .map(turn => ({ role: turn.role, content: turn.content }));

    const userTurn: ChatTurn = {
      id: uid(),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString()
    };
    const assistantTurn: ChatTurn = {
      id: uid(),
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      sources: [],
      activity: [{ label: 'Searching your archive', state: 'running' }]
    };

    let draft = [...turns, userTurn, assistantTurn];
    const assistantId = assistantTurn.id;
    const apply = (fn: (turn: ChatTurn) => ChatTurn) => {
      draft = draft.map(turn => (turn.id === assistantId ? fn(turn) : turn));
      setTurns(draft);
    };

    setTurns(draft);
    setBusy(true);
    setStreamingId(assistantId);
    setError(null);
    setActivity('Searching your archive');
    setChatSources([]);
    if (settings.showSources) setRailOpen(true);
    stickRef.current = true;

    let conversationId = conversationRef.current;
    if (!conversationId) {
      const created = conversationsStore.create(mention.focus?.id ?? focusSession?.id);
      conversationId = created.id;
      conversationRef.current = conversationId;
      setActiveId(conversationId);
      const next = new URLSearchParams(params);
      next.set('c', conversationId);
      setRailParam(next);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      for await (const event of runBrain({
        question,
        history,
        settings: {
          includeThinking: settings.includeThinking,
          effort: settings.effort,
          model: modelKey
        },
        apiKey: key,
        config: { baseUrl: settings.baseUrl, apiKey: key, model: modelKey },
        signal: controller.signal,
        sessionId: mention.focus?.id ?? focusSession?.id,
        attachments: []
      })) {
        if (event.type === 'status') {
          setActivity(event.label);
          apply(turn => ({
            ...turn,
            activity: [
              ...(turn.activity ?? []).slice(-6),
              { label: event.label, detail: event.detail, state: event.state }
            ]
          }));
        } else if (event.type === 'sources') {
          setChatSources(event.sources);
          apply(turn => ({ ...turn, sources: event.sources }));
        } else if (event.type === 'delta') {
          apply(turn => ({ ...turn, content: turn.content + event.text }));
        } else if (event.type === 'done') {
          apply(turn => ({
            ...turn,
            content: event.content,
            sources: event.sources,
            demo: event.demo,
            usage: event.usage
              ? {
                  prompt: event.usage.prompt_tokens,
                  completion: event.usage.completion_tokens,
                  total: event.usage.total_tokens
                }
              : undefined,
            activity: (turn.activity ?? []).map(item => ({ ...item, state: 'done' as const }))
          }));
          setChatSources(event.sources);
          setActivity(null);
        } else if (event.type === 'error') {
          setError(event.message);
          apply(turn => ({ ...turn, error: event.message }));
        }
      }
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') {
        apply(turn => ({
          ...turn,
          content: turn.content || '_Stopped._',
          activity: (turn.activity ?? []).map(item => ({ ...item, state: 'done' as const }))
        }));
      } else {
        const message = reason instanceof Error ? reason.message : 'The answer could not be completed.';
        setError(message);
        apply(turn => ({ ...turn, error: message }));
      }
    } finally {
      setBusy(false);
      setStreamingId(null);
      setActivity(null);
      abortRef.current = null;
      const record = conversationId ? conversationsStore.get(conversationId) : null;
      if (record) conversationsStore.save({ ...record, messages: draft });
    }
  };

  const stop = () => abortRef.current?.abort();

  const openCitation = (turn: ChatTurn, n: number) => {
    const source = turn.sources?.find(item => item.n === n) ?? chatSources.find(item => item.n === n);
    if (source) navigate(`/session/${source.sessionId}?m=${source.messageId}`);
  };

  const clearFocus = () => {
    const next = new URLSearchParams(params);
    next.delete('session');
    setRailParam(next);
  };

  const mentionSources = [...(focusSession ? [focusSession] : []), ...(sessions.data ?? []).slice(0, 40)]
    .filter((session, index, list) => list.findIndex(item => item.id === session.id) === index)
    .map(session => ({
      key: session.id,
      name: session.title,
      description: `${formatMonth(session.month)} · ${session.messageCount} messages`,
      icon: MessageMultiple01Icon
    }));

  const modelOptions = [
    ...new Set([settings.model, ...presetFor(settings.providerId).models].filter(Boolean))
  ].map(model => ({
    key: model,
    name: model.split('/').pop() ?? model,
    tag: model === settings.model ? 'current' : 'preset'
  }));

  const railVisible = railOpen && chatSources.length > 0;

  return (
    <div className="shell page chat-page">
      <div className="chat-top">
        <div className="chat-top__title">
          <h1>{APP_NAME}</h1>
          <span>
            {hasKey ? `${settings.model} · ${settings.effort} effort` : 'Demo mode · quoted passages, no model key'}
          </span>
        </div>
        {focusSession ? (
          <span className="chip chip--accent">
            Focus: {focusSession.title}
            <button
              type="button"
              className="icon-btn"
              style={{ width: 18, height: 18 }}
              onClick={clearFocus}
              aria-label="Clear session focus"
            >
              ×
            </button>
          </span>
        ) : null}
        <span className="chat-top__spacer" />
        {chatSources.length ? (
          <button
            type="button"
            className="chip chip--button"
            data-on={railVisible ? '' : undefined}
            onClick={() => setRailOpen(value => !value)}
          >
            <HugeiconsIcon icon={Layers01Icon} size={12} strokeWidth={2} />
            Sources · {chatSources.length}
          </button>
        ) : null}
        <select
          className="select"
          value={activeId ?? ''}
          onChange={event => loadConversation(event.target.value)}
          aria-label="Open a saved conversation"
          style={{ width: 190, height: 32, fontSize: 12 }}
        >
          <option value="">New conversation</option>
          {conversations.map(conversation => (
            <option key={conversation.id} value={conversation.id}>
              {conversation.title}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn--sm" onClick={newChat}>
          <HugeiconsIcon icon={Add01Icon} size={14} strokeWidth={2} />
          New chat
        </button>
      </div>

      <div className="brain-layout" data-no-rail={railVisible ? undefined : ''}>
        <div className="chat-shell">
          <div className="chat-scroll" ref={scrollRef} onScroll={onScroll}>
            {turns.length === 0 ? (
              <div className="chat-empty">
                <Galaxy
                  className="chat-empty__galaxy"
                  focal={[0.68, 0.46]}
                  density={1.05}
                  starSpeed={0.3}
                  speed={0.45}
                  glowIntensity={0.5}
                  saturation={0.9}
                  twinkleIntensity={0.4}
                  layers={3}
                  opacity={0.75}
                  starColors={['#b39dff', '#7dd3fc', '#ffffff']}
                  mouseRepulsion
                  repulsionStrength={1.4}
                  disableAnimation={settings.reduceMotion}
                />
                <span className="chat-empty__eyebrow">Ask your archive</span>
                <h2>
                  What should we <em>remember?</em>
                </h2>
                <p>
                  {focusSession
                    ? `Ask anything about “${focusSession.title}”. Answers cite the exact messages they come from.`
                    : 'Every answer is grounded in your own history. Ask for a summary, a decision trail, a timeline, or the exact words you used.'}
                </p>
                <div className="chat-suggestions">
                  {SUGGESTIONS.map(suggestion => (
                    <button
                      key={suggestion}
                      type="button"
                      className="chat-suggestion"
                      onClick={() => void handleSend(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
                {!hasKey ? (
                  <div className="callout callout--accent" style={{ maxWidth: 560 }}>
                    <HugeiconsIcon icon={Key01Icon} size={15} strokeWidth={2} />
                    <span>
                      You’re in demo mode: answers are extractive, built from the strongest passages. Connect a model for
                      a synthesized answer.{' '}
                      <button
                        type="button"
                        style={{ border: 0, background: 'none', color: 'var(--accent-bright)', padding: 0 }}
                        onClick={() =>
                          openKeyDialog('Paste an API key to turn quoted passages into synthesized answers.')
                        }
                      >
                        Connect a model
                      </button>
                    </span>
                  </div>
                ) : null}
                <div className="row" style={{ color: 'var(--ghost)', fontSize: 10.5, flexWrap: 'wrap' }}>
                  <span>
                    <span className="mono">Enter</span> to send
                  </span>
                  <span>·</span>
                  <span>
                    <span className="mono">/</span> for commands
                  </span>
                  <span>·</span>
                  <span>
                    <span className="mono">@</span> to focus a session
                  </span>
                </div>
              </div>
            ) : (
              turns.map(turn =>
                turn.role === 'user' ? (
                  <div key={turn.id} className="chat-turn chat-turn--user">
                    <div className="chat-turn__avatar">YOU</div>
                    <div className="chat-turn__body">
                      <div className="chat-turn__name">
                        <span>You</span>
                        <span>{timeOf(turn.createdAt)}</span>
                      </div>
                      <div className="chat-turn__bubble">{turn.content}</div>
                    </div>
                  </div>
                ) : (
                  <div key={turn.id} className="chat-turn chat-turn--assistant">
                    <div className="chat-turn__avatar">
                      <HugeiconsIcon icon={SparklesIcon} size={14} strokeWidth={1.9} />
                    </div>
                    <div className="chat-turn__body">
                      <div className="chat-turn__name">
                        <span>{APP_NAME}</span>
                        <span>{timeOf(turn.createdAt)}</span>
                        {turn.usage?.total ? <span>· {turn.usage.total} tokens</span> : null}
                      </div>

                      {turn.activity?.length && (streamingId === turn.id || turn.error) ? (
                        <div className="chat-activity">
                          {turn.activity.map((item, index) => (
                            <div key={`${item.label}-${index}`} className="chat-activity__row" data-state={item.state}>
                              {item.state === 'running' ? (
                                <Spinner />
                              ) : item.state === 'error' ? (
                                <HugeiconsIcon icon={AlertCircleIcon} size={12} strokeWidth={2} />
                              ) : (
                                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={12} strokeWidth={2} />
                              )}
                              <span>{item.label}</span>
                              {item.detail ? <span className="faint">· {item.detail}</span> : null}
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {turn.demo ? (
                        <div className="chat-demo">
                          <HugeiconsIcon icon={Idea01Icon} size={12} strokeWidth={2} />
                          Demo answer · add a key for synthesis
                        </div>
                      ) : null}

                      {turn.content ? (
                        <div className="chat-turn__content">
                          <Markdown onCitation={n => openCitation(turn, n)}>{citations(turn.content)}</Markdown>
                          {streamingId === turn.id ? <span className="chat-caret" aria-hidden="true" /> : null}
                        </div>
                      ) : busy && streamingId === turn.id ? (
                        <div className="row" style={{ color: 'var(--faint)', fontSize: 12 }}>
                          <Spinner />
                          <span>{activity ?? 'Thinking'}</span>
                        </div>
                      ) : null}

                      {turn.error ? <div className="chat-error">{turn.error}</div> : null}

                      {turn.sources?.length ? (
                        <div className="chat-citations">
                          {turn.sources.slice(0, 14).map(source => (
                            <Link
                              key={`${source.n}-${source.chunkId}`}
                              className="citation"
                              to={`/session/${source.sessionId}?m=${source.messageId}`}
                              title={source.text}
                            >
                              <b>[{source.n}]</b>
                              <span>{source.sessionTitle}</span>
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                )
              )
            )}
          </div>

          <div className="chat-statusbar">
            <HugeiconsIcon icon={hasKey ? CheckmarkCircle02Icon : Key01Icon} size={12} strokeWidth={2} />
            <span>
              {hasKey ? `${settings.model} · ${settings.effort}` : `Demo mode · ${settings.effort} effort`}
            </span>
            <span>·</span>
            <span>{(sessions.data?.length ?? 0).toLocaleString()} sessions searched locally</span>
            <span className="chat-statusbar__spacer" />
            {!hasKey ? (
              <button type="button" onClick={() => openKeyDialog('Add a key to synthesize answers from the sources.')}>
                Connect a model
              </button>
            ) : null}
          </div>

          <div className="chat-composer">
            <PromptBar
              placeholder="Ask your archive anything…"
              sources={mentionSources}
              commands={COMMANDS}
              models={modelOptions}
              defaultModel={settings.model}
              efforts={DEFAULT_EFFORTS}
              defaultEffort={settings.effort}
              initialDraft={queryParam}
              onEffortChange={(effort: string) => setEffort(effort as Effort)}
              busy={busy}
              onSend={(text: string, options: { model?: { key: string; name?: string }; attachments?: string[] }) =>
                void handleSend(text, options)
              }
              onStop={stop}
              background="#16141d"
              color="#f4f4f5"
              menuBackground="#221f2b"
              sparkColor="#b39dff"
              width={780}
              radius={16}
            />
          </div>
        </div>

        {railVisible ? (
          <aside className="source-rail">
            <div className="source-rail__head">
              <h3>Sources · {chatSources.length}</h3>
              <button type="button" className="icon-btn" onClick={() => setRailOpen(false)} aria-label="Hide sources">
                <HugeiconsIcon icon={EyeOffIcon} size={15} strokeWidth={1.9} />
              </button>
            </div>
            <div className="source-rail__list">
              {chatSources.map(source => (
                <Link
                  key={`${source.n}-${source.chunkId}`}
                  className="source-card"
                  to={`/session/${source.sessionId}?m=${source.messageId}`}
                >
                  <div className="source-card__head">
                    <span className="source-card__n">{source.n}</span>
                    <span className="source-card__title">{source.sessionTitle}</span>
                  </div>
                  <div className="source-card__meta">
                    {formatDate(source.ts)} · {source.role === 'user' ? 'your prompt' : 'answer'}
                    {source.kind === 'thinking' ? ' · reasoning' : ''}
                  </div>
                  <div className="source-card__snippet">{truncate(stripMarkdown(source.text), 190)}</div>
                </Link>
              ))}
            </div>
            <div className="source-rail__foot">
              Passages retrieved for this turn. Citations in the answer map to these numbers.
            </div>
          </aside>
        ) : null}
      </div>

      {error ? (
        <div className="callout callout--danger" role="alert">
          <HugeiconsIcon icon={AlertCircleIcon} size={15} strokeWidth={2} />
          <span>{error}</span>
          <button type="button" className="btn btn--sm" onClick={() => setError(null)} style={{ marginLeft: 'auto' }}>
            Dismiss
          </button>
        </div>
      ) : null}

      {!turns.length ? (
        <div className="row" style={{ justifyContent: 'center', color: 'var(--ghost)', fontSize: 11 }}>
          <HugeiconsIcon icon={Brain01Icon} size={13} strokeWidth={1.9} />
          <span>
            Grounded in {formatDate(sessions.data?.[sessions.data.length - 1]?.createdAt)} →{' '}
            {formatDate(sessions.data?.[0]?.updatedAt)}
          </span>
          <span>·</span>
          <HugeiconsIcon icon={Calendar03Icon} size={13} strokeWidth={1.9} />
          <span>Answers cite messages, not vibes.</span>
          <HugeiconsIcon icon={Database01Icon} size={13} strokeWidth={1.9} />
          <span>Local by default.</span>
        </div>
      ) : null}
    </div>
  );
}
