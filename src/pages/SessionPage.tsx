import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  Bookmark02Icon,
  Calendar03Icon,
  File01Icon,
  FlashIcon,
  Idea01Icon,
  MessageMultiple01Icon,
  Search01Icon,
  SparklesIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons';
import { ContinueChat } from '../components/ContinueChat';
import { Markdown } from '../components/Markdown';
import { CopyButton, EmptyState, LoadingBlock } from '../components/ui/Bits';
import { useAsync, useSessions } from '../hooks/useAsync';
import { loadSession } from '../lib/brain';
import { notesStore } from '../lib/notes';
import {
  compactNumber,
  formatDate,
  formatDateTime,
  formatMonth,
  mediaUrl,
  sourceLabel,
  titleFrom,
  truncate
} from '../lib/format';
import type { Attachment, BrainMessage, ToolEvent } from '../types/brain';

const roleName = (role: string) => (role === 'user' ? 'You' : 'Assistant');

const toolSummary = (tool: ToolEvent) => {
  if (tool.kind === 'search') {
    return tool.queries?.length ? `Searched for ${tool.queries.map(q => `“${q}”`).join(', ')}` : 'Searched the web';
  }
  if (tool.kind === 'find') return `Looked for “${tool.pattern ?? ''}” in the page`;
  if (tool.kind === 'partial_read') return `Read part of ${tool.title ?? 'a page'}`;
  if (tool.kind === 'open') return `Opened ${tool.title ?? tool.url ?? 'a link'}`;
  return `Read ${tool.title ?? 'a page'}`;
};

function Files({ files }: { files: Attachment[] }) {
  return (
    <div className="message__files">
      {files.map(file => {
        const url = mediaUrl(file.url);
        return (
          <a
            key={file.id}
            className="file-tile"
            href={url || undefined}
            target={url ? '_blank' : undefined}
            rel="noreferrer noopener"
          >
            {file.isImage && url ? (
              <img className="file-tile__image" src={url} alt={file.name} loading="lazy" />
            ) : (
              <span className="file-tile__icon">
                <HugeiconsIcon icon={File01Icon} size={20} strokeWidth={1.7} />
              </span>
            )}
            <span className="file-tile__name" title={file.name}>
              {file.name}
            </span>
            <span className="file-tile__size">
              {file.size ? `${Math.round(file.size / 1024)} KB` : 'attachment'}
            </span>
          </a>
        );
      })}
    </div>
  );
}

function Tools({ tools }: { tools: ToolEvent[] }) {
  return (
    <details className="message__details">
      <summary>
        <HugeiconsIcon icon={FlashIcon} size={13} strokeWidth={2} />
        {tools.length} tool {tools.length === 1 ? 'trace' : 'traces'}
      </summary>
      <div className="message__details-inner tool-trace">
        {tools.map((tool, index) => (
          <div key={index} className="tool-trace__row">
            <div className="tool-trace__kind">
              <HugeiconsIcon icon={Search01Icon} size={11} strokeWidth={2.2} />
              {tool.kind.replace(/_/g, ' ')}
              {tool.status ? <span className="faint">· {tool.status}</span> : null}
            </div>
            <div className="tool-trace__body">{toolSummary(tool)}</div>
            {tool.queries?.length ? (
              <div className="tool-trace__queries">
                {tool.queries.map(query => (
                  <span key={query}>{query}</span>
                ))}
              </div>
            ) : null}
            {tool.results?.slice(0, 4).map(result => (
              <div key={`${result.title}-${result.url ?? ''}`} className="tool-trace__body">
                {result.url ? (
                  <a href={result.url} target="_blank" rel="noreferrer noopener">
                    {result.title}
                  </a>
                ) : (
                  result.title
                )}
                <span className="faint"> · {result.site}</span>
                <br />
                {truncate(result.snippet, 240)}
              </div>
            ))}
            {tool.snippet && !tool.results?.length ? (
              <div className="tool-trace__body">{truncate(tool.snippet, 240)}</div>
            ) : null}
            {tool.url && !tool.results?.length ? (
              <div className="tool-trace__body">
                <a href={tool.url} target="_blank" rel="noreferrer noopener">
                  {tool.url}
                </a>
              </div>
            ) : null}
            {tool.ratio ? <div className="tool-trace__body faint">Match ratio {tool.ratio.toFixed(2)}</div> : null}
          </div>
        ))}
      </div>
    </details>
  );
}

function Message({
  message,
  expandThinking,
  saved,
  onSave
}: {
  message: BrainMessage;
  expandThinking: boolean;
  saved: boolean;
  onSave: (message: BrainMessage) => void;
}) {
  const [open, setOpen] = useState(false);
  const long = message.text.length > 3600;
  const body = message.text || message.thinking?.text || '';
  const clamped = long && !open;

  return (
    <article
      id={`message-${message.id}`}
      className={`message message--${message.role}`}
      data-message-id={message.id}
    >
      <div className="message__rail">
        <div className="message__avatar" aria-hidden="true">
          {message.role === 'user' ? 'YOU' : 'SM'}
        </div>
      </div>
      <div className="message__body">
        <div className="message__head">
          <span className="message__role">{roleName(message.role)}</span>
          <span className="message__time">{formatDateTime(message.ts)}</span>
          {message.model ? <span className="chip">{message.model}</span> : null}
          {message.tokens ? <span className="chip">{compactNumber(message.tokens)} tokens</span> : null}
          {message.status && message.status !== 'FINISHED' ? (
            <span className="chip chip--amber">{message.status.toLowerCase()}</span>
          ) : null}
          <CopyButton value={body} label="Copy message" />
          <button
            type="button"
            className="icon-btn"
            onClick={() => onSave(message)}
            title={saved ? 'Saved to notes' : 'Save as note'}
            aria-label={saved ? 'Saved to notes' : 'Save as note'}
          >
            <HugeiconsIcon icon={saved ? Tick02Icon : Bookmark02Icon} size={14} strokeWidth={2} />
          </button>
        </div>

        {message.text ? (
          <>
            <div
              style={
                clamped
                  ? {
                      maxHeight: 300,
                      overflow: 'hidden',
                      maskImage: 'linear-gradient(180deg, #000 62%, transparent)',
                      WebkitMaskImage: 'linear-gradient(180deg, #000 62%, transparent)'
                    }
                  : undefined
              }
            >
              <Markdown>{message.text}</Markdown>
            </div>
            {long ? (
              <div className="message__more">
                <button type="button" className="btn btn--sm" onClick={() => setOpen(value => !value)}>
                  {open ? 'Collapse message' : `Show full message · ${compactNumber(message.text.length)} characters`}
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {message.thinking ? (
          <details className="message__details" open={expandThinking || undefined}>
            <summary>
              <HugeiconsIcon icon={Idea01Icon} size={13} strokeWidth={2} />
              Reasoning
              {message.thinking.seconds ? ` · ${message.thinking.seconds}s` : ''}
            </summary>
            <div className="message__details-inner">
              <pre className="thinking">{message.thinking.text}</pre>
            </div>
          </details>
        ) : null}

        {message.tools.length ? <Tools tools={message.tools} /> : null}

        {message.files.length ? <Files files={message.files} /> : null}

        {message.notices.length
          ? message.notices.map(notice => (
              <div key={notice} className="callout" style={{ marginTop: 12 }}>
                <HugeiconsIcon icon={File01Icon} size={14} strokeWidth={1.8} />
                <span>{notice}</span>
              </div>
            ))
          : null}
      </div>
    </article>
  );
}

export function SessionPage() {
  const { id } = useParams();
  const sessions = useSessions();
  const session = useAsync(() => (id ? loadSession(id) : Promise.resolve(null)), [id]);
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');
  const [expandThinking, setExpandThinking] = useState(false);
  const [saved, setSaved] = useState<Set<number>>(() => new Set());

  const flashId = params.get('m');

  useEffect(() => {
    setQuery('');
    setSaved(new Set());
  }, [id]);

  useEffect(() => {
    if (!session.data || !flashId) return undefined;
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`message-${flashId}`);
      if (!element) return;
      element.scrollIntoView({ block: 'center', behavior: 'smooth' });
      element.setAttribute('data-flash', '');
      window.setTimeout(() => element.removeAttribute('data-flash'), 2400);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [session.data, flashId]);

  const messages = session.data?.messages ?? [];
  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return messages;
    return messages.filter(message => {
      const haystack = `${message.text} ${message.thinking?.text ?? ''} ${message.files
        .map(file => file.name)
        .join(' ')}`.toLowerCase();
      return terms.every(term => haystack.includes(term));
    });
  }, [messages, query]);

  if (session.loading) {
    return (
      <div className="shell shell--reading">
        <LoadingBlock label="Opening the session" />
      </div>
    );
  }

  if (session.error || !session.data || !id) {
    return (
      <div className="shell shell--reading">
        <EmptyState
          icon={<HugeiconsIcon icon={MessageMultiple01Icon} size={20} strokeWidth={1.8} />}
          title="That session is not in the archive"
          description={session.error ?? 'The id may be mistyped, or the data build has not run yet.'}
          action={
            <Link className="btn" to="/archive">
              Back to the archive
            </Link>
          }
        />
      </div>
    );
  }

  const detail = session.data;
  const rows = sessions.data ?? [];
  const index = rows.findIndex(row => row.id === id);
  const newer = index > 0 ? rows[index - 1] : null;
  const older = index >= 0 && index < rows.length - 1 ? rows[index + 1] : null;

  const saveNote = (message: BrainMessage) => {
    const content = message.text || message.thinking?.text || '';
    notesStore.add({
      title: titleFrom(content || detail.title, 70),
      content: `> From **${detail.title}** · ${formatDateTime(message.ts)}\n\n${content}`,
      tags: detail.topics.slice(0, 4),
      sessionId: detail.id,
      messageId: message.id
    });
    setSaved(previous => new Set(previous).add(message.id));
  };

  return (
    <div className="shell shell--reading page">
      <div className="reader-head">
        <div>
          <div className="reader-eyebrow">
            <Link to="/archive">Archive</Link>
            <span aria-hidden="true">·</span>
            <span>{formatMonth(detail.updatedAt?.slice(0, 7))}</span>
          </div>
          <h1>{detail.title}</h1>
          <div className="reader-meta">
            <span className="source-tag" data-source={detail.source}>
              {sourceLabel(detail.source)}
            </span>
            <span className="chip">
              <HugeiconsIcon icon={Calendar03Icon} size={12} strokeWidth={2} />
              {formatDate(detail.createdAt)}
            </span>
            <span className="chip">
              <HugeiconsIcon icon={MessageMultiple01Icon} size={12} strokeWidth={2} />
              {detail.messageCount} messages
            </span>
            <span className="chip chip--accent">
              {compactNumber(rows[index]?.tokens ?? 0)} tokens
            </span>
            {detail.model ? <span className="chip">{detail.model}</span> : null}
            {detail.messages.some(message => message.thinking) ? (
              <span className="chip chip--amber">reasoning included</span>
            ) : null}
            {detail.messages.some(message => message.files.length) ? (
              <span className="chip chip--cyan">attachments</span>
            ) : null}
          </div>
          <div className="chips" style={{ marginTop: 10 }}>
            {detail.topics.map(topic => (
              <span key={topic} className="chip">
                {topic}
              </span>
            ))}
          </div>
        </div>
        <div className="page-actions">
          <CopyButton
            value={typeof window === 'undefined' ? '' : window.location.href}
            label="Copy link"
            className="btn btn--sm"
          />
          <Link to={`/brain?session=${detail.id}`} className="btn btn--primary btn--sm">
            <HugeiconsIcon icon={SparklesIcon} size={14} strokeWidth={2} />
            Ask about this session
          </Link>
        </div>
      </div>

      <div className="reader-tools">
        <div className="search-field">
          <HugeiconsIcon icon={Search01Icon} size={15} strokeWidth={1.9} />
          <input
            className="input"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Filter these messages…"
            aria-label="Filter messages"
          />
        </div>
        <button
          type="button"
          className="chip chip--button"
          data-on={expandThinking ? '' : undefined}
          onClick={() => setExpandThinking(value => !value)}
        >
          <HugeiconsIcon icon={Idea01Icon} size={12} strokeWidth={2} />
          Reasoning
        </button>
        <span className="toolbar__spacer" />
        <span className="count">
          {filtered.length} of {messages.length} messages
        </span>
      </div>

      {filtered.length ? (
        <div className="message-list">
          {filtered.map(message => (
            <Message
              key={message.id}
              message={message}
              expandThinking={expandThinking}
              saved={saved.has(message.id)}
              onSave={saveNote}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<HugeiconsIcon icon={Search01Icon} size={20} strokeWidth={1.8} />}
          title={`No messages match “${query}”`}
          description="Try a shorter term. The filter also looks inside reasoning blocks and file names."
          action={
            <button type="button" className="btn" onClick={() => setQuery('')}>
              Clear filter
            </button>
          }
        />
      )}

      <ContinueChat key={detail.id} session={detail} />

      <div className="reader-foot">
        {newer ? (
          <Link className="link" to={`/session/${newer.id}`}>
            <HugeiconsIcon icon={ArrowLeft01Icon} size={13} strokeWidth={2} />
            {truncate(newer.title, 42)}
          </Link>
        ) : (
          <span />
        )}
        {older ? (
          <Link className="link" to={`/session/${older.id}`}>
            {truncate(older.title, 42)}
            <HugeiconsIcon icon={ArrowRight01Icon} size={13} strokeWidth={2} />
          </Link>
        ) : (
          <span />
        )}
      </div>

      <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
        <Link className="btn btn--ghost" to="/archive">
          <HugeiconsIcon icon={ArrowUpRight01Icon} size={14} strokeWidth={1.9} />
          Back to the archive
        </Link>
      </div>
    </div>
  );
}
